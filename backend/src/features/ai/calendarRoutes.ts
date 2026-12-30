import type {Context,Hono} from 'hono';
import {z} from 'zod';
import type {Env} from '../../types';
import {readJson} from '../../shared/http';
import {hashToken} from '../../auth/sessionRepository';
import {aiScheduleReady} from '../tyuttori/sync';
import {isDraft,validDay,validZone,wallAt,occurrences,addDays,instant} from '../../../../shared/calendar/model';
import {IntegrationCalendar} from './calendarRepository';
import {GrantRepository} from './grants';
import {hasScope} from './security';

const input=z.object({title:z.string().trim().min(1).max(250),allDay:z.boolean(),
 start:z.string(),end:z.string(),timezone:z.string().refine(validZone)}).strict();
const personalInput=input.extend({notes:z.string().max(10000).optional(),recurrence:z.object({frequency:z.enum(['none','daily','weekly','monthly','yearly']),count:z.number().int().min(1).max(3660000).nullable(),until:z.string().refine(validDay).nullable()}).strict().optional()}).strict();
const pageCursor=/^[0-9a-f-]{36}\.\d{1,7}\.[a-f0-9]{64}$/;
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

export function calendarRoutes(app:Hono<Env>,clock:()=>number,personal=false){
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
  const data=(personal?personalInput:input).safeParse(await readJson(c,personal?65536:16384));
  if(!data.success)return fail(c,400);
  const {title,allDay,start,end,timezone}=data.data;
  const optional=personalInput.parse(data.data);
  const draft={title,allDay,start,end,timezone,notes:optional.notes??'',recurrence:optional.recurrence??{frequency:'none' as const,count:null,until:null}};
  if(!isDraft(draft)||(!draft.allDay&&![draft.start,draft.end].every(t=>uniqueTime(t,draft.timezone))))return fail(c,400);
  const result=await new IntegrationCalendar(c.env.DB,c.get('integration'),clock).createOnce(key.data.toLowerCase(),draft);
  return typeof result==='number'?fail(c,result):c.json({id:result.id},result.status);
 });
 app.get(path,async c=>{
  const params=(personal?query.extend({cursor:z.string().regex(pageCursor).optional()}):query).safeParse(c.req.query());
  if(!params.success||Object.values(c.req.queries()).some(v=>v.length!==1))return fail(c,400);
  const {from,to,timezone,cursor}=params.data;
  if(from>=to||Date.parse(to)-Date.parse(from)>31*86400000)return fail(c,400);
  const p=c.get('integration');
  if(personal){
   if(!await aiScheduleReady(c.env,p.userId,{from:instant(from+'T00:00',timezone),to:instant(to+'T00:00',timezone)},clock))return fail(c,503);
   const scope=await hashToken(JSON.stringify([p.grantId,from,to,timezone]));
   let after='',ordinal=-1;
   if(cursor){
    const [id,n,digest]=cursor.split('.');
    if(!z.uuid().safeParse(id).success||digest!==scope||Number(n)>3660001)return fail(c,400);
    after=id;ordinal=Number(n);
   }
   const rows=await new IntegrationCalendar(c.env.DB,p,clock).listFull(after,ordinal===3660001,from<'0001-01-03'?'0001-01-01':addDays(from,-2),to>'9999-12-29'?'9999-12-31':addDays(to,2));
   if(typeof rows==='number')return fail(c,rows);
   const items=[];
   let nextCursor:string|null=null;
   for(const s of rows.slice(0,10)){
    const hits=occurrences(s,from,addDays(to,-1),timezone).sort((a,b)=>a.ordinal-b.ordinal);
    for(const o of hits){
     if(s.id===after&&o.ordinal<=ordinal)continue;
     if(items.length===10)return c.json({items,visibility:'all',partial:true,nextCursor});
     items.push({seriesId:s.id,version:s.version,ordinal:o.ordinal,...o.fields,recurrence:s.draft.recurrence,seriesDraft:s.draft,
      displayTimezone:timezone,displayStart:o.fields.allDay?o.fields.start:timestamp(o.source?Math.floor(o.startMs!/60000)*60000:o.startMs!,timezone),
      displayEnd:o.fields.allDay?o.fields.end:timestamp(o.source?Math.ceil(o.endMs!/60000)*60000:o.endMs!,timezone)});
     nextCursor=s.id+'.'+o.ordinal+'.'+scope;
    }
    nextCursor=s.id+'.3660001.'+scope;
   }
   const partial=rows.length>10;
   return c.json({items,visibility:'all',partial,nextCursor:partial?nextCursor:null});
  }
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
