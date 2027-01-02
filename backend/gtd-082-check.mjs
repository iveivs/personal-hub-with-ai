// One real isolated Workerd/D1 database, exact old source and candidate.
import assert from 'node:assert/strict'
import {readFileSync,readdirSync} from 'node:fs'
import {resolve} from 'node:path'
import {createRequire} from 'node:module'
import {buildSync} from 'esbuild'
import {adapter} from '../integration/ph26/worker.mjs'
const require=createRequire(import.meta.url),{Miniflare,convertV4MiniflareOptions:convert=x=>x}=require('miniflare'),{unstable_splitSqlQuery:split}=require('wrangler')
const old=resolve(process.argv[2]??'../.cutover-081/backend')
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
const noteCall=(action,operationId=crypto.randomUUID(),confirmationToken)=>rpc('ph26_notes_change',{operationId,action,...(confirmationToken?{confirmationToken}:{})})
try{
 const db=await app.getD1Database('DB'),run=(sql,...args)=>db.prepare(sql).bind(...args).run()
 const apply=async p=>db.batch(split(readFileSync(p,'utf8')).map(s=>db.prepare(s)))
 const file='0027_gtd_notes.sql'
 for(const f of readdirSync('migrations').filter(x=>x.endsWith('.sql')&&x<file).sort())await apply('migrations/'+f)
 for(const f of readdirSync('migrations-ph26').filter(x=>x.endsWith('.sql')).sort())await apply('migrations-ph26/'+f)
 for(const u of [owner,'other'])await run('INSERT INTO users VALUES(?,?,?,?)',u,'UTC',t,t)
 for(const [u,tok] of [[owner,session],['other',other]])await run('INSERT INTO web_sessions VALUES(?,?,?,?,NULL)',await hash(tok),u,t,t+100*day)
 await run("INSERT INTO ai_grants VALUES(?,?,'personal',?,'PH26',?,?,?,NULL,0,?,?)",grant,owner,await hash(secret),JSON.stringify(['calendar.read','calendar.create']),t,t+365*day,t,crypto.randomUUID())
 const oldTask=await status(req('/tasks',{title:'Legacy task'},web,'POST',true),201)
 await apply('migrations/'+file)
 const legacy=await status(req('/tasks/'+oldTask.id,{version:oldTask.version,title:'Legacy after migration'},web,'PATCH',true),200)
 assert.equal(legacy.title,'Legacy after migration')
 const grantBefore=(await db.prepare('SELECT * FROM ai_grants').all()).results
 const fields={title:'Синтетическая идея',text:'Исходный ТЕКСТ',tags:['Учёба'],taskId:null,projectId:null}
 const operationId=crypto.randomUUID(),create={action:{kind:'create',fields},operationId}
 const created=await status(req('/gtd/notes/change',create),200)
 assert.deepEqual(await status(req('/gtd/notes/change',create),200),created)
 const search=await rpc('ph26_notes_read',{text:'ТЕКСТ',tag:'УЧЁБА'})
 assert.equal(search.error,false,JSON.stringify(search));assert.equal(search.items.length,1);assert.equal(search.items[0].text,fields.text)
 const notExact=await status(req('/gtd/notes/read',{tag:'Уч'}),200);assert.equal(notExact.items.length,0)
 const wrong={...web,cookie:'__Host-ph_session='+other}
 assert.equal((await status(req('/gtd/notes/read',{},wrong),200)).items.length,0)
 await status(req('/gtd/notes/change',{operationId:crypto.randomUUID(),action:{kind:'edit',id:created.id,version:created.version,fields}},wrong),404)
 await status(req('/gtd/notes/change',{operationId:crypto.randomUUID(),action:{kind:'edit',id:created.id,version:created.version,fields}},{...web,origin:'https://evil.invalid'}),403)
 const linkedAction={kind:'createTask',id:created.id,version:created.version,title:'Synthetic action'},linkedKey=crypto.randomUUID()
 const link=await noteCall(linkedAction,linkedKey);assert.equal(link.error,false,JSON.stringify(link));assert.ok(link.relatedId)
 assert.deepEqual(await noteCall(linkedAction,linkedKey),link)
 const task=await status(req('/tasks/'+link.relatedId),200);assert.equal(task.notes,'');assert.equal(task.status,'inbox')
 const project=await noteCall({kind:'createProject',id:created.id,version:link.version,title:'Synthetic project'})
 assert.equal(project.error,false,JSON.stringify(project));assert.ok(project.relatedId)
 const all=await rpc('ph26_notes_read',{});assert.equal(all.error,false,JSON.stringify(all));assert.equal(all.items[0].taskId,link.relatedId);assert.equal(all.items[0].projectId,project.relatedId);assert.equal(all.items[0].text,fields.text)
 // Next clock minute for rate admission; deletion remains soft and requires exact approval.
 now+=61000
 const trash={kind:'trash',id:created.id,version:project.version},trashOp=crypto.randomUUID()
 const preview=await noteCall(trash,trashOp);assert.equal(preview.error,false,JSON.stringify(preview));assert.equal(preview.status,202)
 assert.equal((await status(req('/gtd/notes/read',{}),200)).items.length,1)
 const invalid=await noteCall(trash,trashOp,crypto.randomUUID());assert.equal(invalid.error,true)
 const removed=await noteCall(trash,trashOp,preview.confirmationToken);assert.equal(removed.error,false,JSON.stringify(removed));assert.equal(removed.status,200)
 assert.equal((await status(req('/gtd/notes/read',{view:'trash'}),200)).items.length,1)
 assert.equal((await status(req('/tasks/'+link.relatedId),200)).deletedAt,null)
 const restored=await noteCall({kind:'restore',id:created.id,version:removed.version});assert.equal(restored.error,false,JSON.stringify(restored))
 // A real booked event and a linked task; no suggestion writes.
 const known=await status(req('/tasks/'+task.id,{version:task.version,status:'next',timeEstimate:'30',due:'2027-01-02',projectId:project.relatedId,gtd:{importance:'high'}},web,'PATCH'),200)
 const otherTask=await status(req('/tasks',{title:'Unknown estimate',status:'next'}),201)
 const deferred=await status(req('/tasks',{title:'Deferred',status:'next'}),201)
 await status(req('/tasks/'+deferred.id,{version:deferred.version,timeEstimate:'15',due:'2027-01-02',gtd:{deferUntil:'2027-01-04'}},web,'PATCH'),200)
 const done=await status(req('/tasks',{title:'Actual completion',status:'next'}),201)
 await status(req('/tasks/'+done.id,{version:done.version,status:'done'},web,'PATCH'),200)
 const eventId=crypto.randomUUID(),event={title:'Synthetic busy event',notes:'',allDay:false,start:'2027-01-02T16:00',end:'2027-01-02T17:00',timezone:'Europe/Moscow',recurrence:{frequency:'none',count:null,until:null}}
 await status(req('/calendar',{id:eventId,data:event}),201)
 const q={mode:'morning',anchor:'2027-01-02',from:'2027-01-01',to:'2027-01-03',windowStart:'16:00',windowEnd:'20:00'}
 const overview=await rpc('ph26_gtd_brief',q);assert.equal(overview.error,false,JSON.stringify(overview));assert.equal(overview.counts.completed,1);assert.equal(overview.trend[2].count,null);assert.equal(overview.scheduleComplete,true)
 assert.equal(overview.proposals.find(p=>p.id===known.id).slot.start,Date.parse('2027-01-02T14:00Z'))
 assert.equal(overview.proposals.find(p=>p.id===otherTask.id).slot,null);assert.ok(!overview.proposals.some(p=>p.id===deferred.id))
 assert.equal(overview.warnings[0].id,deferred.id);assert.equal(overview.projects[0].total,1)
 assert.equal((await db.prepare('SELECT count(*) n FROM task_intervals').first()).n,0)
 // A stale Tyuttori state must never be treated as free; no sync is triggered.
 await run('INSERT INTO tyuttori_sync(user_id,workspace_id,teacher_id) VALUES(?,?,?)',owner,'synthetic-w','synthetic-t')
 const stale=await rpc('ph26_gtd_brief',q);assert.equal(stale.error,false,JSON.stringify(stale));assert.equal(stale.scheduleComplete,false);assert.ok(stale.proposals.every(p=>p.slot===null));assert.equal(stale.schedule[0].busy.length,1);assert.equal(stale.schedule[0].free.length,0)
 const evening=await status(req('/gtd/brief',{...q,mode:'evening'}),200);assert.equal(evening.range.from,'2027-01-03');assert.equal(evening.eveningDone.length,1)
 const week=await status(req('/gtd/brief',{...q,mode:'weekly'}),200);assert.deepEqual(week.range,{from:'2027-01-04',to:'2027-01-10'})
 assert.deepEqual((await db.prepare('SELECT * FROM ai_grants').all()).results,grantBefore)
 await run('UPDATE ai_grants SET revoked_at=? WHERE id=?',now,grant)
 assert.equal((await rpc('ph26_notes_read',{})).error,true)
 console.log('GTD 0.8.2 PASS: additive cutover, independent notes/search/links, exact replay, owner/Origin, confirmed trash/restore, factual briefing, no reservation, stale Tyuttori, unchanged grant')
}finally{await app.dispose()}
