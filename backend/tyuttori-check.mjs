// Issue #102: actual local Workerd/D1 + synthetic Tyuttori transport. No network to Tyuttori.
import assert from 'node:assert/strict'
import {readFileSync,readdirSync} from 'node:fs'
import {createRequire} from 'node:module'
import {buildSync} from 'esbuild'
import {adapter} from '../integration/ph26/worker.mjs'
import {randomSecret} from '../integration/ph26/vault.mjs'
const require=createRequire(import.meta.url)
const {Miniflare,convertV4MiniflareOptions:convert=x=>x}=require('miniflare')
const {unstable_splitSqlQuery:split}=require('wrangler')
const day=86400000,t=Date.UTC(2027,0,1),owner='fixture',api='https://owner.invalid'
const hash=async s=>Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))).toString('hex')
const script=buildSync({stdin:{contents:`import {createApp} from './src/app';export default {fetch(req,env){return createApp({clock:()=>Number(req.headers.get('x-clock'))}).fetch(req,env)}}`,resolveDir:process.cwd()},bundle:true,format:'esm',platform:'browser',write:false}).outputFiles[0].text
let now=t,fail=false,calls=0
const token='synthetic-only-not-credential'
const lesson={id:'stable',sourceLessonId:'row',studentId:'student',studentName:'Synthetic Student',startsAt:'2027-01-02T10:00:00.123Z',endsAt:'2027-01-02T11:00:00.456Z',updatedAt:new Date(t).toISOString(),timezone:'Europe/Moscow',lessonType:'regular',status:'scheduled',location:null,seriesId:null,groupSessionId:null,doubleLessonId:null}
const app=new Miniflare(convert({host:'127.0.0.1',modules:true,compatibilityDate:'2026-11-30',script,
 d1Databases:['DB'],bindings:{PH26_OWNER:owner,APP_ORIGIN:api,PH26_ENABLED:'true',TYUTTORI_OWNER:owner,TYUTTORI_WORKSPACE_ID:'w',TYUTTORI_TEACHER_ID:'teacher',TYUTTORI_TOKEN:token},
 outboundService:async req=>{calls++;const u=new URL(req.url);assert.equal(u.origin,'https://tyuttori.ru');assert.equal(req.headers.get('authorization'),'Bearer '+token);assert.equal(u.pathname,'/api/app-data');
 if(fail)return Response.json({error:'schedule_not_ready'},{status:503});
 return Response.json({schemaVersion:1,workspaceId:'w',teacherId:'teacher',snapshotId:String(now),snapshotAt:new Date(now).toISOString(),range:{from:u.searchParams.get('from'),to:u.searchParams.get('to')},complete:true,lessons:[lesson]});
 }}))
const request=(path,headers={},body)=>app.dispatchFetch(api+path,{headers:{...headers,'x-clock':String(now)},method:body===undefined?'GET':'POST',...(body===undefined?{}:{body:JSON.stringify(body)}),redirect:'manual'})
try{
 const db=await app.getD1Database('DB'),run=(sql,...args)=>db.prepare(sql).bind(...args).run()
 for(const f of readdirSync('migrations').filter(x=>x.endsWith('.sql')).sort())await db.batch(split(readFileSync('migrations/'+f,'utf8')).map(s=>db.prepare(s)))
 for(const f of ['0012_personal.sql','0013_year.sql','0014_availability.sql','0015_calendar_changes.sql'])await db.batch(split(readFileSync('migrations-ph26/'+f,'utf8')).map(s=>db.prepare(s)))
 await run('INSERT INTO users VALUES(?,?,?,?)',owner,'UTC',t,t)
 await run('INSERT INTO users VALUES(?,?,?,?)','other','UTC',t,t)
 const session=randomSecret(),other=randomSecret(),cookie='__Host-ph_session='+session
 for(const [uid,tok] of [[owner,session],['other',other]])await run('INSERT INTO web_sessions VALUES(?,?,?,?,NULL)',await hash(tok),uid,t,t+30*day)
 const id=crypto.randomUUID(),secret=randomSecret(),authorization='Bearer phai_owner.'+id+'.'+secret
 await run("INSERT INTO ai_grants VALUES(?,?,'personal',?,'PH26',?,?,?,NULL,0,?,?)",id,owner,await hash(secret),JSON.stringify(['calendar.read','calendar.create']),t,t+365*day,t,crypto.randomUUID())
 const grantBefore=await db.prepare('SELECT * FROM ai_grants').all()
 // schema from existing migration
 await run('INSERT INTO ph26_availability_permissions(grant_id,enabled,updated_at) VALUES(?,1,?)',id,t)
 const base='/api/v1/calendar',range={from:'2027-01-01T00:00:00.000Z',to:'2027-01-04T00:00:00.000Z',manual:true}
 const browser={cookie,origin:api,'content-type':'application/json'}
 assert.equal((await request(base+'/tyuttori/sync',{'content-type':'application/json',origin:api},range)).status,401)
 assert.equal((await request(base+'/tyuttori/sync',{...browser,cookie:'__Host-ph_session='+other},range)).status,403)
 assert.equal((await request(base+'/tyuttori/sync',{...browser,origin:'https://evil.invalid'},range)).status,403)
 assert.equal(calls,0)
 const sync=await request(base+'/tyuttori/sync',browser,range);assert.equal(sync.status,200);assert.equal((await sync.json()).fresh,true)
 assert.equal(calls,1)
 const list=await (await request(base,browser)).json();assert.equal(list.items.length,1);const event=list.items[0];assert.equal(event.source.id,'stable')
 assert.equal((await request(base+'/'+event.id+'/change',browser,{kind:'trash',scope:'series',ordinal:0,version:event.version})).status,403)
 assert.equal((await (await request(base,{cookie:'__Host-ph_session='+other})).json()).items.length,0)
 const ph='/api/v1/ph26/calendar',read=await request(ph+'/events?from=2027-01-01&to=2027-01-04&timezone=UTC',{authorization})
 assert.equal(read.status,200);const result=await read.json();assert.equal(result.items[0].seriesId,event.id);assert.match(result.items[0].notes,/Только чтение/)
 const bridge=adapter(async(url,options)=>{const r=await app.dispatchFetch(api+new URL(url).pathname+new URL(url).search,{...options,headers:{...options.headers,'x-clock':String(now)}});return new Response(r.body,{status:r.status,headers:r.headers})})
 // The unchanged adapter rejects unknown output keys and invalid date shapes.
 const mcp=await bridge.fetch(new Request('https://bridge.invalid/mcp',{method:'POST',headers:{'oai-authenticated-user-id':'synthetic','content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'ph26_read',arguments:{from:'2027-01-01',to:'2027-01-04',timezone:'UTC'}}})}),{GRANT:authorization.slice(7)})
 const rpc=await mcp.json();assert.equal(rpc.result.isError,false)
 assert.match(rpc.result.content[0].text,/Tyuttori/)
 const busy={from:'2027-01-02T10:00:00Z',to:'2027-01-02T11:00:00Z',timezone:'UTC',mode:'busy'}
 assert.deepEqual(await (await request(ph+'/availability',{authorization,'content-type':'application/json'},busy)).json(),{busy:true})
 assert.equal((await request(ph+'/events/'+event.id+'/change',{authorization,'content-type':'application/json','Idempotency-Key':crypto.randomUUID()},{kind:'trash',scope:'series',ordinal:0,version:event.version})).status,403)
 // #108: exercise the existing grant, then keep the original Tyuttori regression.
 const task=await (await request('/api/v1/tasks',browser,{title:'Synthetic task'})).json()
 const headers={authorization,'content-type':'application/json'}
 const block={taskId:task.id,taskVersion:task.version,blockVersion:null,operationId:crypto.randomUUID(),interval:{startMs:Date.parse('2027-01-02T10:30Z'),endMs:Date.parse('2027-01-02T11:30Z'),timezone:'Europe/Moscow'}}
 assert.equal((await request(ph+'/task-interval',headers,block)).status,409)
 const free={...block,operationId:crypto.randomUUID(),interval:{...block.interval,startMs:Date.parse('2027-01-02T12:00Z'),endMs:Date.parse('2027-01-02T13:00Z')}}
 assert.equal((await request(ph+'/task-interval',{'content-type':'application/json'},free)).status,401)
 const proposal=await request(ph+'/task-interval',headers,free);assert.equal(proposal.status,202)
 const preview=await proposal.json()
 assert.equal((await (await request(base,browser)).json()).items.length,1)
 const confirmation=await request(ph+'/task-interval',headers,{...free,confirmationToken:preview.confirmationToken});assert.equal(confirmation.status,200,await confirmation.clone().text())
 const saved=await confirmation.json()
 assert.equal((await (await request(base,browser)).json()).items.length,2)
 const calendarRead=await (await request(ph+'/events?from=2027-01-01&to=2027-01-04&timezone=UTC',{authorization})).json()
 assert.ok(calendarRead.items.some(e=>e.seriesId===saved.block.id&&e.notes.includes('taskId='+task.id)))
 assert.equal((await request(ph+'/events/'+saved.block.id+'/change',{...headers,'Idempotency-Key':crypto.randomUUID()},{kind:'trash',scope:'series',ordinal:0,version:saved.block.version})).status,403)
 assert.deepEqual(await (await request(ph+'/availability',headers,{from:'2027-01-02T12:00:00Z',to:'2027-01-02T13:00:00Z',timezone:'UTC',mode:'busy'})).json(),{busy:true})
 const release={...free,blockVersion:saved.block.version,operationId:crypto.randomUUID(),interval:null}
 const releasePreview=await (await request(ph+'/task-interval',headers,release)).json()
 assert.equal((await request(ph+'/task-interval',headers,{...release,confirmationToken:releasePreview.confirmationToken})).status,200)
 now+=31*60000;fail=true
 assert.equal((await request(ph+'/task-interval',headers,{...free,operationId:crypto.randomUUID()})).status,503)
 const failed=await request(base+'/tyuttori/sync',browser,range);assert.equal((await failed.json()).status,'schedule_not_ready')
 assert.equal((await (await request(base,browser)).json()).items.length,1)
 assert.equal((await request(ph+'/availability',{authorization,'content-type':'application/json'},busy)).status,503)
 assert.deepEqual((await db.prepare('SELECT * FROM ai_grants').all()).results,grantBefore.results)
 const manualId=crypto.randomUUID(),draft={title:'Synthetic manual',notes:'',allDay:false,start:'2027-01-03T08:00',end:'2027-01-03T09:00',timezone:'UTC',recurrence:{frequency:'none',count:null,until:null}};
 const manual=await request(base,browser,{id:manualId,data:draft});assert.equal(manual.status,201);
 const series=await manual.json();
 assert.equal((await request(base+'/'+manualId+'/change',browser,{version:series.version,ordinal:0,scope:'series',kind:'trash'})).status,200);
 console.log('PASS #108 interval proposal, commit, linked read, availability, release, legacy calendar CRUD and stale Tyuttori');
 console.log('PASS #102 owner/CSRF, actual D1 sync, PH26 read/busy, mutations forbidden, failure preserves cache, stale availability fails closed')
}finally{await app.dispose()}
