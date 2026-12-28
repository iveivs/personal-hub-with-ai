import type {Hono} from 'hono';
import {z} from 'zod';
import type {Env} from '../../types';
import {readJson} from '../../shared/http';
import {hashToken} from '../../auth/sessionRepository';
import {changeSeries,isDraft,type EventDraft} from '../../../../shared/calendar/model';
import {decode,encode} from '../calendar/calendarRepository';
import {hasScope} from './security';

const base={version:z.number().int().nonnegative(),ordinal:z.number().int().min(0).max(3660000),scope:z.enum(['one','future','series'])};
const command=z.discriminatedUnion('kind',[
 z.object({...base,kind:z.literal('edit'),draft:z.custom<EventDraft>(isDraft)}).strict(),
 z.object({...base,kind:z.literal('trash'),confirm:z.literal(true)}).strict(),
 z.object({...base,kind:z.literal('restore')}).strict()
]);
const active=`g.id=? AND g.user_id=? AND g.environment='personal' AND g.version=?
 AND g.revoked_at IS NULL AND g.created_at<=? AND g.expires_at>?
 AND EXISTS(SELECT 1 FROM json_each(g.scopes) WHERE value='calendar.read')
 AND EXISTS(SELECT 1 FROM json_each(g.scopes) WHERE value='calendar.create')`;
type Receipt={digest:string;series_id:string;version:number;next_id:string|null;next_version:number|null};
export function changeRoutes(app:Hono<Env>,clock:()=>number){
 app.post('/calendar/events/:id/change',async c=>{
  const p=c.get('integration');
  // Full access is a personal-release policy, never a test or public grant.
  if(p.environment!=='personal'||p.userId!==c.env.PH26_OWNER||!hasScope(p,'calendar.read')||!hasScope(p,'calendar.create'))return c.body(null,403);
  const id=z.uuid().safeParse(c.req.param('id')),key=z.uuid().safeParse(c.req.header('Idempotency-Key'));
  const parsed=command.safeParse(await readJson(c,65536));
  if(!id.success||!key.success||!parsed.success||new URL(c.req.url).search)return c.body(null,400);
  const db=c.env.DB,k=key.data.toLowerCase(),body=parsed.data;
  const digest=await hashToken(JSON.stringify([id.data,body]));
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
  const {version:_,...change}=body;
  try{
   const result=changeSeries(prior,change,clock(),crypto.randomUUID());
   const payload=encode(result.current),nextPayload=result.next?encode(result.next):null;
   const at=clock(),request=crypto.randomUUID();
   const admission=db.prepare(`INSERT INTO ph26_calendar_changes(grant_id,user_id,operation_key,digest,request_id,at,action,series_id,version,next_id,next_version)
    SELECT g.id,g.user_id,?,?,?,?,?,?,?,?,? FROM ai_grants g WHERE ${active}
    AND EXISTS(SELECT 1 FROM calendar_series WHERE user_id=g.user_id AND id=? AND updated_at=?)
    AND (SELECT count(*) FROM ph26_calendar_changes WHERE user_id=g.user_id AND at>?)<10
    AND (SELECT count(*) FROM ph26_calendar_changes WHERE user_id=g.user_id AND at>?)<30
    ON CONFLICT(grant_id,operation_key) DO NOTHING RETURNING request_id`)
    .bind(k,digest,request,at,body.kind,prior.id,result.current.version,result.next?.id??null,result.next?.version??null,
      ...args(at),prior.id,prior.version,at-60000,at-3600000);
   const writes=[admission];
   const guard='EXISTS(SELECT 1 FROM ph26_calendar_changes WHERE request_id=?)';
   if(result.next)writes.push(db.prepare('INSERT INTO calendar_series(user_id,id,payload,created_at,updated_at,deleted_at) SELECT ?,?,?,?,?,? WHERE '+guard)
    .bind(p.userId,result.next.id,nextPayload,result.next.createdAt,result.next.version,result.next.deletedAt,request));
   writes.push(db.prepare('UPDATE calendar_series SET payload=?,updated_at=?,deleted_at=? WHERE user_id=? AND id=? AND updated_at=? AND '+guard)
    .bind(payload,result.current.version,result.current.deletedAt,p.userId,prior.id,prior.version,request));
   // Receipt and exactly one CAS change (plus optional split) commit together.
   const all=await db.batch([...writes,auth(at),receipt(at)]);
   if(!all.at(-2)!.results.length)return c.body(null,401);
   const saved=all.at(-1)!.results[0] as Receipt|undefined;
   if(saved)return output(saved);
   const current=await db.prepare('SELECT updated_at FROM calendar_series WHERE user_id=? AND id=? AND EXISTS(SELECT 1 FROM ai_grants g WHERE '+active+')')
    .bind(p.userId,prior.id,...args(clock())).first<{updated_at:number}>();
   return c.body(null,current?.updated_at===prior.version?429:409);
  }catch(e){
   if(e instanceof Error&&e.message==='not_found')return c.body(null,404);
   if(e instanceof Error&&['invalid_event','series_limit'].includes(e.message))return c.body(null,400);
   throw e;
  }
 });
}
