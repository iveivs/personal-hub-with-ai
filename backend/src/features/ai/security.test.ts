import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DatabaseSync,type SQLInputValue } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { timingSafeEqual } from 'node:crypto';
import { createApp } from '../../app';
import { hashToken,randomToken } from '../../auth/sessionRepository';
import { GrantRepository } from './grants';
import { TEST_ORIGIN, aiEnabled, hasScope, parseIntegrationToken, scopeSchema, MAX_TTL_MS } from './security';
import type { Bindings } from '../../types';

const baseTime=Date.parse('2026-12-22T07:00:00Z');
const root='/api/v1/integrations',probe='/api/v1/ai/probe/';
const draft={label:'Synthetic connector',scopes:['calendar.read','calendar.create'],ttlSeconds:60,confirm:true};
let sql:DatabaseSync;
beforeEach(()=>{
  // Node's Web Crypto has no Workers timingSafeEqual extension. Unit adapter
  // uses Node's native constant-time comparison; the real Worker is tested separately.
  Object.defineProperty(crypto.subtle,'timingSafeEqual',{configurable:true,value:(a:Uint8Array,b:Uint8Array)=>timingSafeEqual(a,b)});
});
afterEach(()=>{sql?.close();Reflect.deleteProperty(crypto.subtle,'timingSafeEqual');});

async function fixture(){
  sql=new DatabaseSync(':memory:');
  sql.exec('PRAGMA foreign_keys=ON');
  for(const name of ['0001_initial.sql','0002_workspace_and_sessions.sql'])sql.exec(readFileSync(new URL('../../../migrations/'+name,import.meta.url),'utf8'));
  sql.exec(readFileSync(new URL('../../../migrations-ai-local/0012_ai_security_foundation.sql',import.meta.url),'utf8'));
  sql.exec("INSERT INTO users VALUES ('synthetic-a','UTC',1,1),('synthetic-b','UTC',1,1)");
  const [a,b,stale,expired]=Array.from({length:4},()=>randomToken());
  for(const [token,user,created,expires] of [[a,'synthetic-a',baseTime-1000,baseTime+3600000],[b,'synthetic-b',baseTime-1000,baseTime+3600000],[stale,'synthetic-a',baseTime-600000,baseTime+3600000],[expired,'synthetic-a',baseTime-600000,baseTime-1]] as const)
    sql.prepare('INSERT INTO web_sessions(token_hash,user_id,created_at,expires_at) VALUES (?,?,?,?)').run(await hashToken(token),user,created,expires);
  const db={prepare:(query:string)=>({bind:(...args:SQLInputValue[])=>({
    first:async()=>sql.prepare(query).get(...args)??null,
    all:async()=>({results:sql.prepare(query).all(...args)}),
    run:async()=>({meta:{changes:Number(sql.prepare(query).run(...args).changes)}})
  })})} as unknown as D1Database;
  let now=baseTime;
  const app=createApp({clock:()=>now});
  const env:Bindings={DB:db,APP_ORIGIN:TEST_ORIGIN,AI_ENVIRONMENT:'test',AI_ENABLED:'true'};
  async function req(path:string,{method='GET',cookie,bearer,body,origin=TEST_ORIGIN,url=TEST_ORIGIN,bindings={},headers={}}:{
    method?:string;cookie?:string;bearer?:string;body?:unknown;origin?:string;url?:string;bindings?:Partial<Bindings>;headers?:Record<string,string>
  }={}){
    const res=await app.request(url+path,{method,headers:{...(cookie?{Cookie:'__Host-ph_session='+cookie}:{}),...(bearer?{Authorization:'Bearer '+bearer}:{}),Origin:origin,...headers,...(body===undefined?{}:{'Content-Type':'application/json'})},...(body===undefined?{}:{body:JSON.stringify(body)})},{...env,...bindings});
    return {status:res.status,body:await res.json() as any,cache:res.headers.get('Cache-Control')};
  }
  const issue=async(cookie=a,body:unknown=draft)=>req(root+'/grants',{method:'POST',cookie,body});
  return {a,b,stale,expired,db,req,issue,setNow:(n:number)=>{now=n;}};
}
describe('AI foundation',()=>{
  it('is off by default, hard-gated to loopback test, and has independent scopes',()=>{
    const db={} as D1Database;
    expect(aiEnabled({DB:db},TEST_ORIGIN)).toBe(false);
    expect(aiEnabled({DB:db,APP_ORIGIN:TEST_ORIGIN,AI_ENVIRONMENT:'production',AI_ENABLED:'true'},TEST_ORIGIN)).toBe(false);
    expect(aiEnabled({DB:db,APP_ORIGIN:'https://example.invalid',AI_ENVIRONMENT:'test',AI_ENABLED:'true'},'https://example.invalid')).toBe(false);
    expect(parseIntegrationToken('Bearer '+randomToken())).toBeNull();
    expect(parseIntegrationToken('Bearer phai_prod.'+crypto.randomUUID()+'.'+randomToken())).toBeNull();
    const p={grantId:'synthetic',userId:'synthetic',environment:'test' as const,scopes:['calendar.create' as const],expiresAt:baseTime+1,version:0};
    for(const scope of scopeSchema.options)expect(hasScope(p,scope)).toBe(scope==='calendar.create');
  });
  it('requires cookie, exact Origin, fresh actual session and explicit confirmation; stores only hash',async()=>{
    const f=await fixture();
    for(const cookie of [undefined,f.expired])expect((await f.req(root+'/grants',{method:'POST',cookie,body:draft})).status).toBe(401);
    expect((await f.issue(f.stale)).status).toBe(403);
    expect((await f.req(root+'/grants',{method:'POST',cookie:f.a,body:draft,origin:'https://foreign.invalid'})).status).toBe(403);
    for(const body of [{...draft,confirm:false},{...draft,userId:'synthetic-b'},{...draft,scopes:['*']},{...draft,scopes:['calendar.read','calendar.read']},{...draft,ttlSeconds:MAX_TTL_MS/1000+1}])
      expect((await f.issue(f.a,body)).status).toBe(400);
    const issued=await f.issue();
    expect(issued.status).toBe(201);expect(issued.cache).toBe('no-store');
    const g=issued.body;
    const stored=sql.prepare('SELECT * FROM ai_grants').get()!;
    expect(stored.user_id).toBe('synthetic-a');
    expect(stored.token_hash).toBe(await hashToken(g.token.split('.')[2]));
    expect(JSON.stringify(stored)).not.toContain(g.token);
    const listed=await f.req(root+'/grants',{cookie:f.a});
    expect(listed.body.items[0].id).toBe(g.id);
    expect(JSON.stringify(listed.body)).not.toMatch(/token|hash/);
    expect((await f.req(root+'/grants',{cookie:f.b,headers:{'X-User-Id':'synthetic-a'}})).body.items).toEqual([]);
  });
  it('isolates routes, rejects credential mixing and scopes, and blocks owner/production substitution',async()=>{
    const f=await fixture(),g=(await f.issue()).body;
    for(const path of ['/api/v1/ai','/api/v1/ai/','/api/v1/ai/unknown',probe+'calendar.read'])
      expect((await f.req(path,{cookie:f.a})).status).toBe(401);
    expect((await f.req(probe+'calendar.read',{bearer:g.token,cookie:f.a})).status).toBe(401);
    expect((await f.req(probe+'calendar.read',{bearer:f.a})).status).toBe(401);
    expect((await f.req('/api/v1/session',{bearer:g.token})).status).toBe(401);
    expect((await f.req('/api/v1/session',{bearer:g.token,cookie:f.a})).status).toBe(401);
    expect((await f.req('/api/v1/session',{cookie:f.a})).status).toBe(200);
    expect((await f.req(root+'/grants',{bearer:g.token})).status).toBe(401);
    expect((await f.req(root+'/grants',{bearer:g.token,cookie:f.a})).status).toBe(401);
    expect((await f.req(probe+'calendar.read',{bearer:g.token.replace('phai_test','phai_prod')})).status).toBe(401);
    expect((await f.req(probe+'calendar.read',{bearer:g.token,bindings:{AI_ENABLED:'false'}})).status).toBe(503);
    expect((await f.req(probe+'calendar.read',{bearer:g.token,bindings:{AI_ENVIRONMENT:'production'}})).status).toBe(503);
    expect((await f.req(probe+'calendar.read',{bearer:g.token,url:'https://example.invalid',bindings:{APP_ORIGIN:'https://example.invalid'}})).status).toBe(503);
    expect((await f.req('/api/v1/ai/calendar/operations',{bearer:g.token})).status).toBe(404);
    expect((await f.req(probe+'calendar.read?userId=synthetic-b',{bearer:g.token})).status).toBe(400);
    expect((await f.req(probe+'calendar.read',{bearer:g.token,headers:{'X-User-Id':'synthetic-b'}})).body).toEqual({ok:true});
    expect((await f.req(probe+'calendar.create',{bearer:g.token})).status).toBe(200);
    for(const scope of ['calendar.update','calendar.delete','calendar.restore'])expect((await f.req(probe+scope,{bearer:g.token})).status).toBe(403);
    expect((await f.req(root+'/audit',{cookie:f.b})).body.items).toEqual([]);
    const audit=(await f.req(root+'/audit',{cookie:f.a})).body.items;
    expect(audit).toHaveLength(6);
    expect(JSON.stringify(audit)).not.toContain(g.token);
    expect(JSON.stringify(audit)).not.toContain(draft.label);
    expect(JSON.stringify(audit)).not.toContain('synthetic-b');
  });
  it('atomically checks latest grant at probe, supports reduction/revoke/expiry and denies stale CAS',async()=>{
    const f=await fixture(),g=(await f.issue()).body;
    const r=new GrantRepository(f.db);
    const parsed=parseIntegrationToken('Bearer '+g.token)!;
    const stalePrincipal=(await r.authenticate(parsed.id,parsed.secret,baseTime))!;
    const path=root+'/grants/'+g.id;
    expect((await f.req(path,{cookie:f.b,method:'PATCH',body:{scopes:['calendar.read'],version:0}})).status).toBe(404);
    expect((await f.req(path,{cookie:f.a,method:'PATCH',body:{scopes:['calendar.update'],version:0}})).status).toBe(403);
    expect((await f.req(path,{cookie:f.stale,method:'PATCH',body:{scopes:['calendar.read'],version:0}})).status).toBe(200);
    expect(await r.probe(stalePrincipal,'calendar.create',baseTime)).toBe('unauthorized');
    expect((await f.req(path,{cookie:f.a,method:'PATCH',body:{scopes:['calendar.read'],version:0}})).status).toBe(409);
    expect((await f.req(probe+'calendar.create',{bearer:g.token})).status).toBe(403);
    expect((await f.req(path+'/revoke',{cookie:f.b,method:'POST'})).status).toBe(404);
    const beforeRevoke=(await r.authenticate(parsed.id,parsed.secret,baseTime))!;
    expect((await f.req(path+'/revoke',{cookie:f.a,method:'POST',bindings:{AI_ENABLED:'false'}})).status).toBe(200);
    expect(await r.probe(beforeRevoke,'calendar.read',baseTime)).toBe('unauthorized');
    expect((await f.req(probe+'calendar.read',{bearer:g.token})).status).toBe(401);
    const second=(await f.issue()).body;
    const secondParsed=parseIntegrationToken('Bearer '+second.token)!;
    const beforeExpiry=(await r.authenticate(secondParsed.id,secondParsed.secret,baseTime))!;
    f.setNow(baseTime+60000);
    expect(await r.probe(beforeExpiry,'calendar.read',baseTime+60000)).toBe('unauthorized');
    expect((await f.req(probe+'calendar.read',{bearer:second.token})).status).toBe(401);
    const audit=(await f.req(root+'/audit',{cookie:f.a})).body.items;
    expect(audit.filter((x:any)=>x.action==='grant.revoke')).toHaveLength(1);
    expect(audit.some((x:any)=>x.action==='grant.reduce')).toBe(true);
    expect(audit.some((x:any)=>x.action==='probe'&&x.result==='success')).toBe(false);
  });
  it('fails closed when audit is unavailable; grant changes roll back',async()=>{
    const f=await fixture(),g=(await f.issue()).body;
    sql.exec("CREATE TRIGGER fail_ai_audit BEFORE INSERT ON ai_audit BEGIN SELECT RAISE(ABORT,'synthetic failure'); END;");
    expect((await f.issue()).status).toBe(503);
    expect(sql.prepare('SELECT count(*) AS n FROM ai_grants').get()?.n).toBe(1);
    const denied=await f.req(probe+'calendar.read',{bearer:g.token});
    expect(denied.status).toBe(503);expect(denied.body).toEqual({error:'unavailable'});
    expect((await f.req(root+'/grants/'+g.id+'/revoke',{cookie:f.a,method:'POST'})).status).toBe(503);
    expect(sql.prepare('SELECT revoked_at FROM ai_grants').get()?.revoked_at).toBeNull();
  });
});
