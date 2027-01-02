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
import { PERSONAL_DAYS, active, startPair, claimOnce, disconnect } from './personalRepository';
import {personalActivityRoutes} from './personalActivity';
import {ledgerRoutes} from '../finance/ledgerRoutes';
import {personalNutritionRoutes} from './personalNutrition';
import {personalSleepRoutes} from './personalSleep';
import {ph26TaskIntervalRoutes} from '../taskIntervals/routes';
import {gtdStageCRoutes} from '../gtd/routes';
import { gtdRoutes } from './personalGtd';
import { changeRoutes } from './personalChanges';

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
 const authenticate=async(c:Context<Env>,next:()=>Promise<void>)=>{
  const m=/^Bearer phai_owner\.([a-f0-9-]{36})\.([A-Za-z0-9_-]{43})$/.exec(c.req.header('Authorization')??'');
  if(!m||c.req.header('Cookie')!==undefined)return c.body(null,401);
  const p=await new GrantRepository(c.env.DB).authenticate(m[1],m[2],clock(),'personal');
  if(!p||p.userId!==c.env.PH26_OWNER)return c.body(null,401);
  c.set('integration',p);
  await next();
 };
 app.use('/calendar/*',authenticate);
 app.use('/gtd/*',authenticate);
 app.use('/sleep/*',authenticate);
 app.use('/nutrition/*',authenticate);
 app.use('/activity/*',authenticate);
 app.use('/finance/*',authenticate);
 app.route('/finance',ledgerRoutes(clock,true));
 personalSleepRoutes(app,clock);
 personalNutritionRoutes(app,clock);
 personalActivityRoutes(app,clock);
 gtdRoutes(app,clock);
 app.route('/gtd',gtdStageCRoutes(clock,true));
 ph26TaskIntervalRoutes(app,clock);
 calendarRoutes(app,clock,true);
 changeRoutes(app,clock);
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
   return page(c,(pending?'Код выдан. Доступ пока закрыт.':'Отключено.')+'<p>На '+PERSONAL_DAYS+' суток без автопродления разрешить полное чтение, создание, изменение и удаление событий календаря, задач, проектов и связанных GTD-записей и сна для ChatGPT и Dot.</p>'+form('start?days='+PERSONAL_DAYS,'Разрешить и выдать новый код')+stop);
  }
  const enabled=await availabilityEnabled(db,g.id);
  const availability='<h2>Проверка занятости</h2><p>ChatGPT и Dot смогут узнавать свободное время с учётом всех событий, без передачи деталей в этой операции. Полное чтение доступно отдельно. Срок текущего подключения не меняется.</p><p>Доступ: '+(enabled?'разрешён':'запрещён')+'</p>'+
   form(enabled?'availability-disable':'availability-enable',enabled?'Запретить проверку занятости':'Разрешить проверку занятости','<input type="hidden" name="grant" value="'+esc(g.id)+'">');
  return page(c,'Подключено до '+new Date(g.expires_at).toISOString().slice(0,19).replace('T',' ')+' UTC. Без автопродления.'+stop+
   '<p>ChatGPT и Dot имеют полный доступ к календарю и GTD (задачи, проекты, контексты, теги и заметки задач), а также дневнику сна. Ручная видимость отдельных записей больше не требуется.</p>'+availability);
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
  return c.body(null,404);
 });
 app.onError((_e,c)=>c.body(null,503));
 return app;
}
