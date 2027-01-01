import {z} from 'zod';
import {hashToken} from '../../auth/sessionRepository';
import type {Bindings} from '../../types';
import type {IntegrationPrincipal} from '../ai/security';
import {hasScope} from '../ai/security';
import {decode} from '../calendar/calendarRepository';
import {config} from '../tyuttori/sync';
import {FRESH} from '../tyuttori/contract';
import {addDays} from '../../../../shared/calendar/model';
import {intervalConflict,validInterval,type Block,type IntervalChange,type IntervalPreview,type IntervalResult} from '../../../../shared/calendar/taskInterval';
const version=z.number().int().nonnegative();
export const command=z.object({taskId:z.string().min(1).max(100),taskVersion:version,blockVersion:version.nullable(),operationId:z.uuid(),
 interval:z.object({startMs:version,endMs:version,timezone:z.string().max(100)}).strict().refine(validInterval).nullable(),confirmationToken:z.uuid().optional()}).strict();
type Actor={owner:string;key:string;guard:string;args:(now:number)=>(string|number)[]};
export function webActor(owner:string,hash:string):Actor{return {owner,key:'web:'+hash,guard:'EXISTS(SELECT 1 FROM web_sessions WHERE user_id=? AND token_hash=? AND revoked_at IS NULL AND expires_at>?)',args:now=>[owner,hash,now]};}
export function aiActor(p:IntegrationPrincipal,owner:string|undefined):Actor|null{
 if(p.environment!=='personal'||p.userId!==owner||!hasScope(p,'calendar.read')||!hasScope(p,'calendar.create'))return null;
 return {owner:p.userId,key:'ai:'+p.grantId+':'+p.version,guard:`EXISTS(SELECT 1 FROM ai_grants WHERE id=? AND user_id=? AND version=? AND environment='personal' AND revoked_at IS NULL AND created_at<=? AND expires_at>? AND EXISTS(SELECT 1 FROM json_each(scopes) WHERE value='calendar.read') AND EXISTS(SELECT 1 FROM json_each(scopes) WHERE value='calendar.create'))`,args:now=>[p.grantId,p.userId,p.version,now,now]};
}
type Row={id:string;task_id:string;start_ms:number;end_ms:number;timezone:string;created_at:number;updated_at:number;deleted_at:number|null};
type Task={title:string;updated_at:number;deleted_at:number|null;status:string};
type Op={digest:string;token_hash:string;expires_at:number;revision:number;manual_digest:string;task_version:number;result:string|null};
const block=(r:Row|null):Block|null=>r&&r.deleted_at===null?{id:r.id,taskId:r.task_id,startMs:r.start_ms,endMs:r.end_ms,timezone:r.timezone,version:r.updated_at}:null;
// The old Worker counts affected rows, including trigger side effects. Keep manual
// writes compatible by comparing their exact, ordered CAS versions in SQL instead.
// Every existing UI/PH26 edit advances updated_at; inserts/splits add IDs.
const manualVector=`SELECT CASE WHEN count(*)<=10000 AND coalesce(sum(length(CAST(id AS BLOB))),0)<=400000
 THEN json_group_array(json_array(id,updated_at,deleted_at)) ELSE NULL END
 FROM (SELECT id,updated_at,deleted_at FROM calendar_series WHERE user_id=? ORDER BY id LIMIT 10001)`;
const revisionGuard=`coalesce((SELECT revision FROM calendar_revision WHERE user_id=?),0)=? AND (${manualVector})=?`;
const taskGuard='EXISTS(SELECT 1 FROM tasks WHERE user_id=? AND id=? AND updated_at=?)';
async function stableId(owner:string,task:string){
 const h=await hashToken(JSON.stringify([owner,task]));
 return '7461736b-'+h.slice(8,12)+'-8'+h.slice(13,16)+'-a'+h.slice(17,20)+'-'+h.slice(20,32);
}
const err=(status:400|401|403|404|409|429|503,error:string)=>({status,error});
export async function executeInterval(env:Bindings,a:Actor,input:IntervalChange,clock=Date.now){
 const db=env.DB,now=clock(),owner=a.owner,{taskId,taskVersion,blockVersion,operationId,interval,confirmationToken}=input;
 const digest=await hashToken(JSON.stringify([taskId,taskVersion,blockVersion,operationId,interval]));
 const tokenHash=confirmationToken?await hashToken(confirmationToken):null;
 const opQuery=db.prepare('SELECT digest,token_hash,expires_at,revision,manual_digest,task_version,result FROM task_interval_operations WHERE user_id=? AND actor=? AND operation_id=? AND '+a.guard).bind(owner,a.key,operationId,...a.args(now));
 const low=interval?addDays(new Date(interval.startMs).toISOString().slice(0,10),-2):'1970-01-01',high=interval?addDays(new Date(interval.endMs-1).toISOString().slice(0,10),2):'1970-01-01';
 const candidates=db.prepare(`WITH candidates AS (SELECT id,payload,source,created_at AS createdAt,updated_at AS version,deleted_at AS deletedAt FROM calendar_read_with_tasks
 WHERE user_id=? AND deleted_at IS NULL AND ?
 AND (json_extract(payload,'$.draft.recurrence.frequency') IS NOT 'none' OR json_array_length(payload,'$.exceptions') IS NOT 0 OR (substr(json_extract(payload,'$.draft.start'),1,10)<=? AND substr(json_extract(payload,'$.draft.end'),1,10)>=?)) LIMIT 501)
 SELECT * FROM candidates WHERE (SELECT count(*) FROM candidates)<=500 AND (SELECT coalesce(sum(length(CAST(payload AS BLOB))),0) FROM candidates)<=1000000
 UNION ALL SELECT NULL,NULL,NULL,0,0,NULL WHERE (SELECT count(*) FROM candidates)>500 OR (SELECT coalesce(sum(length(CAST(payload AS BLOB))),0) FROM candidates)>1000000`).bind(owner,Number(!!interval),high,low);
 const requestId=crypto.randomUUID();
 const [auth,access,ops,rev,tasks,blocks,coverage,rows]=await db.batch([
  db.prepare('SELECT 1 WHERE '+a.guard).bind(...a.args(now)),
  db.prepare(`INSERT INTO task_interval_access(user_id,actor,at,request_id)
   SELECT ?,?,?,? WHERE ${a.guard} AND (SELECT count(*) FROM task_interval_access WHERE user_id=? AND at>?)<10 AND (SELECT count(*) FROM task_interval_access WHERE user_id=? AND at>?)<60 RETURNING request_id`).bind(owner,a.key,now,requestId,...a.args(now),owner,now-60000,owner,now-3600000),opQuery,
  db.prepare(`SELECT coalesce((SELECT revision FROM calendar_revision WHERE user_id=?),0) AS revision,(${manualVector}) AS manual_vector`).bind(owner,owner),
  db.prepare('SELECT title,updated_at,deleted_at,status FROM tasks WHERE user_id=? AND id=?').bind(owner,taskId),
  db.prepare('SELECT * FROM task_intervals WHERE user_id=? AND task_id=?').bind(owner,taskId),
  db.prepare(`SELECT s.workspace_id,s.teacher_id,s.status,s.lease,s.lease_until,EXISTS(SELECT 1 FROM tyuttori_coverage c WHERE c.user_id=s.user_id AND c.from_at<=? AND c.to_at>=? AND c.synced_at>=?) AS fresh FROM tyuttori_sync s WHERE s.user_id=?`).bind(interval?.startMs??0,interval?.endMs??0,now-FRESH,owner),candidates
 ]);
 if(!auth.results.length)return err(401,'unauthorized');
 if(!access.results.length)return err(429,'rate_limited');
 const op=ops.results[0] as unknown as Op|undefined;
 if(op&&op.digest!==digest)return err(409,'conflict');
 if(op?.result)return tokenHash===op.token_hash?{status:200 as const,data:JSON.parse(op.result) as IntervalResult}:err(409,'conflict');
 const {revision,manual_vector:manual}=rev.results[0] as {revision:number;manual_vector:string|null};
 if(manual===null||new TextEncoder().encode(manual).length>1000000)return err(503,'schedule_unconfirmed');
 const manualDigest=await hashToken(manual);
 const task=tasks.results[0] as unknown as Task|undefined,old=blocks.results[0] as unknown as Row|undefined,before=block(old??null);
 if(!task)return err(404,'not_found');
 if(task.updated_at!==taskVersion||(before?.version??null)!==blockVersion||(!interval&&!before))return err(409,'conflict');
 if(interval&&(task.deleted_at!==null||['reference','someday','done'].includes(task.status)))return err(409,'task_inactive');
 if(interval){
  const cfg=config(env),s=coverage.results[0] as {workspace_id:string;teacher_id:string;status:string;fresh:number;lease:string|null;lease_until:number}|undefined;
  if((s||env.TYUTTORI_OWNER===owner)&&(!cfg||cfg.owner!==owner||!s||s.workspace_id!==cfg.workspace||s.teacher_id!==cfg.teacher||s.status!=='ok'||!s.fresh||s.lease&&s.lease_until>now))return err(503,'schedule_unconfirmed');
  if(rows.results.some(r=>(r as {id:unknown}).id===null))return err(503,'schedule_unconfirmed');
  if(intervalConflict(rows.results.map(r=>decode(r as unknown as Parameters<typeof decode>[0])),interval,before?.id))return err(409,'slot_busy');
 }
 if(!confirmationToken){
  const token=crypto.randomUUID(),expiresAt=now+300000;
  // A proposal never reserves anything. Keep only a bounded set of live proposals.
  const [_,saved]=await db.batch([
   db.prepare('DELETE FROM task_interval_operations WHERE user_id=? AND result IS NULL AND expires_at<=?').bind(owner,now),
   db.prepare(`INSERT INTO task_interval_operations(user_id,actor,operation_id,digest,token_hash,expires_at,revision,manual_digest,task_id,task_version,created_at)
    SELECT ?,?,?,?,?,?,?,?,?,?,? WHERE ${a.guard} AND ${revisionGuard} AND ${taskGuard}
    AND (SELECT count(*) FROM task_interval_operations WHERE user_id=? AND result IS NULL)<20
    ON CONFLICT(user_id,actor,operation_id) DO UPDATE SET token_hash=excluded.token_hash,expires_at=excluded.expires_at,revision=excluded.revision,manual_digest=excluded.manual_digest
    WHERE task_interval_operations.digest=excluded.digest AND task_interval_operations.result IS NULL RETURNING operation_id`)
    .bind(owner,a.key,operationId,digest,await hashToken(token),expiresAt,revision,manualDigest,taskId,taskVersion,now,...a.args(now),owner,revision,owner,manual,owner,taskId,taskVersion,owner)
  ]);
  if(!saved.results.length)return err(409,'conflict');
  return {status:202 as const,data:{taskId,title:task.title,before,after:interval,confirmationToken:token,expiresAt} satisfies IntervalPreview};
 }
 if(!op||op.token_hash!==tokenHash||op.expires_at<=now||op.revision!==revision||op.manual_digest!==manualDigest||op.task_version!==taskVersion)return err(409,'conflict');
 const id=old?.id??await stableId(owner,taskId),at=clock(),updated=Math.max(at,(old?.updated_at??0)+1),nonce=crypto.randomUUID();
 const result:IntervalResult={taskId,block:interval?{id,taskId,...interval,version:updated}:null};
 const freshGuard=interval&&config(env)?.owner===owner?' AND EXISTS(SELECT 1 FROM tyuttori_sync s JOIN tyuttori_coverage c ON c.user_id=s.user_id WHERE s.user_id=? AND s.status=\'ok\' AND (s.lease IS NULL OR s.lease_until<=?) AND c.from_at<=? AND c.to_at>=? AND c.synced_at>=?)':'';
 const freshArgs=interval&&freshGuard?[owner,at,interval.startMs,interval.endMs,at-FRESH]:[];
 const admission=db.prepare(`UPDATE task_interval_operations SET result=?,commit_nonce=? WHERE user_id=? AND actor=? AND operation_id=? AND digest=? AND token_hash=? AND expires_at>? AND result IS NULL AND revision=? AND manual_digest=? AND ${revisionGuard} AND ${taskGuard} AND ${a.guard}${freshGuard} RETURNING operation_id`)
  .bind(JSON.stringify(result),nonce,owner,a.key,operationId,digest,tokenHash,at,revision,manualDigest,owner,revision,owner,manual,owner,taskId,taskVersion,...a.args(at),...freshArgs);
 const guard='EXISTS(SELECT 1 FROM task_interval_operations WHERE user_id=? AND actor=? AND operation_id=? AND commit_nonce=?)';
 const write=interval?db.prepare(`INSERT INTO task_intervals(user_id,task_id,id,start_ms,end_ms,timezone,created_at,updated_at,deleted_at)
  SELECT ?,?,?,?,?,?,?,?,NULL WHERE ${guard} ON CONFLICT(user_id,task_id) DO UPDATE SET start_ms=excluded.start_ms,end_ms=excluded.end_ms,timezone=excluded.timezone,updated_at=excluded.updated_at,deleted_at=NULL RETURNING id`)
  .bind(owner,taskId,id,interval.startMs,interval.endMs,interval.timezone,at,updated,owner,a.key,operationId,nonce):
  db.prepare(`UPDATE task_intervals SET deleted_at=?,updated_at=? WHERE user_id=? AND task_id=? AND ${guard} RETURNING id`).bind(at,updated,owner,taskId,owner,a.key,operationId,nonce);
 const [accepted,written]=await db.batch([admission,write]);
 if(!accepted.results.length)return err(409,'conflict');
 if(written.results.length!==1)throw Error('interval_atomicity');
 return {status:200 as const,data:result};
}
