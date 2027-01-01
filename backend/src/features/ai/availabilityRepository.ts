import {decode} from '../calendar/calendarRepository';
import type {IntegrationPrincipal} from './security';
import {addDays,type Series} from '../../../../shared/calendar/model';

type Row=Parameters<typeof decode>[0];
const activeGrant="g.id=? AND g.user_id=? AND g.environment='personal' AND g.created_at<=? AND g.expires_at>? AND g.revoked_at IS NULL";
const permitted="EXISTS(SELECT 1 FROM ph26_availability_permissions p WHERE p.grant_id=g.id AND p.enabled=1)";
export async function availabilityEnabled(db:D1Database,grant:string){
 return !!await db.prepare('SELECT 1 FROM ph26_availability_permissions WHERE grant_id=? AND enabled=1').bind(grant).first();
}
export async function setAvailability(db:D1Database,grant:string,user:string,sessionHash:string,enabled:boolean,now:number){
 // Explicit, session-bound owner action on this exact live personal grant.
 const result=await db.prepare(`INSERT INTO ph26_availability_permissions(grant_id,enabled,updated_at)
  SELECT g.id,?,? FROM ai_grants g WHERE ${activeGrant}
  AND EXISTS(SELECT 1 FROM web_sessions WHERE token_hash=? AND user_id=g.user_id AND revoked_at IS NULL AND expires_at>?)
  ON CONFLICT(grant_id) DO UPDATE SET enabled=excluded.enabled,updated_at=excluded.updated_at RETURNING grant_id`)
  .bind(Number(enabled),now,grant,user,now,now,sessionHash,now).first<{grant_id:string}>();
 return result?.grant_id===grant;
}
export async function availabilitySnapshot(db:D1Database,p:IntegrationPrincipal,from:number,to:number,now:number):Promise<Series[]|401|403|429|503>{
 const request=crypto.randomUUID();
 const active=activeGrant+' AND g.version=?';
 const args=[p.grantId,p.userId,now,now,p.version];
 // Primary D1 atomic batch: admission receipt and snapshot share one
 // linearization point. An earlier revoke, disable or expiry denies access.
 const audit=db.prepare(`INSERT INTO ph26_availability_audit(grant_id,user_id,at,action,request_id)
  SELECT g.id,g.user_id,?,'check',? FROM ai_grants g WHERE ${active} AND ${permitted}
  AND (SELECT count(*) FROM ph26_availability_audit WHERE user_id=g.user_id AND action='check' AND at>?)<5
  AND (SELECT count(*) FROM ph26_availability_audit WHERE user_id=g.user_id AND action='check' AND at>?)<30
  RETURNING request_id`).bind(now,request,...args,now-60000,now-3600000);
 const current=db.prepare(`SELECT CASE WHEN ${permitted} THEN 1 ELSE 0 END AS allowed FROM ai_grants g WHERE ${active}`).bind(...args);
 // Coarse date filter only for ordinary, unmodified non-recurring series;
 // +/- two dates safely covers differing time zones. All recurrences and
 // exceptions remain candidates. Never silently truncate a busy snapshot.
 const low=addDays(new Date(from).toISOString().slice(0,10),-2),high=addDays(new Date(to-1).toISOString().slice(0,10),2);
 const select=db.prepare(`WITH candidates AS (
  SELECT id,payload,created_at AS createdAt,updated_at AS version,deleted_at AS deletedAt,source
  FROM calendar_read_with_tasks WHERE user_id=? AND deleted_at IS NULL
  AND EXISTS(SELECT 1 FROM ph26_availability_audit WHERE request_id=? AND action='check')
  AND (json_extract(payload,'$.draft.recurrence.frequency') IS NOT 'none'
   OR json_array_length(payload,'$.exceptions') IS NOT 0
   OR json_extract(payload,'$.draft.start') IS NULL OR json_extract(payload,'$.draft.end') IS NULL
   OR (substr(json_extract(payload,'$.draft.start'),1,10)<=? AND substr(json_extract(payload,'$.draft.end'),1,10)>=?))
  LIMIT 501
 ) SELECT * FROM candidates WHERE (SELECT count(*) FROM candidates)<=500
 AND (SELECT coalesce(sum(length(CAST(payload AS BLOB))),0) FROM candidates)<=1000000
 UNION ALL SELECT NULL,NULL,0,0,NULL,NULL WHERE (SELECT count(*) FROM candidates)>500
 OR (SELECT coalesce(sum(length(CAST(payload AS BLOB))),0) FROM candidates)>1000000`)
  .bind(p.userId,request,high,low);
 const [receipt,state,rows]=await db.batch<Row & {allowed:number}>([audit,current,select]);
 if(!receipt.results.length)return !state.results.length?401:state.results[0].allowed===0?403:429;
 if(rows.results.some(r=>r.id===null))return 503;
 return rows.results.map(decode);
}
