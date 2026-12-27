import { z } from 'zod';
import { FRESH_LOGIN_MS, grantIdSchema, makeIntegrationToken, matchesSecret, scopesSchema, type IntegrationPrincipal, type Scope } from './security';

const stored=z.object({
  id:grantIdSchema,user_id:z.string().min(1),environment:z.enum(['test','personal']),
  token_hash:z.string().regex(/^[a-f0-9]{64}$/),label:z.string(),
  scopes:z.string(),created_at:z.number().int(),expires_at:z.number().int(),
  revoked_at:z.number().int().nullable(),version:z.number().int().nonnegative(),
});
type GrantRow=z.infer<typeof stored>;
function row(raw:unknown){
  const g=stored.parse(raw);
  return {...g,scopes:scopesSchema.parse(JSON.parse(g.scopes))};
}
type Grant=ReturnType<typeof row>;
function principal(g:Grant):IntegrationPrincipal {
  return {grantId:g.id,userId:g.user_id,environment:g.environment,scopes:g.scopes,expiresAt:g.expires_at,version:g.version};
}
function metadata(g:Grant,now:number) {
  return {id:g.id,label:g.label,scopes:g.scopes,createdAt:g.created_at,expiresAt:g.expires_at,
    revokedAt:g.revoked_at,version:g.version,state:g.revoked_at!==null?'revoked':g.expires_at<=now?'expired':'active'};
}
const activeSession=`EXISTS(SELECT 1 FROM web_sessions WHERE token_hash=? AND user_id=? AND revoked_at IS NULL AND expires_at>?)`;
const freshSession=`EXISTS(SELECT 1 FROM web_sessions WHERE token_hash=? AND user_id=? AND revoked_at IS NULL AND expires_at>? AND created_at BETWEEN ? AND ?)`;
export class GrantRepository {
  constructor(private readonly db:D1Database){}
  // D1 uses the primary for these direct queries (no read-replica session or cache).
  async authenticate(id:string,secret:string,now:number,environment:IntegrationPrincipal["environment"]="test"):Promise<IntegrationPrincipal|null> {
    const raw=await this.db.prepare("SELECT * FROM ai_grants WHERE id=? AND environment=?").bind(id,environment).first<GrantRow>();
    if(!await matchesSecret(secret,raw?.token_hash))return null;
    const g=row(raw);
    if(g.created_at>now||g.revoked_at!==null||g.expires_at<=now){
      await this.denied(principal(g),null,'unauthorized',now);
      return null;
    }
    return principal(g);
  }
  async list(user:string,after:string,now:number){
    const res=await this.db.prepare("SELECT * FROM ai_grants WHERE user_id=? AND environment='test' AND id>? ORDER BY id LIMIT 51").bind(user,after).all();
    const rows=res.results.map(r=>metadata(row(r),now));
    return {items:rows.slice(0,50),nextAfter:rows.length>50?rows[49].id:null};
  }
  async get(user:string,id:string){
    const raw=await this.db.prepare("SELECT * FROM ai_grants WHERE user_id=? AND id=? AND environment='test'").bind(user,id).first();
    return raw?row(raw):null;
  }
  async issue(user:string,sessionHash:string,label:string,scopes:Scope[],expiresAt:number,now:number){
    const id=crypto.randomUUID(),credential=await makeIntegrationToken(id);
    const r=await this.db.prepare(`INSERT INTO ai_grants(id,user_id,environment,token_hash,label,scopes,created_at,expires_at,updated_at,request_id)
      SELECT ?,?,'test',?,?,?,?,?,?,? WHERE ${freshSession} RETURNING id`)
      .bind(id,user,credential.hash,label,JSON.stringify(scopes),now,expiresAt,now,crypto.randomUUID(),
        sessionHash,user,now,now-FRESH_LOGIN_MS,now).first<{id:string}>();
    // Audit trigger executes within the same SQL statement. D1 meta.changes can
    // include trigger writes; RETURNING identifies the actual grant row.
    if(r?.id!==id)return null;
    return {id,label,scopes,createdAt:now,expiresAt,revokedAt:null,version:0,state:'active',token:credential.token};
  }
  async reduce(user:string,sessionHash:string,g:Grant,scopes:Scope[],now:number){
    const r=await this.db.prepare(`UPDATE ai_grants SET scopes=?,version=version+1,updated_at=?,request_id=?
      WHERE user_id=? AND id=? AND environment='test' AND version=? AND revoked_at IS NULL AND expires_at>?
      AND ${activeSession} RETURNING id`)
      .bind(JSON.stringify(scopes),now,crypto.randomUUID(),user,g.id,g.version,now,sessionHash,user,now).first<{id:string}>();
    return r?.id===g.id?metadata({...g,scopes,version:g.version+1},now):null;
  }
  async revoke(user:string,sessionHash:string,id:string|null,now:number){
    const r=await this.db.prepare(`UPDATE ai_grants SET revoked_at=?,version=version+1,updated_at=?,request_id=?
      WHERE user_id=? AND environment='test' AND revoked_at IS NULL AND (? IS NULL OR id=?) AND ${activeSession} RETURNING id`)
      .bind(now,now,crypto.randomUUID(),user,id,id,sessionHash,user,now).all<{id:string}>();
    return r.results.length;
  }
  async sessionActive(user:string,sessionHash:string,now:number){
    return !!await this.db.prepare('SELECT 1 AS active WHERE '+activeSession).bind(sessionHash,user,now).first();
  }
  async audit(user:string,before:number){
    const r=await this.db.prepare(`SELECT id,at,request_id,grant_id,action,scope,result,error_code,version
      FROM ai_audit WHERE user_id=? AND id<? ORDER BY id DESC LIMIT 101`).bind(user,before).all<{id:number}>();
    return {items:r.results.slice(0,100),nextBefore:r.results.length>100?r.results[99].id:null};
  }
  async denied(p:IntegrationPrincipal,scope:Scope|null,error:'scope_denied'|'unauthorized',now:number){
    // Known credentials only. Deduplicate attempts into fixed buckets; no content or raw headers.
    await this.db.prepare(`INSERT INTO ai_audit(at,request_id,user_id,grant_id,action,scope,result,error_code,version)
      SELECT ?,?,user_id,id,'probe',?,'denied',?,version FROM ai_grants
      WHERE id=? AND user_id=? AND environment=? ON CONFLICT DO NOTHING`)
      .bind(now,crypto.randomUUID(),scope,error,p.grantId,p.userId,p.environment).run();
  }
  async probe(p:IntegrationPrincipal,scope:Scope,now:number):Promise<'success'|'unauthorized'|'quota'>{
    // One conditional insert is the authorization linearization point. Revoke,
    // expiry or reduction committed before it prevents success and success audit.
    const condition=`g.id=? AND g.user_id=? AND g.environment='test' AND g.version=?
      AND g.created_at<=? AND g.expires_at>? AND g.revoked_at IS NULL
      AND EXISTS(SELECT 1 FROM json_each(g.scopes) WHERE value=?)`;
    const args=[p.grantId,p.userId,p.version,now,now,scope] as const;
    const r=await this.db.prepare(`INSERT INTO ai_audit(at,request_id,user_id,grant_id,action,scope,result,version)
      SELECT ?,?,g.user_id,g.id,'probe',?,'success',g.version FROM ai_grants g WHERE ${condition}
      AND (SELECT count(*) FROM ai_audit WHERE user_id=g.user_id AND action='probe' AND result='success' AND at>?)<60
      AND (SELECT count(*) FROM ai_audit WHERE grant_id=g.id AND action='probe' AND result='success' AND at>?)<10`)
      .bind(now,crypto.randomUUID(),scope,...args,now-3600000,now-60000).run();
    if(r.meta.changes===1)return 'success';
    const current=await this.db.prepare(`SELECT 1 AS active FROM ai_grants g WHERE ${condition}`).bind(...args).first();
    return current?'quota':'unauthorized';
  }
}
