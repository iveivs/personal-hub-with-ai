import { hashToken } from '../../auth/sessionRepository';
import { FRESH_LOGIN_MS } from './security';

export const PERSONAL_DAYS=365;
const lifetime=PERSONAL_DAYS*86400000;
// A code granted under the seven-day prompt must never issue an annual grant.
const codeHash=(code:string)=>hashToken('ph26:'+PERSONAL_DAYS+':'+code);

export const active="user_id=? AND environment='personal' AND revoked_at IS NULL AND expires_at>?";
const session="EXISTS(SELECT 1 FROM web_sessions WHERE token_hash=? AND user_id=? AND revoked_at IS NULL AND expires_at>?)";

export async function claimOnce(db:D1Database,user:string,body:{code:string;hash:string},now:number){
  const id=crypto.randomUUID(),expires=now+lifetime;
  const digest=await codeHash(body.code);
  const [issued]=await db.batch([
   db.prepare(`INSERT INTO ai_grants(id,user_id,environment,token_hash,label,scopes,created_at,expires_at,updated_at,request_id)
    SELECT ?,p.user_id,'personal',?,'PH26','["calendar.read","calendar.create"]',?,?,?,?
    FROM ph26_pending p JOIN web_sessions s ON s.token_hash=p.session_hash AND s.user_id=p.user_id
    WHERE p.user_id=? AND p.code_hash=? AND p.expires>? AND p.attempts<5
    AND s.revoked_at IS NULL AND s.expires_at>? RETURNING id`)
    .bind(id,body.hash,now,expires,now,crypto.randomUUID(),user,digest,now,now),
   db.prepare('UPDATE ph26_pending SET attempts=attempts+1 WHERE user_id=? AND attempts<5').bind(user),
   db.prepare('DELETE FROM ph26_pending WHERE user_id=? AND (code_hash=? OR attempts>=5 OR expires<=?)').bind(user,digest,now)
  ]);
  return issued.results.length?{id,expires}:null;
}

export async function startPair(db:D1Database,user:string,h:string,code:string,now:number){
  const [,pending]=await db.batch([
   db.prepare('UPDATE ai_grants SET revoked_at=?,updated_at=?,version=version+1,request_id=? WHERE user_id=? AND revoked_at IS NULL AND expires_at<=?').bind(now,now,crypto.randomUUID(),user,now),
   db.prepare(`INSERT OR REPLACE INTO ph26_pending(user_id,session_hash,code_hash,expires)
    SELECT ?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM ai_grants WHERE ${active})
    AND EXISTS(SELECT 1 FROM web_sessions WHERE token_hash=? AND user_id=? AND revoked_at IS NULL AND expires_at>? AND created_at BETWEEN ? AND ?) RETURNING expires`)
    .bind(user,h,await codeHash(code),now+300000,user,now,h,user,now,now-FRESH_LOGIN_MS,now)
  ]);
  return pending.results.length>0;
}

export async function disconnect(db:D1Database,user:string,now:number){
  await db.batch([
   db.prepare('DELETE FROM ph26_pending WHERE user_id=?').bind(user),
   db.prepare('UPDATE ai_grants SET revoked_at=?,updated_at=?,request_id=?,version=version+1 WHERE user_id=? AND revoked_at IS NULL').bind(now,now,crypto.randomUUID(),user)
  ]);
}

export async function visibility(db:D1Database,user:string,h:string,grant:string,id:string,version:number,ordinal:number,choice:'show'|'hide',now:number){
  const guard=`EXISTS(SELECT 1 FROM ai_grants WHERE id=? AND ${active}) AND ${session}`;
  const sql=choice==='show'?
    'INSERT OR REPLACE INTO ai_visibility(user_id,series_id,version,ordinal) SELECT user_id,id,updated_at,? FROM calendar_series WHERE user_id=? AND id=? AND updated_at=? AND deleted_at IS NULL AND '+guard:
    'DELETE FROM ai_visibility WHERE ordinal=? AND user_id=? AND series_id=? AND version=? AND '+guard;
  return db.prepare(sql).bind(ordinal,user,id,version,grant,user,now,h,user,now).run();
}
