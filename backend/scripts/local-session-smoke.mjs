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
const owners=[randomUUID(),randomUUID()],tokens=Array.from({length:4},()=>randomBytes(32).toString('base64url'));
const hash=token=>createHash('sha256').update(token).digest('hex');
// All interpolated values here are generated UUIDs, hex hashes or integers.
// Only the local DB is seeded; no plaintext session token enters SQL.
const generation=randomUUID();
const statements=owners.map(id=>"INSERT INTO users(id,timezone,created_at,updated_at) VALUES ('"+id+"','UTC',"+now+","+now+");");
for(const id of owners)statements.push("INSERT INTO finance_control(user_id,generation,status) VALUES ('"+id+"','"+generation+"','active');");
for(let i=0;i<tokens.length;i++)statements.push("INSERT INTO web_sessions(token_hash,user_id,created_at,expires_at) VALUES ('"+hash(tokens[i])+"','"+owners[i===1?1:0]+"',"+(now-10000)+","+(i===2?now-1000:now+3600000)+");");
execFileSync(process.execPath,[wrangler,'d1','execute','DB','--local','--config',config,'--persist-to',persist,'--command',statements.join(' ')],{env,stdio:'ignore'});
execFileSync(process.execPath,[wrangler,'d1','execute','FINANCE_DB','--local','--config',config,'--persist-to',persist,'--command',owners.map(id=>"INSERT INTO finance_state(user_id,generation,revision) VALUES ('"+id+"','"+generation+"',0);").join(' ')],{env,stdio:'ignore'});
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
 const [a,b,expired,secondDevice]=tokens;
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
 // All requests below use real D1 storage, not a mocked SQL adapter.
 const call=async(path,method='GET',body,token=a,status=200)=>{
  const response=await req('/api/v1'+path,{token,method,body,source:origin});
  assert.equal(response.status,status,method+' '+path+' returned '+response.status);
  return response.data;
 };
 const context=await call('/contexts/initialize','POST');
 assert.equal(context.items.length,5);
 const universal=context.items.find(x=>x.name==='@везде');
 assert.ok(universal);
 const tag=await call('/tags','POST',{name:'Synthetic tag'},a,201);
 const inbox=await call('/tasks','POST',{title:'Synthetic project',notes:'Keep',tagIds:[tag.id]},a,201);
 assert.deepEqual(inbox.tagIds,[tag.id]);
 const converted=await call('/projects/from-inbox','POST',{taskId:inbox.id,version:inbox.version,title:'Synthetic project',outcome:'Done',first:'First'},a,201);
 assert.equal(converted.task.id,inbox.id);
 assert.deepEqual(converted.task.tagIds,[tag.id]);
 assert.equal(converted.task.projectId,converted.project.id);
 const next=await call('/tasks/'+inbox.id,'PATCH',{version:converted.task.version,contextId:universal.id},secondDevice);
 assert.equal(next.contextId,universal.id);
 assert.equal((await call('/tasks/'+inbox.id)).version,next.version);
 await call('/projects/'+converted.project.id,'PATCH',{version:converted.project.version,status:'done'},a,409);
 assert.deepEqual((await call('/projects','GET',undefined,b)).items,[]);
 assert.deepEqual((await call('/tags','GET',undefined,b)).items,[]);
 const day='2026-01-11';
 const meal={title:'Synthetic meal',date:day,time:'13:00',meal:'lunch',grams:200,kcal:300,protein:null,fat:0,carbs:null,source:'manual',notes:''};
 const sleep={type:'night',startMs:Date.parse('2026-01-10T20:00:00Z'),endMs:Date.parse('2026-01-11T04:00:00Z'),timezone:'Europe/Moscow',quality:4,notes:''};
 const workout={date:day,title:'Synthetic workout',type:'strength',minutes:60,kcal:null,bpm:null,notes:'',sets:[{id:'one',name:'Synthetic exercise',kg:60,reps:10,minutes:null},{id:'two',name:'Synthetic exercise',kg:65,reps:8,minutes:null}]};
 const changes={meals:{...meal,kcal:350},sleep:{...sleep,notes:'Edited'},workouts:{...workout,sets:[workout.sets[1]]}};
 const drafts={meals:meal,sleep,workouts:workout};
 const savedRows=[];
 for(const [kind,draft] of Object.entries(drafts)){
  const path='/'+kind;
  const row=await call(path,'POST',draft,a,201);
  const own=path+'/'+row.id;
  assert.equal((await call(own,'GET',undefined,secondDevice)).id,row.id);
  await call(own,'GET',undefined,b,404);
  assert.deepEqual(await call(path,'GET',undefined,b),{items:[],nextCursor:null});
  assert.deepEqual(await call(path+'?from=2026-02-01'),{items:[],nextCursor:null});
  if(kind==='sleep')await call(path,'POST',draft,a,409);
  const updated=await call(own,'PUT',{version:row.version,data:changes[kind]},secondDevice);
  await call(own,'PUT',{version:row.version,data:draft},a,409);
  const read=await call(own);
  assert.deepEqual(read,updated);
  if(kind==='meals'){assert.equal(read.kcal,350);assert.equal(read.protein,null);assert.equal(read.fat,0);}
  if(kind==='sleep'){assert.equal(read.day,day);assert.equal(read.start,'2026-01-10T23:00');assert.equal(read.notes,'Edited');}
  if(kind==='workouts')assert.deepEqual(read.sets,[workout.sets[1]]);
  const trashed=await call(own+'/trash','POST',{version:updated.version});
  assert.deepEqual(await call(path),{items:[],nextCursor:null});
  assert.equal((await call(path+'?view=trash')).items[0].id,row.id);
  const restored=await call(own+'/restore','POST',{version:trashed.version},secondDevice);
  assert.equal(restored.deletedAt,null);
  savedRows.push([own,restored]);
 }
 const account={id:'synthetic-card',name:'Synthetic card',kind:'card',openingMinor:null,openingDay:day};
 const category={id:'synthetic-cat',name:'Synthetic',direction:'expense'};
 const entry={id:'synthetic-entry',kind:'expense',day,time:null,timezone:'Europe/Moscow',amountMinor:12345,accountId:account.id,categoryId:category.id,title:'Synthetic expense',notes:'',source:'manual',deleted:false};
 const change=(revision,actions,token=a)=>call('/finance/change','POST',{generation,revision,key:randomUUID(),actions},token);
 await change(0,[{kind:'account',data:account},{kind:'category',data:category},{kind:'entry',data:entry}]);
 assert.equal((await call('/finance/ledger','GET',undefined,b)).ledger.entries.length,0);
 await change(1,[{kind:'entry',data:{...entry,amountMinor:12450}}],secondDevice);
 assert.equal((await call('/finance/ledger')).ledger.entries[0].amountMinor,12450);
 const trash={generation,revision:2,key:randomUUID(),actions:[{kind:'trash',id:entry.id}]};
 const preview=await call('/finance/change','POST',trash,a,202);
 await call('/finance/change','POST',{...trash,confirmationToken:preview.confirmationToken},a);
 assert.equal((await call('/finance/ledger')).ledger.entries[0].deleted,true);
 await change(3,[{kind:'restore',id:entry.id}]);
 assert.equal((await call('/finance/ledger')).ledger.entries[0].deleted,false);
 const calendarDraft={title:'Synthetic calendar',notes:'',allDay:false,start:'2026-01-11T09:00',end:'2026-01-11T10:00',timezone:'Europe/Moscow',recurrence:{frequency:'weekly',until:null,count:4}};
 const calendarId=crypto.randomUUID();
 const calendarRow=await call('/calendar','POST',{id:calendarId,data:calendarDraft},a,201);
 assert.equal((await call('/calendar','POST',{id:calendarId,data:calendarDraft},secondDevice)).id,calendarId);
 await call('/calendar/'+calendarId,'GET',undefined,b,404);
 assert.deepEqual(await call('/calendar','GET',undefined,b),{items:[],nextCursor:null});
 const splitCommand={kind:'edit',scope:'future',ordinal:2,version:calendarRow.version,draft:{...calendarDraft,start:'2026-01-25T09:00',end:'2026-01-25T10:00',recurrence:{...calendarDraft.recurrence,count:2}}};
 const split=await call('/calendar/'+calendarId+'/change','POST',splitCommand,secondDevice);
 assert.equal(split.current.draft.recurrence.count,2);assert.equal(split.next.draft.recurrence.count,2);
 await call('/calendar/'+calendarId+'/change','POST',splitCommand,a,409);
 assert.equal((await call('/calendar')).items.length,2);
 const removed=await call('/calendar/'+split.next.id+'/change','POST',{kind:'trash',scope:'one',ordinal:0,version:split.next.version});
 assert.equal(removed.current.exceptions[0].deleted,true);
 const restoredEvent=await call('/calendar/'+split.next.id+'/change','POST',{kind:'restore',scope:'one',ordinal:0,version:removed.current.version},secondDevice);
 assert.equal(restoredEvent.current.exceptions[0].deleted,false);
 const metric=await call('/metrics/'+day,'PATCH',{version:null,energy:4});
 const updatedMetric=await call('/metrics/'+day,'PATCH',{version:metric.version,wellbeing:'Synthetic note'},secondDevice);
 assert.equal(updatedMetric.energy,4);assert.equal(updatedMetric.wellbeing,'Synthetic note');
 assert.equal((await call('/metrics/'+day,'GET',undefined,b)).version,null);
 let review=await call('/review');
 for(const step of ['collect','mind','inbox','calendar','next','waiting','projects','someday','new']){
  review=await call('/review','PATCH',{version:review.version,step,checked:true},secondDevice);
 }
 const done=await call('/review/finish','POST',{version:review.version});
 assert.ok(done.lastDone);assert.equal((await call('/review','GET',undefined,b)).lastDone,null);
 // A different session of the same owner remains valid when one device logs out.
 const logout=await req('/auth/logout',{token:a,method:'POST',source:origin});
 assert.equal(logout.status,200);assert.ok(logout.headers['set-cookie']?.some(s=>s.includes('Max-Age=0')));
 assert.equal((await req('/api/v1/session',{token:a})).status,401);
 assert.equal((await req('/api/v1/session',{token:b})).status,200);
 assert.equal((await req('/api/v1/session',{token:secondDevice})).status,200);
 for(const [path,row] of savedRows)assert.deepEqual(await call(path,'GET',undefined,secondDevice),row);
 console.log('Local D1 all modules: two sessions of one owner, isolated second owner, GTD project/tag/context, all diaries, exact finance, review, version conflicts and trash/restore verified.');
 console.log('Local HTTPS Worker/D1: real session hashes, expiry, CSRF, owner isolation, task persistence, stale update and logout revocation verified.');
}finally{worker.kill('SIGTERM');}
