import type {Context,Hono} from 'hono';
import {z} from 'zod';
import type {Env} from '../../types';
import {readJson} from '../../shared/http';
import {hashToken} from '../../auth/sessionRepository';
import {isDraft,validDay,validZone,wallAt,occurrences,addDays} from '../../../../shared/calendar/model';
import {IntegrationCalendar} from './calendarRepository';
import {GrantRepository} from './grants';
import {hasScope} from './security';

const input=z.object({title:z.string().trim().min(1).max(250),allDay:z.boolean(),
 start:z.string(),end:z.string(),timezone:z.string().refine(validZone)}).strict();
const query=z.object({from:z.string().refine(validDay),to:z.string().refine(validDay),
 timezone:z.string().refine(validZone),cursor:z.string().regex(/^[a-f0-9]{64}$/).optional()}).strict();

function uniqueTime(wall:string,zone:string){
 const target=Date.parse(wall+'Z');
 const offsets=new Set([-2,0,2].map(days=>{
  const ms=target+days*86400000;
  return Date.parse(wallAt(ms,zone)+'Z')-ms;
 }));
 return [...offsets].filter(offset=>wallAt(target-offset,zone)===wall).length===1;
}
function timestamp(ms:number,zone:string){
 const wall=wallAt(ms,zone),offset=(Date.parse(wall+'Z')-ms)/60000;
 const pad=(n:number)=>String(n).padStart(2,'0');
 return wall+':00'+(offset<0?'-':'+')+pad(Math.floor(Math.abs(offset)/60))+':'+pad(Math.abs(offset)%60);
}
function fail(c:Context<Env>,status:400|401|403|409|429|503){
 return c.json({error:({400:'invalid_request',401:'unauthorized',403:'forbidden',409:'conflict',429:'rate_limited',503:'unavailable'})[status]},status);
}

export function calendarRoutes(app:Hono<Env>,clock:()=>number){
 const path='/calendar/events';
 app.on(['GET','POST'],path,async(c,next)=>{
  const p=c.get('integration'),scope=c.req.method==='POST'?'calendar.create':'calendar.read';
  if(hasScope(p,scope))return next();
  await new GrantRepository(c.env.DB).denied(p,scope,'scope_denied',clock());
  return fail(c,403);
 });
 app.post(path,async c=>{
  const key=z.string().uuid().safeParse(c.req.header('Idempotency-Key'));
  if(!key.success||new URL(c.req.url).search)return fail(c,400);
  const data=input.safeParse(await readJson(c,16384));
  if(!data.success)return fail(c,400);
  const draft={...data.data,notes:'',recurrence:{frequency:'none' as const,count:null,until:null}};
  if(!isDraft(draft)||(!draft.allDay&&![draft.start,draft.end].every(t=>uniqueTime(t,draft.timezone))))return fail(c,400);
  const result=await new IntegrationCalendar(c.env.DB,c.get('integration'),clock).createOnce(key.data.toLowerCase(),draft);
  return typeof result==='number'?fail(c,result):c.json({id:result.id},result.status);
 });
 app.get(path,async c=>{
  const params=query.safeParse(c.req.query());
  if(!params.success||Object.values(c.req.queries()).some(v=>v.length!==1))return fail(c,400);
  const {from,to,timezone,cursor}=params.data;
  if(from>=to||Date.parse(to)-Date.parse(from)>31*86400000)return fail(c,400);
  const p=c.get('integration');
  const rows=await new IntegrationCalendar(c.env.DB,p,clock).listVisible();
  if(typeof rows==='number')return fail(c,rows);
  const last=addDays(to,-1);
  const items=rows.flatMap(({series,ordinal,instanceId})=>{
   const hit=occurrences(series,from,last,timezone).find(o=>o.ordinal===ordinal);
   if(!hit)return [];
   const {title,allDay,start,end}=hit.fields;
   return [{instanceId,title,allDay,timezone,start:allDay?start:timestamp(hit.startMs!,timezone),
    end:allDay?end:timestamp(hit.endMs!,timezone)}];
  }).sort((a,b)=>a.start.localeCompare(b.start)||a.instanceId.localeCompare(b.instanceId));
  const snapshot=JSON.stringify([p.userId,p.grantId,p.version,from,to,timezone,rows.map(r=>[r.instanceId,r.series.version])]);
  const position=(index:number)=>hashToken(snapshot+':'+index);
  let index=0;
  if(cursor){
   for(index=50;index<items.length;index+=50)if(await position(index)===cursor)break;
   if(index>=items.length)return fail(c,409);
  }
  const partial=index+50<items.length;
  return c.json({items:items.slice(index,index+50),visibility:'opt-in',nextCursor:partial?await position(index+50):null,partial});
 });
}
