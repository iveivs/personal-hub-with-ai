// Local-only security foundation; all credentials are generated in memory.
// No provider calls, remote database, production origin, or cloud deployment.
import assert from 'node:assert/strict';
import {spawn,execFileSync} from 'node:child_process';
import {once} from 'node:events';
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {request as httpsRequest} from 'node:https';
import {setTimeout as delay} from 'node:timers/promises';

const origin='https://127.0.0.1:8791',root='/api/v1/integrations',probe='/api/v1/ai/probe/';
const wrangler='node_modules/wrangler/bin/wrangler.js',config='wrangler.ai.local.jsonc';
const local=JSON.parse(await readFile(config,'utf8'));
assert.equal(local.vars.AI_ENABLED,'false');
assert.equal(local.vars.AI_ENVIRONMENT,'test');
assert.equal(local.vars.APP_ORIGIN,origin);
assert.equal(local.workers_dev,false);
assert.equal(local.preview_urls,false);
assert.equal(local.d1_databases[0].database_id,'00000000-0000-4000-8000-000000000001');
assert.equal(local.d1_databases[0].migrations_dir,'migrations-ai-local');
const persist=await mkdtemp(join(tmpdir(),'personalhub-ai-local-'));
const env={...process.env,WRANGLER_SEND_METRICS:'false'};
const hash=token=>createHash('sha256').update(token).digest('hex');
const owner=[randomUUID(),randomUUID()],tokens=Array.from({length:4},()=>randomBytes(32).toString('base64url'));
const [a,b,stale,expired]=tokens;
let worker;
const cli=(args)=>execFileSync(process.execPath,[wrangler,...args,'--local','--persist-to',persist],{env,stdio:'ignore'});
async function stop(){
  if(!worker)return;
  const w=worker;worker=undefined;
  if(w.exitCode!==null||w.signalCode!==null)return;
  const closed=once(w,'exit');
  w.kill();
  await closed;
  for(let i=0;i<50;i++){
    try{await req('/health');}catch{return;}
    await delay(100);
  }
  throw new Error('Local AI Worker did not stop');
}
function req(path,{cookie,bearer,method='GET',body,source=origin,headers={}}={}){
  return new Promise((resolve,reject)=>{
    const h={Accept:'application/json',...(cookie?{Cookie:'__Host-ph_session='+cookie}:{}),
      ...(bearer?{Authorization:'Bearer '+bearer}:{}),...(source?{Origin:source}:{}),
      ...(body===undefined?{}:{'Content-Type':'application/json'}),...headers};
    // TLS exception applies only to this loopback Wrangler self-signed cert.
    const r=httpsRequest(origin+path,{method,headers:h,rejectUnauthorized:false,timeout:5000},res=>{
      const chunks=[];res.on('data',x=>chunks.push(x));res.on('end',()=>{
        let data;try{data=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{}
        resolve({status:res.statusCode,headers:res.headers,data});
      });
    });
    r.on('timeout',()=>r.destroy(new Error('Local request timeout')));r.on('error',reject);r.end(body===undefined?undefined:JSON.stringify(body));
  });
}
async function start(enabled){
  worker=spawn(process.execPath,[wrangler,'dev','--local','--config',config,'--local-protocol','https','--port','8791','--ip','127.0.0.1','--persist-to',persist,...(enabled?['--var','AI_ENABLED:true']:[])],{stdio:'inherit',env});
  for(let i=0;i<200;i++){
    if(worker.exitCode!==null)throw new Error('Local AI Worker exited');
    try{if((await req('/health')).status===200)return;}catch{}
    await delay(200);
  }
  throw new Error('Local AI Worker startup timed out');
}
const call=async(path,options={},status=200)=>{
  const response=await req(path,options);
  assert.equal(response.status,status,(options.method??'GET')+' '+path+' returned '+response.status);
  assert.equal(response.headers['cache-control'],'no-store');
  return response.data;
};
const create=(cookie=a,body={})=>call(root+'/grants',{cookie,method:'POST',body:{label:'Synthetic connector',scopes:['calendar.read','calendar.create'],ttlSeconds:120,confirm:true,...body}},201);
const revoke=(id,cookie=a)=>call(root+'/grants/'+id+'/revoke',{cookie,method:'POST'});
try{
  cli(['d1','migrations','apply','DB','--config','wrangler.local.jsonc']);
  cli(['d1','migrations','apply','DB','--config',config]);
  const now=Date.now();
  const statements=owner.map(id=>"INSERT INTO users VALUES ('"+id+"','UTC',"+now+","+now+");");
  for(let i=0;i<tokens.length;i++){
    const created=now-(i>=2?600000:1000),expires=i===3?now-1000:now+3600000;
    statements.push("INSERT INTO web_sessions(token_hash,user_id,created_at,expires_at) VALUES ('"+hash(tokens[i])+"','"+owner[i===1?1:0]+"',"+created+","+expires+");");
  }
  // Controlled failure fixture: no production table/trigger is touched.
  statements.push("CREATE TRIGGER synthetic_audit_failure BEFORE INSERT ON ai_audit WHEN NEW.scope='calendar.restore' OR (NEW.action='grant.issue' AND EXISTS(SELECT 1 FROM ai_grants WHERE id=NEW.grant_id AND label='Synthetic failure')) BEGIN SELECT RAISE(ABORT,'synthetic audit failure'); END;");
  cli(['d1','execute','DB','--config',config,'--command',statements.join(' ')]);
  await start(true);
  await call(root+'/grants',{method:'POST',cookie:stale,body:{label:'Synthetic',scopes:['calendar.read'],ttlSeconds:30,confirm:true}},403);
  await call(root+'/grants',{method:'POST',cookie:expired,body:{label:'Synthetic',scopes:['calendar.read'],ttlSeconds:30,confirm:true}},401);
  await call(root+'/grants',{method:'POST',cookie:a,source:'https://foreign.invalid',body:{}},403);
  await call(root+'/grants',{method:'POST',cookie:a,body:{label:'Synthetic',scopes:['calendar.read'],ttlSeconds:30,confirm:true,userId:owner[1]}},400);
  const g=await create(),other=await create(b,{scopes:['calendar.update']});
  assert.equal(typeof g.token,'string');
  const list=await call(root+'/grants',{cookie:a,headers:{'X-User-Id':owner[1]}});
  assert.deepEqual(list.items.map(x=>x.id),[g.id]);assert.ok(!JSON.stringify(list).includes('token'));
  await call(root+'/grants/'+g.id+'/revoke',{method:'POST',cookie:b},404);
  await call(probe+'calendar.read',{cookie:a},401);
  await call(probe+'calendar.read',{cookie:a,bearer:g.token},401);
  await call(probe+'calendar.read',{bearer:a},401);
  await call(probe+'calendar.read',{bearer:g.token.replace('phai_test','phai_prod')},401);
  await call(probe+'calendar.read',{bearer:g.token.slice(0,-1)+(g.token.endsWith('A')?'B':'A')},401);
  await call('/api/v1/session',{bearer:g.token},401);
  await call('/api/v1/session',{bearer:g.token,cookie:a},401);
  await call('/api/v1/session',{cookie:a});
  await call('/api/v1/calendar',{bearer:g.token},401);
  await call('/api/v1/ai/calendar/operations',{bearer:g.token},404);
  await call(root+'/audit',{bearer:g.token},401);
  assert.deepEqual(await call(probe+'calendar.read',{bearer:g.token,headers:{'X-User-Id':owner[1]}}),{ok:true});
  await call(probe+'calendar.create',{bearer:g.token});
  await call(probe+'calendar.read?userId='+owner[1],{bearer:g.token},400);
  await call(probe+'calendar.delete',{bearer:g.token},403);
  await call(probe+'calendar.update',{bearer:other.token});
  await call(probe+'calendar.read',{bearer:other.token},403);
  await call(root+'/grants/'+g.id,{cookie:a,method:'PATCH',body:{version:0,scopes:['calendar.update']}},403);
  const reductions=await Promise.all([0,1].map(()=>req(root+'/grants/'+g.id,{cookie:a,method:'PATCH',body:{version:0,scopes:['calendar.read']}})));
  assert.deepEqual(reductions.map(r=>r.status).sort(),[200,409]);
  await call(probe+'calendar.create',{bearer:g.token},403);
  const concurrent=await Promise.all([req(probe+'calendar.read',{bearer:g.token}),req(root+'/grants/'+g.id+'/revoke',{cookie:a,method:'POST'}),req(probe+'calendar.read',{bearer:g.token})]);
  assert.equal(concurrent[1].status,200);
  for(const i of [0,2])assert.ok([200,401].includes(concurrent[i].status));
  await call(probe+'calendar.read',{bearer:g.token},401);
  const audit=(await call(root+'/audit',{cookie:a})).items;
  const revokeEntry=audit.find(x=>x.grant_id===g.id&&x.action==='grant.revoke');
  assert.ok(revokeEntry);
  assert.equal(audit.filter(x=>x.grant_id===g.id&&x.action==='grant.reduce').length,1);
  assert.ok(audit.filter(x=>x.grant_id===g.id&&x.action==='probe'&&x.result==='success').every(x=>x.id<revokeEntry.id));
  assert.ok(!JSON.stringify(audit).includes(g.token));
  assert.ok(!JSON.stringify(audit).includes('Synthetic connector'));
  assert.ok((await call(root+'/audit',{cookie:b})).items.every(x=>x.grant_id===other.id));
  // Audit failure blocks both a new credential and an allowed probe.
  const before=(await call(root+'/grants',{cookie:a})).items.length;
  await call(root+'/grants',{method:'POST',cookie:a,body:{label:'Synthetic failure',scopes:['calendar.read'],ttlSeconds:60,confirm:true}},503);
  assert.equal((await call(root+'/grants',{cookie:a})).items.length,before);
  const failure=await create(a,{scopes:['calendar.restore']});
  await call(probe+'calendar.restore',{bearer:failure.token},503);
  const expiring=await create(a,{ttlSeconds:1});
  await delay(1250);
  await call(probe+'calendar.read',{bearer:expiring.token},401);
  const limited=await create(a,{scopes:['calendar.read']});
  const burst=await Promise.all(Array.from({length:11},()=>req(probe+'calendar.read',{bearer:limited.token})));
  assert.equal(burst.filter(x=>x.status===200).length,10);
  assert.equal(burst.filter(x=>x.status===429).length,1);
  const live=await create(a);
  await stop();
  await start(false); // config default, previously issued credentials remain disabled
  await call(probe+'calendar.read',{bearer:live.token},503);
  await call('/api/v1/session',{cookie:a});
  await call(root+'/grants',{cookie:a,method:'POST',body:{label:'Synthetic',scopes:['calendar.read'],ttlSeconds:60,confirm:true}},503);
  await call(root+'/revoke-all',{cookie:a,method:'POST'});
  assert.ok((await call(root+'/grants',{cookie:a})).items.every(x=>x.state==='revoked'));
  assert.equal((await call(root+'/grants',{cookie:b})).items[0].state,'active');
  console.log('Local AI security: real D1 grants, isolation, expiry/revoke, CAS/race, audit rollback, quota and disabled-by-default passed.');
}finally{
  try{await stop();}finally{await rm(persist,{recursive:true,force:true});}
}
