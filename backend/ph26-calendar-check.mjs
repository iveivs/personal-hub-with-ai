// #54: isolated D1, existing personal grant and full calendar CRUD.
import assert from 'node:assert/strict'
import {readFileSync,readdirSync} from 'node:fs'
import {createRequire} from 'node:module'
import {buildSync} from 'esbuild'
import {randomSecret} from '../integration/ph26/vault.mjs'
const require=createRequire(import.meta.url)
const {Miniflare,convertV4MiniflareOptions:convert=x=>x}=require('miniflare')
const {unstable_splitSqlQuery:split}=require('wrangler')
const day=86400000,t=Date.UTC(2027,0,1),owner='fixture',api='https://owner.invalid'
const hash=async s=>Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))).toString('hex')
const script=buildSync({stdin:{contents:`import {createApp} from './src/app'
 export default {fetch(req,env){const now=Number(req.headers.get('x-clock'));return createApp({clock:()=>now}).fetch(req,env)}}`,resolveDir:process.cwd()},bundle:true,format:'esm',platform:'browser',write:false}).outputFiles[0].text
const app=new Miniflare(convert({host:'127.0.0.1',modules:true,compatibilityDate:'2026-11-30',script,
 d1Databases:['DB'],bindings:{PH26_OWNER:owner,APP_ORIGIN:api,PH26_ENABLED:'true'},outboundService:()=>new Response(null,{status:403})}))
let now=t
const call=(path,headers={},body)=>app.dispatchFetch(api+'/api/v1/ph26'+path,{
 headers:{...headers,'x-clock':String(now)},method:body===undefined?'GET':'POST',body,redirect:'manual'})
try{
 const db=await app.getD1Database('DB')
 const run=(s,...a)=>db.prepare(s).bind(...a).run()
 const rows=async s=>(await db.prepare(s).all()).results
 const migrate=async path=>db.batch(split(readFileSync(path,'utf8')).map(s=>db.prepare(s)))
 for(const f of readdirSync('migrations').filter(x=>x.endsWith('.sql')).sort())await migrate('migrations/'+f)
 for(const f of ['0012_personal.sql','0013_year.sql'])await migrate('migrations-ph26/'+f)
 await run('INSERT INTO users VALUES(?,?,?,?)',owner,'UTC',t,t)
 await run('INSERT INTO users VALUES(?,?,?,?)','other','UTC',t,t)
 const session=randomSecret(),cookie='__Host-ph_session='+session,otherSession=randomSecret()
 await run('INSERT INTO web_sessions VALUES(?,?,?,?,NULL)',await hash(session),owner,t,t+30*day)
 await run('INSERT INTO web_sessions VALUES(?,?,?,?,NULL)',await hash(otherSession),'other',t,t+30*day)
 const id=crypto.randomUUID(),secret=randomSecret(),authorization='Bearer phai_owner.'+id+'.'+secret
 const expires=t+365*day
 await run("INSERT INTO ai_grants VALUES(?,?,'personal',?,'PH26',?,?,?,NULL,0,?,?)",
  id,owner,await hash(secret),JSON.stringify(['calendar.read','calendar.create']),t,expires,t,crypto.randomUUID())
 const grantBefore=await rows('SELECT * FROM ai_grants')
 await migrate('migrations-ph26/0014_availability.sql')
 await migrate('migrations-ph26/0015_calendar_changes.sql')
 assert.deepEqual(await rows('SELECT * FROM ai_grants'),grantBefore)
 assert.deepEqual(await rows('PRAGMA foreign_key_check'),[])
 async function seed(start,end,opts={}){
  const event=crypto.randomUUID(),draft={title:'PRIVATE TITLE '+event,notes:'PRIVATE NOTE',allDay:false,start,end,timezone:'UTC',
   recurrence:{frequency:'none',until:null,count:null},...opts.draft}
  await run('INSERT INTO calendar_series(user_id,id,payload,created_at,updated_at,deleted_at) VALUES(?,?,?,?,?,?)',
   opts.owner??owner,event,JSON.stringify({draft,exceptions:opts.exceptions??[],deletedTails:opts.tails??[]}),t,t,opts.deleted?t:null)
  return event
 }
 const one=await seed('2027-01-02T10:00','2027-01-02T11:00')
 const other=await seed('2027-01-02T13:00','2027-01-02T14:00',{owner:'other'})
 await seed('2027-01-02T08:00','2027-01-02T09:00',{deleted:true})
 const headers={authorization,'content-type':'application/json'}
 const post=(path,body,key=crypto.randomUUID(),extra={})=>call(path,{...headers,'Idempotency-Key':key,...extra},JSON.stringify(body))
 const draft={title:'Synthetic recurring',notes:'private synthetic note',allDay:false,start:'2027-01-01T14:00',end:'2027-01-01T15:00',timezone:'UTC',recurrence:{frequency:'daily',count:22,until:null}}
 const createKey=crypto.randomUUID()
 const response=await post('/calendar/events',draft,createKey)
 assert.equal(response.status,201)
 const {id:series}=await response.json()
 assert.deepEqual(await (await post('/calendar/events',draft,createKey)).json(),{id:series})
 assert.equal((await post('/calendar/events',{...draft,title:'Different'},createKey)).status,409)
 const q='/calendar/events?from=2027-01-01&to=2027-01-25&timezone=Europe%2FMoscow'
 const all=[]
 let cursor=null
 for(let pages=0;pages<8;pages++){
  const res=await call(q+(cursor?'&cursor='+encodeURIComponent(cursor):''),{authorization})
  assert.equal(res.status,200)
  const data=await res.json()
  assert.equal(data.visibility,'all')
  all.push(...data.items)
  if(!data.partial){cursor=null;break}
  assert.ok(data.nextCursor&&data.nextCursor!==cursor)
  cursor=data.nextCursor
 }
 assert.equal(cursor,null)
 assert.equal(all.length,23)
 assert.ok(all.some(x=>x.seriesId===one))
 assert.ok(!all.some(x=>x.seriesId===other))
 assert.equal(all.filter(x=>x.seriesId===series).length,22)
 assert.ok(all.filter(x=>x.seriesId===series).every(x=>x.notes===draft.notes&&x.displayStart.includes('17:00')))
 assert.equal((await call(q)).status,401)
 assert.equal((await call(q,{authorization,cookie})).status,401)
 assert.equal((await rows('SELECT * FROM ai_visibility')).length,0)
 const manage=await (await call('/manage',{cookie})).text()
 assert.ok(manage.includes('полный доступ')&&!manage.includes('Показать ChatGPT и Dot'))
 now+=60001
 const initial=all.find(x=>x.seriesId===series&&x.ordinal===1)
 const path='/calendar/events/'+series+'/change',change=(body,key,extra)=>post(path,body,key,extra)
 const edit={kind:'edit',scope:'one',ordinal:1,version:initial.version,draft:{...draft,start:'2027-01-02T16:00',end:'2027-01-02T17:00'}}
 const editKey=crypto.randomUUID()
 const edited=await change(edit,editKey)
 assert.equal(edited.status,200)
 const first=await edited.json()
 assert.deepEqual(await (await change(edit,editKey)).json(),first)
 assert.equal((await change({...edit,draft:{...edit.draft,title:'different'}},editKey)).status,409)
 assert.equal((await change(edit)).status,409)
 const splitResult=await change({kind:'edit',scope:'future',ordinal:3,version:first.version,draft:{...draft,start:'2027-01-04T18:00',end:'2027-01-04T19:00',recurrence:{frequency:'weekly',count:3,until:null}}})
 assert.equal(splitResult.status,200)
 const second=await splitResult.json()
 assert.ok(second.nextId&&second.nextVersion)
 const trash={kind:'trash',scope:'series',ordinal:0,version:second.nextVersion,confirm:true}
 const newPath='/calendar/events/'+second.nextId+'/change'
 assert.equal((await post(newPath,{...trash,confirm:false})).status,400)
 const delKey=crypto.randomUUID()
 const deleted=await post(newPath,trash,delKey)
 assert.equal(deleted.status,200)
 const removed=await deleted.json()
 assert.deepEqual(await (await post(newPath,trash,delKey)).json(),removed)
 const restored=await post(newPath,{kind:'restore',scope:'series',ordinal:0,version:removed.version})
 assert.equal(restored.status,200)
 assert.equal((await post('/calendar/events/'+other+'/change',edit)).status,404)
 assert.equal((await change({...edit,version:second.version},undefined,{authorization:'invalid'})).status,401)
 assert.deepEqual(await rows('SELECT * FROM ai_grants'),grantBefore)
 assert.equal((await rows('SELECT * FROM ph26_calendar_changes')).length,4)
 assert.ok(!JSON.stringify(await rows('SELECT * FROM ph26_calendar_changes')).includes(draft.notes))
 assert.deepEqual(await rows('PRAGMA foreign_key_check'),[])
 now=expires
 assert.equal((await call(q,{authorization})).status,401)
 assert.equal((await change(edit,editKey)).status,401)
 console.log('PASS #54 full read pagination, create/replay, edit/split/trash/restore, CAS, owner isolation, expiry and unchanged grant')
}finally{await app.dispose()}
