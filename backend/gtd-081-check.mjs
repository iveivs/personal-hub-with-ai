// One real isolated Workerd/D1 database, exact old source and candidate.
import assert from 'node:assert/strict'
import {readFileSync,readdirSync} from 'node:fs'
import {resolve} from 'node:path'
import {createRequire} from 'node:module'
import {buildSync} from 'esbuild'
import {adapter} from '../integration/ph26/worker.mjs'
const require=createRequire(import.meta.url),{Miniflare,convertV4MiniflareOptions:convert=x=>x}=require('miniflare'),{unstable_splitSqlQuery:split}=require('wrangler')
const old=resolve(process.argv[2]??'../.cutover-080/backend')
const script=buildSync({stdin:{contents:`import {createApp as legacy} from ${JSON.stringify(old+'/src/app.ts')};import {createApp} from './src/app';export default {fetch(req,env){const clock=()=>Number(req.headers.get('x-clock'));return (req.headers.get('x-old')?legacy:createApp)({clock}).fetch(req,env)}}`,resolveDir:process.cwd()},nodePaths:[resolve('node_modules')],bundle:true,format:'esm',platform:'browser',write:false}).outputFiles[0].text
const owner='fixture',api='https://owner.invalid',t=Date.UTC(2027,0,2,12),day=86400000
let now=t
const hash=async s=>Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))).toString('hex')
const app=new Miniflare(convert({host:'127.0.0.1',modules:true,compatibilityDate:'2026-11-30',script,d1Databases:['DB','FINANCE_DB'],bindings:{PH26_OWNER:owner,APP_ORIGIN:api,PH26_ENABLED:'true'}}))
const session='A'.repeat(43),other='C'.repeat(43),secret='B'.repeat(43),grant=crypto.randomUUID(),authorization='Bearer phai_owner.'+grant+'.'+secret
const web={cookie:'__Host-ph_session='+session,origin:api,'content-type':'application/json'},ph={authorization,'content-type':'application/json'}
const req=(path,body,headers=web,method=body===undefined?'GET':'POST',legacy=false)=>app.dispatchFetch(api+'/api/v1'+path,{method,headers:{...headers,'x-clock':String(now),...(legacy?{'x-old':'1'}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})})
const status=async(p,n)=>{const r=await p;assert.equal(r.status,n,await r.clone().text());return r.headers.get('content-type')?.includes('json')?r.json():null}
const bridge=adapter(async(url,options)=>{const r=await app.dispatchFetch(api+new URL(url).pathname,{...options,headers:{...options.headers,'x-clock':String(now)}});return new Response(r.body,{status:r.status,headers:r.headers})})
const rpc=async(name,args)=>{const r=await bridge.fetch(new Request('https://bridge.invalid/mcp',{method:'POST',headers:{'oai-authenticated-user-id':'synthetic','content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:args}})}),{GRANT:authorization.slice(7)});const result=(await r.json()).result;return {error:result.isError,...JSON.parse(result.content[0].text)}}
const call=(action,operationId=crypto.randomUUID(),confirmationToken)=>rpc('ph26_gtd_change_v2',{action,operationId,...(confirmationToken?{confirmationToken}:{})})
try{
 const db=await app.getD1Database('DB'),run=(sql,...args)=>db.prepare(sql).bind(...args).run()
 const apply=async p=>db.batch(split(readFileSync(p,'utf8')).map(s=>db.prepare(s)))
 const file='0026_gtd_development.sql'
 for(const f of readdirSync('migrations').filter(x=>x.endsWith('.sql')&&x!==file).sort())await apply('migrations/'+f)
 for(const f of readdirSync('migrations-ph26').filter(x=>x.endsWith('.sql')).sort())await apply('migrations-ph26/'+f)
 for(const u of [owner,'other'])await run('INSERT INTO users VALUES(?,?,?,?)',u,'UTC',t,t)
 for(const [u,tok] of [[owner,session],['other',other]])await run('INSERT INTO web_sessions VALUES(?,?,?,?,NULL)',await hash(tok),u,t,t+100*day)
 await run("INSERT INTO ai_grants VALUES(?,?,'personal',?,'PH26',?,?,?,NULL,0,?,?)",grant,owner,await hash(secret),JSON.stringify(['calendar.read','calendar.create']),t,t+365*day,t,crypto.randomUUID())
 const oldTask=await status(req('/tasks',{title:'Legacy task'},web,'POST',true),201)
 await apply('migrations/'+file)
 const legacy=await status(req('/tasks/'+oldTask.id,{version:oldTask.version,title:'Legacy after migration'},web,'PATCH',true),200)
 assert.equal(legacy.title,'Legacy after migration')
 assert.ok(!('gtd' in legacy))
 const legacyPh=await status(req('/ph26/gtd/read',{entity:'tasks'},ph,'POST',true),200);assert.ok(!('gtd' in legacyPh.items[0]))
 const grantBefore=(await db.prepare('SELECT * FROM ai_grants').all()).results
 const captureId=crypto.randomUUID()
 const capture={title:'Synthetic supplies',status:'next',operationId:captureId}
 let task=await status(req('/tasks',capture),201)
 assert.equal((await status(req('/tasks',capture),200)).id,task.id)
 assert.equal(task.due,null);assert.equal(task.focus,null)
 await status(req('/tasks/'+task.id,{version:task.version,gtd:{importance:'high'}},{...web,cookie:'__Host-ph_session='+other},'PATCH'),404)
 await status(req('/tasks/'+task.id,{version:task.version,gtd:{importance:'high'}},{...web,origin:'https://evil.invalid'},'PATCH'),403)
 const item={id:crypto.randomUUID(),title:'One step',done:true}
 task=await status(req('/tasks/'+task.id,{version:task.version,due:'2027-01-08',focus:'2027-01-05',urgent:false,gtd:{importance:'high',deferUntil:'2027-01-10',checklist:[item],repeat:{unit:'week',every:1,start:'2027-01-02'}}},web,'PATCH'),200)
 assert.equal(task.status,'next');assert.equal(task.due,'2027-01-08');assert.equal(task.focus,'2027-01-05');assert.equal(task.gtd.importance,'high')
 const v1=await status(req('/ph26/gtd/read',{entity:'tasks',status:'next'},ph),200);assert.ok(!('gtd' in v1.items[0]))
 const v2=await rpc('ph26_gtd_read_v2',{entity:'tasks',importance:'high',deferred:true});assert.equal(v2.error,false);assert.equal(v2.items[0].gtd.checklist[0].done,true)
 const linked=crypto.randomUUID()
 await run('INSERT INTO task_intervals(user_id,task_id,id,start_ms,end_ms,timezone,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)',owner,task.id,linked,t,t+3600000,'UTC',now,now)
 now+=22*day
 const pending=await rpc('ph26_gtd_read_v2',{entity:'tasks',importance:'high'});assert.equal(pending.error,false);assert.equal(pending.items[0].gtd.pendingSkipped,3)
 // Read doesn't write history; complete via legacy wire on new Worker
 assert.equal((await db.prepare('SELECT count(*) n FROM gtd_repeat_history').first()).n,0)
 const complete={action:{kind:'taskComplete',id:task.id,version:task.version}},key=crypto.randomUUID()
 const receipt=await status(req('/ph26/gtd/change',complete,{...ph,'Idempotency-Key':key}),200)
 assert.deepEqual(await status(req('/ph26/gtd/change',complete,{...ph,'Idempotency-Key':key}),200),receipt)
 const list=await status(req('/tasks'),200),oldDone=list.items.find(x=>x.id===task.id),next=list.items.find(x=>x.gtd?.repeat)
 assert.equal(oldDone.status,'done');assert.ok(next);assert.equal(next.status,'next');assert.equal(next.gtd.repeat.index,4);assert.equal(next.gtd.checklist[0].done,false);assert.equal(next.due,null);assert.equal(next.focus,null)
 assert.equal((await db.prepare('SELECT count(*) n FROM task_intervals').first()).n,1)
 assert.equal((await db.prepare('SELECT task_id FROM task_intervals WHERE id=?').bind(linked).first()).task_id,task.id)
 const history=await rpc('ph26_gtd_history_v2',{id:next.id});assert.equal(history.error,false,JSON.stringify(history));assert.equal(history.items.length,2)
 assert.equal(history.items.find(h=>h.outcome==='skipped').count,3);assert.equal(history.items.find(h=>h.outcome==='done').count,1)
 const change={kind:'taskEdit',id:next.id,version:next.version,fields:{gtd:{repeat:{unit:'month',every:1,start:'2027-01-25'}}}},op=crypto.randomUUID()
 const preview=await call(change,op);assert.equal(preview.error,false);assert.equal(preview.status,202);assert.equal(preview.preview.repeatBefore.unit,'week')
 assert.equal((await status(req('/tasks/'+next.id),200)).gtd.repeat.unit,'week')
 const confirmed=await call(change,op,preview.confirmationToken);assert.equal(confirmed.error,false);assert.equal(confirmed.status,200)
 assert.equal((await rpc('ph26_gtd_history_v2',{id:next.id})).items.length,2)
 const waiting=await call({kind:'taskCreate',fields:{title:'Await synthetic result',status:'waiting',waitingFor:'Synthetic executor',gtd:{waitingResult:'Reply',waitingReview:'2027-01-27'}}})
 assert.equal(waiting.error,false);const w=await status(req('/tasks/'+waiting.id),200);assert.equal(w.due,null);assert.equal(w.gtd.waitingReview,'2027-01-27')
 assert.deepEqual((await db.prepare('SELECT * FROM ai_grants').all()).results,grantBefore)
 console.log('GTD 0.8.1 PASS: exact legacy source across additive schema; owner isolation, capture replay, v1/v2 wire, deferred deadline, checklist, history, atomic repeat completion/replay, schedule confirmation, retained interval and grant')
}finally{await app.dispose()}
