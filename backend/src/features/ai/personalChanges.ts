import type {Hono} from 'hono';
import {z} from 'zod';
import type {Env} from '../../types';
import {readJson} from '../../shared/http';
import {hashToken} from '../../auth/sessionRepository';
import {changeSeries,isDraft,activeFields,fieldsAt,type EventFields,type EventDraft,type Series} from '../../../../shared/calendar/model';
import {reservedTaskBlock} from '../../../../shared/calendar/taskInterval';
import {reserved} from '../tyuttori/contract';
import {decode,encode} from '../calendar/calendarRepository';
import {hasScope} from './security';

const base={version:z.number().int().nonnegative(),ordinal:z.number().int().min(0).max(3660000),scope:z.enum(['one','future','series'])};
const confirmation={confirmationToken:z.uuid().optional()};
const command=z.discriminatedUnion('kind',[
 z.object({...base,kind:z.literal('edit'),draft:z.custom<EventDraft>(isDraft),...confirmation}).strict(),
 z.object({...base,kind:z.literal('trash'),...confirmation}).strict(),
 z.object({...base,kind:z.literal('restore')}).strict()
]);
const active=`g.id=? AND g.user_id=? AND g.environment='personal' AND g.version=?
 AND g.revoked_at IS NULL AND g.created_at<=? AND g.expires_at>?
 AND EXISTS(SELECT 1 FROM json_each(g.scopes) WHERE value='calendar.read')
 AND EXISTS(SELECT 1 FROM json_each(g.scopes) WHERE value='calendar.create')`;
// Compare the actual domain result, not a caller-supplied "move" flag.
const timing=(f:EventFields|null)=>f&&[f.start,f.end,f.timezone,f.allDay];
const rule=(d:EventDraft)=>[d.recurrence.frequency,d.recurrence.until,d.recurrence.count];
const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
function affectsSchedule(prior:Series,result:{current:Series;next?:Series},scope:'one'|'future'|'series',ordinal:number){
 const after=result.next??result.current;
 const selected=activeFields(prior,ordinal),updated=activeFields(after,result.next?0:ordinal);
 if(!same(timing(selected),timing(updated)))return true;
 if(scope==='one'&&prior.draft.recurrence.frequency!=='none')return false;
 if(result.next){
  const old=prior.draft.recurrence;
  return !same(timing(fieldsAt(prior.draft,ordinal)),timing(after.draft))||
   !same([old.frequency,old.until,old.count===null?null:old.count-ordinal],rule(after.draft));
 }
 return !same(timing(prior.draft),timing(after.draft))||!same(rule(prior.draft),rule(after.draft))||
  !same(timing(activeFields(prior,0)),timing(activeFields(after,0)));
}
const describe=(f:EventFields|null)=>f&&({title:f.title,start:f.start,end:f.end,timezone:f.timezone,allDay:f.allDay});
const describeSeries=(s:Series)=>({...describe(s.draft)!,recurrence:s.draft.recurrence});
const stable=(v:unknown):string=>JSON.stringify(v,(_key,val)=>val&&typeof val==='object'&&!Array.isArray(val)?Object.fromEntries(Object.keys(val).sort().map(k=>[k,val[k]])):val);
const confirmationTTL=5*60_000;
type Receipt={digest:string;series_id:string;version:number;next_id:string|null;next_version:number|null};
export function changeRoutes(app:Hono<Env>,clock:()=>number){
 app.post('/calendar/events/:id/change',async c=>{
  const p=c.get('integration');
  // Full access is a personal-release policy, never a test or public grant.
  if(p.environment!=='personal'||p.userId!==c.env.PH26_OWNER||!hasScope(p,'calendar.read')||!hasScope(p,'calendar.create'))return c.body(null,403);
  const id=z.uuid().safeParse(c.req.param('id')),key=z.uuid().safeParse(c.req.header('Idempotency-Key'));
  const parsed=command.safeParse(await readJson(c,65536));
  if(!id.success||!key.success||!parsed.success||new URL(c.req.url).search)return c.body(null,400);
  if(reserved(id.data)||reservedTaskBlock(id.data))return c.body(null,403);
  const db=c.env.DB,k=key.data.toLowerCase(),body=parsed.data;
  const token='confirmationToken' in body?body.confirmationToken:undefined;
  const {confirmationToken:_,...commandBody}=body as typeof body & {confirmationToken?:string};
  const actionDigest=await hashToken(stable([id.data,commandBody]));
  const tokenHash=token?await hashToken(token):null;
  const digest=await hashToken(stable([actionDigest,tokenHash]));
  const args=(now:number)=>[p.grantId,p.userId,p.version,now,now];
  const auth=(now:number)=>db.prepare('SELECT 1 FROM ai_grants g WHERE '+active).bind(...args(now));
  const receipt=(now:number)=>db.prepare(`SELECT digest,series_id,version,next_id,next_version FROM ph26_calendar_changes
   WHERE user_id=? AND grant_id=? AND operation_key=? AND EXISTS(SELECT 1 FROM ai_grants g WHERE ${active})`)
   .bind(p.userId,p.grantId,k,...args(now));
  const output=(r:Receipt)=>r.digest===digest?c.json({id:r.series_id,version:r.version,nextId:r.next_id,nextVersion:r.next_version}):c.body(null,409);
  const now=clock();
  const previous=db.prepare(`SELECT id,payload,created_at AS createdAt,updated_at AS version,deleted_at AS deletedAt
   FROM calendar_series WHERE user_id=? AND id=? AND EXISTS(SELECT 1 FROM ai_grants g WHERE ${active})`)
   .bind(p.userId,id.data,...args(now));
  const [authorized,replay,rows]=await db.batch([auth(now),receipt(now),previous]);
  if(!authorized.results.length)return c.body(null,401);
  if(replay.results.length)return output(replay.results[0] as Receipt);
  if(!rows.results.length)return c.body(null,404);
  const prior=decode(rows.results[0] as Parameters<typeof decode>[0]);
  if(prior.version!==body.version)return c.body(null,409);
  const {version:ignored,...change}=commandBody;
  try{
   const result=changeSeries(prior,change,clock(),crypto.randomUUID());
   const protectedAction=body.kind==='trash'||body.kind==='edit'&&affectsSchedule(prior,result,body.scope,body.ordinal);
   const confirmationGuard=`EXISTS(SELECT 1 FROM ph26_calendar_confirmations WHERE grant_id=g.id AND user_id=g.user_id
    AND grant_version=g.version AND operation_key=? AND digest=? AND token_hash=? AND expires_at>?)`;
   if(protectedAction&&!tokenHash){
    const at=clock(),expiresAt=at+confirmationTTL,confirmationToken=crypto.randomUUID();
    const [_,prepared]=await db.batch([
     db.prepare('DELETE FROM ph26_calendar_confirmations WHERE grant_id=? AND expires_at<=?').bind(p.grantId,at),
     db.prepare(`INSERT INTO ph26_calendar_confirmations(grant_id,user_id,grant_version,operation_key,digest,token_hash,expires_at)
      SELECT g.id,g.user_id,g.version,?,?,?,? FROM ai_grants g WHERE ${active}
      AND EXISTS(SELECT 1 FROM calendar_series WHERE user_id=g.user_id AND id=? AND updated_at=?)
      AND NOT EXISTS(SELECT 1 FROM ph26_calendar_changes WHERE grant_id=g.id AND operation_key=?)
      AND (SELECT count(*) FROM ph26_calendar_confirmations WHERE grant_id=g.id)<30
      ON CONFLICT(grant_id,operation_key) DO UPDATE SET token_hash=excluded.token_hash,expires_at=excluded.expires_at
      WHERE ph26_calendar_confirmations.digest=excluded.digest AND ph26_calendar_confirmations.grant_version=excluded.grant_version
      RETURNING operation_key`)
     .bind(k,actionDigest,await hashToken(confirmationToken),expiresAt,...args(at),prior.id,prior.version,k)
    ]);
    if(!prepared.results.length)return c.body(null,409);
    const after=result.next??result.current;
    return c.json({confirmationToken,expiresAt,preview:{kind:body.kind,scope:body.scope,seriesId:prior.id,version:prior.version,ordinal:body.ordinal,
     before:describe(activeFields(prior,body.ordinal)),after:body.kind==='trash'?null:describe(activeFields(after,result.next?0:body.ordinal)),
     seriesBefore:describeSeries(prior),seriesAfter:body.kind==='trash'?null:describeSeries(after)}},202);
   }
   if(!protectedAction&&tokenHash)return c.body(null,409);
   const payload=encode(result.current),nextPayload=result.next?encode(result.next):null;
   const at=clock(),request=crypto.randomUUID();
   const admission=db.prepare(`INSERT INTO ph26_calendar_changes(grant_id,user_id,operation_key,digest,request_id,at,action,series_id,version,next_id,next_version)
    SELECT g.id,g.user_id,?,?,?,?,?,?,?,?,? FROM ai_grants g WHERE ${active}
    AND EXISTS(SELECT 1 FROM calendar_series WHERE user_id=g.user_id AND id=? AND updated_at=?)
    AND ((?=0 AND NOT EXISTS(SELECT 1 FROM ph26_calendar_confirmations WHERE grant_id=g.id AND operation_key=?)) OR ${confirmationGuard})
    AND (SELECT count(*) FROM ph26_calendar_changes WHERE user_id=g.user_id AND at>?)<10
    AND (SELECT count(*) FROM ph26_calendar_changes WHERE user_id=g.user_id AND at>?)<30
    ON CONFLICT(grant_id,operation_key) DO NOTHING RETURNING request_id`)
    .bind(k,digest,request,at,body.kind,prior.id,result.current.version,result.next?.id??null,result.next?.version??null,
      ...args(at),prior.id,prior.version,protectedAction?1:0,k,k,actionDigest,tokenHash,at,at-60000,at-3600000);
   const writes=[admission];
   const guard='EXISTS(SELECT 1 FROM ph26_calendar_changes WHERE request_id=?)';
   if(result.next)writes.push(db.prepare('INSERT INTO calendar_series(user_id,id,payload,created_at,updated_at,deleted_at) SELECT ?,?,?,?,?,? WHERE '+guard)
    .bind(p.userId,result.next.id,nextPayload,result.next.createdAt,result.next.version,result.next.deletedAt,request));
   writes.push(db.prepare('UPDATE calendar_series SET payload=?,updated_at=?,deleted_at=? WHERE user_id=? AND id=? AND updated_at=? AND '+guard)
    .bind(payload,result.current.version,result.current.deletedAt,p.userId,prior.id,prior.version,request));
   // Receipt and exactly one CAS change (plus optional split) commit together.
   writes.push(db.prepare('DELETE FROM ph26_calendar_confirmations WHERE grant_id=? AND operation_key=? AND '+guard).bind(p.grantId,k,request));
   const all=await db.batch([...writes,auth(at),receipt(at)]);
   if(!all.at(-2)!.results.length)return c.body(null,401);
   const saved=all.at(-1)!.results[0] as Receipt|undefined;
   if(saved)return output(saved);
   const current=await db.prepare('SELECT updated_at FROM calendar_series WHERE user_id=? AND id=? AND EXISTS(SELECT 1 FROM ai_grants g WHERE '+active+')')
    .bind(p.userId,prior.id,...args(clock())).first<{updated_at:number}>();
   if(!protectedAction&&await db.prepare('SELECT 1 FROM ph26_calendar_confirmations WHERE grant_id=? AND operation_key=?').bind(p.grantId,k).first())return c.body(null,409);
   if(protectedAction){
    const valid=await db.prepare('SELECT 1 FROM ai_grants g WHERE '+active+' AND '+confirmationGuard)
     .bind(...args(clock()),k,actionDigest,tokenHash,clock()).first();
    if(!valid)return c.body(null,409);
   }
   return c.body(null,current?.updated_at===prior.version?429:409);
  }catch(e){
   if(e instanceof Error&&e.message==='not_found')return c.body(null,404);
   if(e instanceof Error&&['invalid_event','series_limit'].includes(e.message))return c.body(null,400);
   throw e;
  }
 });
}
