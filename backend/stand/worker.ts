import {pair} from './pair';
import {Hono} from 'hono';
import type {Bindings,Env} from '../src/types';
import {requireSession} from '../src/auth/requireSession';
import {aiRoutes,integrationManagementRoutes} from '../src/features/ai/routes';
import {matchesSecret} from '../src/features/ai/security';
import {calendarRoutes} from '../src/features/calendar/calendarRoutes';

declare const PH33: {origin:string;run:string;started:number;database:string}|undefined;
const pin=typeof PH33==='undefined'?undefined:PH33;
export const origin=pin?.origin??'https://ph31.invalid';
export const ttl=1800000;
export const grantBody={label:'synthetic',confirm:true,ttlSeconds:1800,scopes:['calendar.read','calendar.create']};
export type Stand=Bindings & {run:string;bridgeHash:string;operatorHash:string};
const allowed=(env:Bindings,url:string)=>env.APP_ORIGIN===origin&&new URL(url).origin===origin
 &&env.AI_ENABLED==='true'&&env.AI_ENVIRONMENT==='test';
const deny=(status=403)=>new Response(null,{status,headers:{'Cache-Control':'no-store'}});

export async function dispatch(req:Request,env:Stand,clock=Date.now){
 try{
  if(pin&&(env.run!==pin.run||clock()<pin.started||clock()>=pin.started+ttl||
    !/^[a-f0-9]{64}$/.test(env.bridgeHash)||!/^[a-f0-9]{64}$/.test(env.operatorHash)))return deny();
  const {pathname,search}=new URL(req.url),h=req.headers;
  if(!allowed(env,req.url)||env.bridgeHash===env.operatorHash||
     (h.has('Origin')&&h.get('Origin')!==origin))return deny();
  const post=req.method==='POST',get=req.method==='GET';
  const bridge=pathname==='/api/v1/ai/calendar/events'&&(post||get);
  const pairing=post&&!search&&['/pair/start','/pair/claim','/pair/ack','/pair/cancel'].includes(pathname);
  const issue=!pin&&post&&pathname==='/api/v1/integrations/grants';
  const revoke=post&&/^\/api\/v1\/integrations\/grants\/[0-9a-f-]{36}\/revoke$/.test(pathname);
  const inspect=get&&/^\/api\/v1\/calendar(?:\/[0-9a-f-]{36})?$/.test(pathname);
  if(!pairing&&!bridge&&!issue&&!revoke&&!inspect)return deny(404);
  if(!pairing&&(bridge?h.has('Cookie'):h.has('Authorization')||h.get('Origin')!==origin||search))return deny();
  const access=h.get('X-PH31-Access');

  const run=await env.DB.prepare(`SELECT started,deadline FROM stand_run WHERE id=? AND (enabled=1 OR (enabled=2 AND ?=1))
   AND owner=(SELECT id FROM users) AND (SELECT count(*) FROM users)=1`).bind(env.run,pairing||issue||revoke?1:0).first<{started:number;deadline:number}>();
  if(pin&&(!run||run.started!==pin.started||!await env.DB.prepare("SELECT 1 FROM stand_binding WHERE database_id=? AND run=?").bind(pin.database,pin.run).first()))return deny();
  if(!run||run.started>clock()||run.deadline!==run.started+ttl||clock()>=run.deadline)return deny();
  if(pairing)return await pair(req,env,pathname,run.deadline,clock());
  const activeHash=bridge?await env.DB.prepare("SELECT access_hash FROM stand_pair WHERE run=? AND state='acked'").bind(env.run).first<string>('access_hash'):null;
  if(!access||!await matchesSecret(access,bridge?(activeHash??(pin?undefined:env.bridgeHash)):env.operatorHash))return deny();
  if(issue){
   const expected=new TextEncoder().encode(JSON.stringify(grantBody));
   if(h.get('Content-Type')!=='application/json'||!req.body)return deny();
   const reader=req.body.getReader();
   let index=0;
   for(;;){
    const {value,done}=await reader.read();
    if(done)break;
    for(const byte of value)if(expected[index++]!==byte)return deny();
   }
   if(index!==expected.length)return deny();
   req=new Request(req.url,{method:'POST',headers:h,body:expected});
  }
  const app=new Hono<Env>();
  app.onError(()=>deny(503));
  if(bridge)app.route('/api/v1/ai',aiRoutes(clock,allowed));
  else if(inspect){
   app.use('*',requireSession(undefined,clock));
   app.route('/api/v1/calendar',calendarRoutes(clock));
  }else app.route('/api/v1/integrations',integrationManagementRoutes(undefined,clock,allowed,allowed,run.deadline));
  const result=await app.fetch(req,env);
  result.headers.set('Cache-Control','no-store');
  return result;
 }catch{return deny(503);}
}
export default {fetch:(req:Request,env:Stand)=>dispatch(req,env)};
