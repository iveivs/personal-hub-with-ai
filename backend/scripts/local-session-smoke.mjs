// CI-only synthetic sessions on the local D1 database. No real GitHub calls,
// no cloud credentials, no test endpoint or authentication bypass in the Worker.
import assert from 'node:assert/strict';
import {spawn,execFileSync} from 'node:child_process';
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {request as httpsRequest} from 'node:https';
import {setTimeout as delay} from 'node:timers/promises';
const origin='https://127.0.0.1:8790';
const wrangler='node_modules/wrangler/bin/wrangler.js';
const config='wrangler.pwa.local.jsonc',persist='.wrangler/test-state';
const env={...process.env,WRANGLER_SEND_METRICS:'false'};
const now=Date.now();
const owners=[randomUUID(),randomUUID()],tokens=Array.from({length:3},()=>randomBytes(32).toString('base64url'));
const hash=token=>createHash('sha256').update(token).digest('hex');
// All interpolated values here are generated UUIDs, hex hashes or integers.
// Only the local DB is seeded; no plaintext session token enters SQL.
const statements=owners.map(id=>"INSERT INTO users(id,timezone,created_at,updated_at) VALUES ('"+id+"','UTC',"+now+","+now+");");
for(let i=0;i<tokens.length;i++)statements.push("INSERT INTO web_sessions(token_hash,user_id,created_at,expires_at) VALUES ('"+hash(tokens[i])+"','"+owners[i===1?1:0]+"',"+(now-10000)+","+(i===2?now-1000:now+3600000)+");");
execFileSync(process.execPath,[wrangler,'d1','execute','DB','--local','--config',config,'--persist-to',persist,'--command',statements.join(' ')],{env,stdio:'ignore'});
const worker=spawn(process.execPath,[wrangler,'dev','--local','--config',config,'--local-protocol','https','--port','8790','--ip','127.0.0.1','--persist-to',persist,'--var','APP_ORIGIN:'+origin],{stdio:'inherit',env});
let exited=false;worker.once('exit',()=>{exited=true;});
function req(path,{token,method='GET',body,source}={}){
 return new Promise((resolve,reject)=>{
  // Trust only this loopback test server's self-signed certificate. No global
  // TLS override; all real provider HTTPS calls use normal verification.
  const headers={Accept:'application/json',...(token?{Cookie:'__Host-ph_session='+token}:{}),...(source?{Origin:source}:{}),...(body===undefined?{}:{'Content-Type':'application/json'})};
  const r=httpsRequest(origin+path,{method,headers,rejectUnauthorized:false,timeout:3000},res=>{
   const chunks=[];res.on('data',x=>chunks.push(x));res.on('end',()=>{const text=Buffer.concat(chunks).toString('utf8');let data;try{data=JSON.parse(text);}catch{}resolve({status:res.statusCode,headers:res.headers,data});});
  });
  r.on('timeout',()=>r.destroy(new Error('Local request timeout')));r.on('error',reject);r.end(body===undefined?undefined:JSON.stringify(body));
 });
}
async function ready(){
 for(let i=0;i<200;i++){
  if(exited)throw new Error('Local HTTPS Worker exited');
  try{if((await req('/health')).status===200)return;}catch{}
  await delay(200);
 }
 throw new Error('Local HTTPS Worker startup timed out');
}
try{
 await ready();
 const [a,b,expired]=tokens;
 assert.equal((await req('/api/v1/session')).status,401);
 assert.equal((await req('/api/v1/session',{token:expired})).status,401);
 const session=await req('/api/v1/session',{token:a});
 assert.equal(session.status,200);assert.equal(session.data.authenticated,true);
 assert.equal(session.headers['cache-control'],'no-store');
 assert.equal((await req('/api/v1/tasks',{token:a,method:'POST',source:'https://other.invalid',body:{title:'Synthetic'}})).status,403);
 const created=await req('/api/v1/tasks',{token:a,method:'POST',source:origin,body:{title:'Synthetic local task'}});
 assert.equal(created.status,201);const task=created.data;
 assert.equal((await req('/api/v1/tasks/'+task.id,{token:b})).status,404);
 assert.deepEqual((await req('/api/v1/tasks',{token:b})).data,{items:[],nextCursor:null});
 const edited=await req('/api/v1/tasks/'+task.id,{token:a,method:'PATCH',source:origin,body:{title:'Synthetic edited',version:task.version}});
 assert.equal(edited.status,200);
 assert.equal((await req('/api/v1/tasks/'+task.id,{token:a,method:'PATCH',source:origin,body:{title:'Stale',version:task.version}})).status,409);
 assert.equal((await req('/api/v1/tasks/'+task.id,{token:a})).data.title,'Synthetic edited');
 const logout=await req('/auth/logout',{token:a,method:'POST',source:origin});
 assert.equal(logout.status,200);assert.ok(logout.headers['set-cookie']?.some(s=>s.includes('Max-Age=0')));
 assert.equal((await req('/api/v1/session',{token:a})).status,401);
 assert.equal((await req('/api/v1/session',{token:b})).status,200);
 console.log('Local HTTPS Worker/D1: real session hashes, expiry, CSRF, owner isolation, task persistence, stale update and logout revocation verified.');
}finally{worker.kill('SIGTERM');}
