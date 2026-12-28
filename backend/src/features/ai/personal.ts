import { Hono, type Context } from 'hono';
import { z } from 'zod';
import type { Env } from '../../types';
import { requireSession } from '../../auth/requireSession';
import { readSessionCookie, trustedOrigin } from '../../auth/browserSession';
import { hashToken } from '../../auth/sessionRepository';
import { readJson } from '../../shared/http';
import { calendarRoutes } from './calendarRoutes';
import { availabilityRoutes } from './availabilityRoutes';
import { availabilityEnabled,setAvailability } from './availabilityRepository';
import { GrantRepository } from './grants';
import { PERSONAL_DAYS, active, startPair, claimOnce, disconnect, visibility } from './personalRepository';
import { CalendarRepository } from '../calendar/calendarRepository';
import { occurrences, validDay } from '../../../../shared/calendar/model';

const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const claim=z.object({code:z.string().regex(/^[A-HJ-NP-Z2-9]{12}$/),hash:z.string().regex(/^[a-f0-9]{64}$/)}).strict();
const esc=(s:string)=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const home='/api/v1/ph26/manage';
function page(c:Context<Env>,body:string){
 c.header('Content-Security-Policy',"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'");
 c.header('Referrer-Policy','same-origin');
 return c.html('<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>PersonalHub · ChatGPT и Dot</title><style>body{font:17px/1.45 system-ui;max-width:38rem;margin:2rem auto;padding:0 1rem;overflow-wrap:anywhere;color-scheme:light dark}input,button{font:inherit;min-height:44px;padding:.4rem;margin:.3rem}strong{letter-spacing:.08em}</style><h1>ChatGPT и Dot</h1>'+body+'<p><a href="'+home+'">Обновить статус</a> · <a href="/app/">PersonalHub</a></p></html>');
}
const form=(action:string,label:string,fields='')=>'<form method="post" action="'+home+'/'+action+'">'+fields+'<button>'+label+'</button></form>';
const owner=(c:Context<Env>)=>c.get('session').userId;
export function personalCalendar(clock=Date.now){
 const app=new Hono<Env>();
 app.use('*',async(c,next)=>{
  if(c.env.PH26_ENABLED!=='true'||!c.env.PH26_OWNER||!trustedOrigin(c))return c.json({error:'disabled'},503);
  await next();
 });
 // Only the authenticated Site backend knows the 256-bit bearer secret.
 app.post('/claim',async c=>{
  if(c.req.header('Cookie')!==undefined||c.req.header('Authorization')!==undefined||new URL(c.req.url).search)return c.body(null,400);
  const body=claim.safeParse(await readJson(c,512));
  if(!body.success)return c.body(null,400);
  const issued=await claimOnce(c.env.DB,c.env.PH26_OWNER!,body.data,clock());
  return issued?c.json(issued,201):c.body(null,401);
 });
 app.use('/calendar/*',async(c,next)=>{
  const m=/^Bearer phai_owner\.([a-f0-9-]{36})\.([A-Za-z0-9_-]{43})$/.exec(c.req.header('Authorization')??'');
  if(!m||c.req.header('Cookie')!==undefined)return c.body(null,401);
  const p=await new GrantRepository(c.env.DB).authenticate(m[1],m[2],clock(),'personal');
  if(!p||p.userId!==c.env.PH26_OWNER)return c.body(null,401);
  c.set('integration',p);
  await next();
 });
 calendarRoutes(app,clock);
 availabilityRoutes(app,clock);
 app.use('/manage/*',requireSession(undefined,clock));
 app.use('/manage/*',async(c,next)=>{
  if(owner(c)!==c.env.PH26_OWNER||c.req.header('Authorization')!==undefined)return c.body(null,403);
  await next();
 });
 app.post('/manage/start',async c=>{
  // A stale 0.2.0 form offered only seven days.
  if(new URL(c.req.url).search!=='?days='+PERSONAL_DAYS)return c.body(null,409);
  const user=owner(c),now=clock(),h=await hashToken(readSessionCookie(c)!);
  const code=Array.from(crypto.getRandomValues(new Uint8Array(12)),n=>alphabet[n%32]).join('');
  const issued=await startPair(c.env.DB,user,h,code,now);
  return page(c,issued?'<p>Код на 5 минут <strong>'+code+'</strong>. Введите только в <a href="https://ph26-bridge.iveivs.chatgpt.site/link" target="_blank" rel="noreferrer">приватном PH26 bridge</a>. Затем обновите статус здесь.</p>':'Войдите заново для выдачи кода или проверьте действующее подключение.');
 });
 app.post('/manage/stop',async c=>{
  const user=owner(c),now=clock();
  await disconnect(c.env.DB,user,now);
  return c.redirect(home,303);
 });
 app.get('/manage',async c=>{
  const user=owner(c),db=c.env.DB,now=clock();
  const g=await db.prepare('SELECT id,expires_at FROM ai_grants WHERE '+active).bind(user,now).first<{id:string;expires_at:number}>();
  const stop=form('stop','Отключить и отменить коды');
  if(!g){
   const pending=await db.prepare('SELECT 1 FROM ph26_pending WHERE user_id=? AND expires>?').bind(user,now).first();
   return page(c,(pending?'Код выдан. Доступ пока закрыт.':'Отключено.')+'<p>На '+PERSONAL_DAYS+' суток без автопродления разрешить создание разовых событий и чтение только отмеченных экземпляров для ChatGPT и Dot.</p>'+form('start?days='+PERSONAL_DAYS,'Разрешить и выдать новый код')+stop);
  }
  const enabled=await availabilityEnabled(db,g.id);
  const availability='<h2>Проверка занятости</h2><p>ChatGPT и Dot смогут узнавать свободное время с учётом всех событий, включая скрытые. Названия, заметки и отдельные события не передаются. Срок текущего подключения не меняется.</p><p>Доступ: '+(enabled?'разрешён':'запрещён')+'</p>'+
   form(enabled?'availability-disable':'availability-enable',enabled?'Запретить проверку занятости':'Разрешить проверку занятости','<input type="hidden" name="grant" value="'+esc(g.id)+'">');
  const day=c.req.query('day')??new Date(now).toISOString().slice(0,10);
  if(!validDay(day))return c.body(null,400);
  const after=c.req.query('after')??null;
  if(after&&!z.uuid().safeParse(after).success)return c.body(null,400);
  const {items,nextCursor}=await new CalendarRepository(db,user).list(after,30);
  const visible=await db.prepare('SELECT series_id,version,ordinal FROM ai_visibility WHERE user_id=?').bind(user).all();
  let html='Подключено до '+new Date(g.expires_at).toISOString().slice(0,19).replace('T',' ')+' UTC. Без автопродления.'+stop+availability+
   '<p>Откройте только нужные события. Будут видны название, время и часовой пояс. После изменения события потребуется новое согласие.</p><form><input type="date" name="day" value="'+esc(day)+'"><button>Показать день</button></form>';
  for(const s of items)for(const o of occurrences(s,day,day,s.draft.timezone)){
   const shown=visible.results.some(v=>v.series_id===s.id&&v.version===s.version&&v.ordinal===o.ordinal);
   const value=[g.id,s.id,s.version,o.ordinal,day].join('/');
   html+='<hr><p>'+esc([o.fields.title,o.fields.start,o.fields.end,o.fields.timezone].join(' · '))+'</p>'+
    form(shown?'hide':'show',shown?'Скрыть':'Показать ChatGPT и Dot','<input type="hidden" name="item" value="'+esc(value)+'">');
  }
  if(nextCursor)html+='<a href="?day='+esc(day)+'&amp;after='+encodeURIComponent(nextCursor)+'">Ещё события</a>';
  return page(c,html);
 });
 app.post('/manage/:choice',async c=>{
  const choice=c.req.param('choice');
  if(choice==='availability-enable'||choice==='availability-disable'){
   if(new URL(c.req.url).search||c.req.header('Content-Type')?.split(';')[0]!=='application/x-www-form-urlencoded')return c.body(null,400);
   const grant=(await c.req.parseBody()).grant;
   if(typeof grant!=='string'||!z.uuid().safeParse(grant).success)return c.body(null,400);
   const ok=await setAvailability(c.env.DB,grant,owner(c),await hashToken(readSessionCookie(c)!),choice==='availability-enable',clock());
   return ok?c.redirect(home,303):c.body(null,409);
  }
  if(choice!=='show'&&choice!=='hide')return c.body(null,404);
  if(c.req.header('Content-Type')?.split(';')[0]!=='application/x-www-form-urlencoded')return c.body(null,400);
  const raw=(await c.req.parseBody()).item;
  if(typeof raw!=='string')return c.body(null,400);
  const [grant,id,v,n,day]=raw.split('/'),user=owner(c),db=c.env.DB;
  if(!day||!validDay(day)||!z.uuid().safeParse(grant).success||!z.uuid().safeParse(id).success)return c.body(null,400);
  const s=await new CalendarRepository(db,user).get(id);
  if(!s||s.version!==Number(v)||!occurrences(s,day,day,s.draft.timezone).some(o=>o.ordinal===Number(n)))return c.body(null,409);
  const h=await hashToken(readSessionCookie(c)!),now=clock();
  const result=await visibility(db,user,h,grant,id,s.version,Number(n),choice,now);
  if(!result.meta.changes)return c.body(null,409);
  return c.redirect(home+'?day='+day,303);
 });
 app.onError((_e,c)=>c.body(null,503));
 return app;
}
