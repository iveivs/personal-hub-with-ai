// Isolated real Workerd/D1. Old application comes from pinned production source,
// built with candidate dependencies; both use the same synthetic database.
import assert from 'node:assert/strict'
import {readFileSync,readdirSync} from 'node:fs'
import {resolve} from 'node:path'
import {createRequire} from 'node:module'
import {buildSync} from 'esbuild'
const require=createRequire(import.meta.url)
const {Miniflare,convertV4MiniflareOptions:convert=x=>x}=require('miniflare')
const {unstable_splitSqlQuery:split}=require('wrangler')
const old=resolve(process.argv[2]??'../.cutover-073/backend')
const entry=`
import {createApp as oldApp} from ${JSON.stringify(old+'/src/app.ts')};
import {scheduledSync} from ${JSON.stringify(old+'/src/features/tyuttori/sync.ts')};
import {createApp} from './src/app';
export default {async fetch(req,env){
 const clock=()=>Number(req.headers.get('x-clock'));
 if(req.headers.get('x-cron')){await scheduledSync(env,clock);return new Response('ok');}
 if(req.headers.get('x-old'))return oldApp({clock}).fetch(req,env);
 const race=req.headers.get('x-race');
 if(race){
  const original=env.DB;let batches=0;
  // Inject an actual legacy mutation after the candidate's read batch, before
  // its proposal/commit batch. No mocked SQL or D1 meta result.
  const DB={prepare:original.prepare.bind(original),batch:async statements=>{
   if(++batches===2){
    const row=await original.prepare('SELECT updated_at FROM calendar_series WHERE user_id=? AND id=?').bind('fixture',race).first();
    const response=await oldApp({clock}).fetch(new Request('https://owner.invalid/api/v1/calendar/'+race+'/change',{method:'POST',
     headers:{cookie:req.headers.get('cookie'),origin:'https://owner.invalid','content-type':'application/json'},
     body:JSON.stringify({kind:'edit',scope:'series',ordinal:0,version:row.updated_at,draft:{title:'Race edit',notes:'',allDay:false,start:'2027-01-03T08:00',end:'2027-01-03T09:00',timezone:'UTC',recurrence:{frequency:'none',count:null,until:null}}})}),env);
    if(response.status!==200)throw Error('legacy race edit failed '+response.status);
   }
   return original.batch(statements);
  }};
  return createApp({clock}).fetch(req,{...env,DB});
 }
 return createApp({clock}).fetch(req,env);
}};
`
const script=buildSync({stdin:{contents:entry,resolveDir:process.cwd()},nodePaths:[resolve('node_modules')],bundle:true,format:'esm',platform:'browser',write:false}).outputFiles[0].text
const owner='fixture',api='https://owner.invalid',t=Date.UTC(2027,0,1),hash=async s=>Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))).toString('hex')
let now=t,release,started
const pending=new Promise(r=>release=r),entered=new Promise(r=>started=r)
const app=new Miniflare(convert({host:'127.0.0.1',modules:true,compatibilityDate:'2026-11-30',script,d1Databases:['DB'],
 bindings:{APP_ORIGIN:api,PH26_OWNER:owner,PH26_ENABLED:'true',TYUTTORI_OWNER:owner,TYUTTORI_WORKSPACE_ID:'w',TYUTTORI_TEACHER_ID:'teacher',TYUTTORI_TOKEN:'synthetic-token'},
 outboundService:async req=>{
  const u=new URL(req.url);assert.equal(u.origin,'https://tyuttori.ru');started();await pending
  return Response.json({schemaVersion:1,workspaceId:'w',teacherId:'teacher',snapshotId:'synthetic',snapshotAt:new Date(now).toISOString(),range:{from:u.searchParams.get('from'),to:u.searchParams.get('to')},complete:true,lessons:[{id:'stable',sourceLessonId:'row',studentId:'student',studentName:'Synthetic Student',
   startsAt:'2027-01-02T10:00:00.000Z',endsAt:'2027-01-02T11:00:00.000Z',updatedAt:new Date(t).toISOString(),
   timezone:'Europe/Moscow',lessonType:'regular',status:'scheduled',location:null,seriesId:null,groupSessionId:null,doubleLessonId:null}]})
 }}))
const session='A'.repeat(43),secret='B'.repeat(43),grant=crypto.randomUUID(),authorization='Bearer phai_owner.'+grant+'.'+secret
const web={cookie:'__Host-ph_session='+session,origin:api,'content-type':'application/json'},ph={authorization,'content-type':'application/json'}
const request=(path,body,headers=web,legacy=false,extra={})=>app.dispatchFetch(api+'/api/v1'+path,{method:body===undefined?'GET':'POST',headers:{...headers,'x-clock':String(now),...(legacy?{'x-old':'1'}:{}),...extra},...(body===undefined?{}:{body:JSON.stringify(body)})})
const expectStatus=async(p,status)=>{const r=await p;assert.equal(r.status,status,await r.clone().text());return r.json()}
const draft={title:'Synthetic series',notes:'',allDay:false,start:'2027-01-03T08:00',end:'2027-01-03T09:00',timezone:'UTC',recurrence:{frequency:'daily',count:3,until:null}}
try{
 const db=await app.getD1Database('DB'),run=(sql,...args)=>db.prepare(sql).bind(...args).run()
 const apply=async(path)=>db.batch(split(readFileSync(path,'utf8')).map(s=>db.prepare(s)))
 const migration='0025_task_intervals.sql'
 for(const f of readdirSync('migrations').filter(x=>x.endsWith('.sql')&&x<migration).sort())await apply('migrations/'+f)
 for(const f of readdirSync('migrations-ph26').filter(x=>x.endsWith('.sql')).sort())await apply('migrations-ph26/'+f)
 await run('INSERT INTO users VALUES(?,?,?,?)',owner,'UTC',t,t)
 await run('INSERT INTO web_sessions VALUES(?,?,?,?,NULL)',await hash(session),owner,t,t+86400000)
 await run("INSERT INTO ai_grants VALUES(?,?,'personal',?,'PH26',?,?,?,NULL,0,?,?)",grant,owner,await hash(secret),JSON.stringify(['calendar.read','calendar.create']),t,t+86400000,t,crypto.randomUUID())
 const id=crypto.randomUUID()
 const initial=await expectStatus(request('/calendar',{id,data:draft},web,true),201)
 const grantBefore=await db.prepare('SELECT * FROM ai_grants').all()
 // Cron begins against schema 0024; its write batch completes AFTER 0025.
 const cron=request('/calendar',undefined,web,true,{'x-cron':'1'})
 await Promise.race([entered, new Promise((_,reject)=>setTimeout(()=>reject(Error('cron never entered')),5000).unref())])
 await apply('migrations/'+migration);release()
 assert.equal((await cron).status,200)
 assert.equal((await db.prepare('SELECT status FROM tyuttori_sync').first()).status,'ok')
 assert.equal((await db.prepare('SELECT count(*) n FROM tyuttori_lessons').first()).n,1)
 // Legacy create and split still return their correct success statuses.
 const extraId=crypto.randomUUID()
 await expectStatus(request('/calendar',{id:extraId,data:{...draft,recurrence:{frequency:'none',count:null,until:null}}},web,true),201)
 const changed=await expectStatus(request('/calendar/'+id+'/change',{kind:'edit',scope:'future',ordinal:1,version:initial.version,draft:{...draft,start:'2027-01-04T08:00',end:'2027-01-04T09:00',recurrence:{frequency:'daily',count:2,until:null}}},web,true),200)
 assert.ok(changed.next.id)
 await apply('migrations/0026_gtd_development.sql')
 const task=await expectStatus(request('/tasks',{title:'Synthetic task'}),201)
 const interval={startMs:Date.parse('2027-01-03T12:00Z'),endMs:Date.parse('2027-01-03T13:00Z'),timezone:'UTC'}
 const cmd={taskId:task.id,taskVersion:task.version,blockVersion:null,operationId:crypto.randomUUID(),interval}
 const path='/calendar/task-interval'
 now+=30*60000-1000
 let proposal=await expectStatus(request(path,cmd),202)
 now+=2000
 assert.equal((await request('/calendar',undefined,web,true,{'x-cron':'1'})).status,200)
 await expectStatus(request(path,{...cmd,confirmationToken:proposal.confirmationToken}),409)
 proposal=await expectStatus(request(path,cmd),202)
 // Legacy PH26 edit outside the reserved interval invalidates the revision too.
 const changePath='/ph26/calendar/events/'+extraId+'/change'
 const extra=await expectStatus(request('/calendar/'+extraId,undefined,web,true),200)
 await expectStatus(request(changePath,{kind:'edit',scope:'series',ordinal:0,version:extra.version,draft:{...extra.draft,title:'PH26 title edit'}},{...ph,'Idempotency-Key':crypto.randomUUID()},true),200)
 await expectStatus(request(path,{...cmd,confirmationToken:proposal.confirmationToken}),409)
 // Interleaving between the read and SQL admission must also fail closed.
 await expectStatus(request(path,cmd,web,false,{'x-race':extraId}),409)
 proposal=await expectStatus(request(path,cmd),202)
 await expectStatus(request(path,{...cmd,confirmationToken:proposal.confirmationToken},web,false,{'x-race':extraId}),409)
 assert.equal((await db.prepare('SELECT count(*) n FROM task_intervals').first()).n,0)
 proposal=await expectStatus(request(path,cmd),202)
 const committed=await expectStatus(request(path,{...cmd,confirmationToken:proposal.confirmationToken}),200)
 assert.ok(committed.block.id)
 // A legacy invocation completing later still has correct write semantics.
 const latest=await expectStatus(request('/calendar/'+extraId,undefined,web,true),200)
 await expectStatus(request('/calendar/'+extraId+'/change',{kind:'trash',scope:'series',ordinal:0,version:latest.version},web,true),200)
 const newList=await expectStatus(request('/calendar'),200),oldList=await expectStatus(request('/calendar',undefined,web,true),200)
 assert.ok(newList.items.some(x=>x.id===committed.block.id))
 assert.ok(!oldList.items.some(x=>x.id===committed.block.id))
 assert.deepEqual((await db.prepare('SELECT * FROM ai_grants').all()).results,grantBefore.results)
 console.log('Cutover PASS: legacy UI create/split/trash, PH26 edit, in-flight Cron, stale proposal + atomic admission races, shared schema and unchanged grant')
}finally{release();await app.dispose()}
