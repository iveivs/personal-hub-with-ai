import type {Bindings} from '../../types';
import {encode} from '../calendar/calendarRepository';
import {FRESH,defaultRange,endpoint,externalSeries,validRange,validateSnapshot,type Range} from './contract';
type Config={owner:string;workspace:string;teacher:string;token:string};
export function config(env:Bindings):Config|null{
 const {TYUTTORI_OWNER:owner,TYUTTORI_WORKSPACE_ID:workspace,TYUTTORI_TEACHER_ID:teacher,TYUTTORI_TOKEN:token}=env;
 return owner&&workspace&&teacher&&token?{owner,workspace,teacher,token}:null;
}
type State={workspace_id:string;teacher_id:string;last_success:number|null;snapshot_at:number|null;snapshot_id:string|null;status:string;retry_at:number;lease:string|null;lease_until:number};
const knownErrors=new Set(['invalid_range','invalid_token','insufficient_scope','workspace_unavailable','range_too_large','outside_schedule_horizon','result_too_large','rate_limited','schedule_not_ready','invalid_snapshot','older_snapshot','identity_mismatch','unavailable']);
class SyncError extends Error{constructor(code:string,readonly retry=60_000){super(code);}}
const state=(db:D1Database,owner:string)=>db.prepare('SELECT * FROM tyuttori_sync WHERE user_id=?').bind(owner).first<State>();
export async function status(env:Bindings,owner:string,range:Range,now:number){
 const cfg=config(env),s=await state(env.DB,owner);
 if(!s&&cfg?.owner!==owner)return {configured:false,covered:false,fresh:false,lastSuccess:null,status:'disabled',retryAt:0};
 const matches=cfg?.owner===owner&&(!s||s.workspace_id===cfg.workspace&&s.teacher_id===cfg.teacher);
 const coverage=await env.DB.prepare('SELECT max(synced_at) AS at FROM tyuttori_coverage WHERE user_id=? AND from_at<=? AND to_at>=?').bind(owner,range.from,range.to).first<{at:number|null}>();
 const at=coverage?.at??null;
 return {configured:!!matches,covered:at!==null,fresh:!!matches&&at!==null&&at>=now-FRESH&&s?.status==='ok',lastSuccess:s?.last_success??null,
 status:!matches?(cfg?.owner===owner&&s?'identity_mismatch':'disabled'):s?.lease&&s.lease_until>now?'syncing':s?.status??'pending',retryAt:s?.retry_at??0};
}
async function boundedJson(response:Response){
 if(!response.body)throw new SyncError('invalid_snapshot');
 const reader=response.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true,ignoreBOM:false});let size=0,text='';
 try{for(;;){const {value,done}=await reader.read();if(done)return JSON.parse(text+decoder.decode());size+=value.byteLength;if(size>16_000_000)throw new SyncError('result_too_large');text+=decoder.decode(value,{stream:true});}}
 finally{await reader.cancel().catch(()=>{});}
}
const statusCodes:Record<number,string[]>={400:['invalid_range'],401:['invalid_token'],403:['insufficient_scope','workspace_unavailable'],422:['range_too_large','outside_schedule_horizon','result_too_large'],429:['rate_limited'],503:['schedule_not_ready']};
function backoff(response:Response,now:number){
 const header=response.headers.get('Retry-After');const ms=header&&/^\d+$/.test(header)?Number(header)*1000:header?Date.parse(header)-now:0;
 return Math.max(60_000,Math.min(24*60*60_000,Number.isFinite(ms)?ms:0));
}
const chunks=<T>(items:T[],n:number)=>Array.from({length:Math.ceil(items.length/n)},(_,i)=>items.slice(i*n,(i+1)*n));
function jsonChunks(items:unknown[]){
 const result:string[]=[];let part:string[]=[],bytes=2;const encoder=new TextEncoder();
 for(const row of items){const value=JSON.stringify(row),size=encoder.encode(value).byteLength+1;if(size>1_200_000)throw new SyncError('result_too_large');
  if(bytes+size>1_200_000){result.push('['+part.join(',')+']');part=[];bytes=2;}
  part.push(value);bytes+=size;
 }
 if(part.length)result.push('['+part.join(',')+']');return result;
}
export async function synchronize(env:Bindings,owner:string,range:Range,mode:'auto'|'manual',clock=Date.now,fetcher:typeof fetch=fetch){
 const cfg=config(env),db=env.DB,now=clock();
 if(!cfg||cfg.owner!==owner||!validRange(range))return status(env,owner,range,now);
 await db.prepare('INSERT OR IGNORE INTO tyuttori_sync(user_id,workspace_id,teacher_id) SELECT id,?,? FROM users WHERE id=?').bind(cfg.workspace,cfg.teacher,owner).run();
 const s=await state(db,owner);
 if(!s||s.workspace_id!==cfg.workspace||s.teacher_id!==cfg.teacher)return status(env,owner,range,now);
 const current=await status(env,owner,range,now);
 if((mode==='auto'&&current.fresh)||s.retry_at>now||s.lease&&s.lease_until>now)return current;
 const lease=crypto.randomUUID();
 const claim=await db.prepare('UPDATE tyuttori_sync SET lease=?,lease_until=? WHERE user_id=? AND workspace_id=? AND teacher_id=? AND retry_at<=? AND (lease IS NULL OR lease_until<=?) RETURNING user_id').bind(lease,now+120_000,owner,cfg.workspace,cfg.teacher,now,now).first();
 if(!claim)return status(env,owner,range,clock());
 try{
  const url=new URL(endpoint);url.search=new URLSearchParams({view:'schedule',version:'1',from:new Date(range.from).toISOString(),to:new Date(range.to).toISOString()}).toString();
  const response=await fetcher(url.toString(),{method:'GET',headers:{Authorization:'Bearer '+cfg.token,Accept:'application/json','Cache-Control':'no-store'},redirect:'manual',signal:AbortSignal.timeout(3500)});
  if(!response.ok){
   let code=statusCodes[response.status]?.[0]??'unavailable';
   try{const raw=await boundedJson(response);if(statusCodes[response.status]?.includes(raw?.error))code=raw.error;}catch{/* never expose upstream response */}
   throw new SyncError(code,response.status===429?backoff(response,now):response.status===401||response.status===403?30*60_000:60_000);
  }
  if(response.redirected||response.url&&response.url!==url.toString())throw new SyncError('unavailable');
  const snap=validateSnapshot(await boundedJson(response),range,cfg.workspace,cfg.teacher,clock()),at=Date.parse(snap.snapshotAt);
  if(at<clock()-FRESH)throw new SyncError('older_snapshot');
  if(s.snapshot_at!==null&&(at<s.snapshot_at||at===s.snapshot_at&&snap.snapshotId!==s.snapshot_id))throw new SyncError('older_snapshot');
  const projected=await Promise.all(snap.lessons.map(l=>externalSeries(cfg.workspace,l)));
  const ids=new Set(snap.lessons.map(l=>l.id));
  const old=await db.prepare('SELECT external_id FROM tyuttori_lessons WHERE user_id=? AND workspace_id=? AND starts_at<? AND ends_at>?').bind(owner,cfg.workspace,range.to,range.from).all<{external_id:string}>();
  const removed=old.results.filter(r=>!ids.has(r.external_id)).map(r=>r.external_id);
  const guard='EXISTS(SELECT 1 FROM tyuttori_sync WHERE user_id=? AND lease=? AND lease_until>?)';
  const finished=clock(),args=[owner,lease,finished];
  if(finished>=now+120_000)throw new SyncError('unavailable');
  const rows=projected.map(r=>({external_id:r.source!.id,id:r.id,starts_at:Date.parse(r.source!.startsAt),ends_at:Date.parse(r.source!.endsAt),
   payload:encode(r),source:JSON.stringify(r.source),created_at:r.createdAt,updated_at:r.version}));
  const statements:D1PreparedStatement[]=[];
  // Bound JSON chunks keep SQL variables and row sizes under D1 limits. One
  // batch is atomic; no persistent staging or repeated writes for unchanged rows.
  for(const items of jsonChunks(rows))statements.push(db.prepare(`INSERT INTO tyuttori_lessons(user_id,workspace_id,external_id,id,starts_at,ends_at,payload,source,created_at,updated_at)
   SELECT ?,?,json_extract(value,'$.external_id'),json_extract(value,'$.id'),json_extract(value,'$.starts_at'),json_extract(value,'$.ends_at'),json_extract(value,'$.payload'),json_extract(value,'$.source'),json_extract(value,'$.created_at'),json_extract(value,'$.updated_at') FROM json_each(?) WHERE ${guard}
   ON CONFLICT(user_id,workspace_id,external_id) DO UPDATE SET starts_at=excluded.starts_at,ends_at=excluded.ends_at,payload=excluded.payload,source=excluded.source,updated_at=excluded.updated_at
   WHERE tyuttori_lessons.source<>excluded.source OR tyuttori_lessons.payload<>excluded.payload`).bind(owner,cfg.workspace,items,...args));
  for(const items of chunks(removed,2000))statements.push(db.prepare(`DELETE FROM tyuttori_lessons WHERE user_id=? AND workspace_id=? AND external_id IN (SELECT value FROM json_each(?)) AND ${guard}`).bind(owner,cfg.workspace,JSON.stringify(items),...args));
  // Keep independently verified still-fresh ranges; do not infer coverage for gaps.
  statements.push(db.prepare(`DELETE FROM tyuttori_coverage WHERE user_id=? AND synced_at<? AND ${guard}`).bind(owner,finished-FRESH,...args));
  statements.push(db.prepare(`INSERT OR REPLACE INTO tyuttori_coverage(user_id,from_at,to_at,synced_at) SELECT ?,?,?,? WHERE ${guard}`).bind(owner,range.from,range.to,Math.min(finished,at),...args));
  statements.push(db.prepare('UPDATE tyuttori_sync SET status=\'ok\',last_success=?,snapshot_at=?,snapshot_id=?,retry_at=?,lease=NULL,lease_until=0 WHERE user_id=? AND lease=? AND lease_until>?').bind(finished,at,snap.snapshotId,finished+30_000,owner,lease,finished));
  // The last guard shares the batch transaction; lease ownership protects all writes.
  if(statements.length>36)throw new SyncError('result_too_large');
  await db.batch(statements);
 }catch(e){
  const code=e instanceof Error&&knownErrors.has(e.message)?e.message:'unavailable';
  const retry=e instanceof SyncError?e.retry:60_000;
  await db.prepare('UPDATE tyuttori_sync SET status=?,retry_at=?,lease=NULL,lease_until=0 WHERE user_id=? AND lease=?').bind(code,clock()+retry,owner,lease).run();
 }
 return status(env,owner,range,clock());
}
export async function scheduledSync(env:Bindings,clock=Date.now){
 const cfg=config(env);if(cfg)await synchronize(env,cfg.owner,defaultRange(clock()),'auto',clock);
}
// Only the configured owner's AI must avoid treating missing or stale external
// data as confirmed free time. Unconfigured tenants keep the existing API.
export async function aiScheduleReady(env:Bindings,owner:string,range:Range,clock=Date.now){
 const cfg=config(env);
 const s=await state(env.DB,owner);
 if(!s&&cfg?.owner!==owner)return true;
 if(!cfg||cfg.owner!==owner)return false;
 const current=await status(env,owner,range,clock());
 if(current.fresh)return true;
 const result=await synchronize(env,owner,range,'auto',clock);
 return result.fresh;
}
