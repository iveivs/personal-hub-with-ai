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
 // A pending preview cannot change either calendar rows or successful receipts.
 async function prepare(route,body,key){
  const before=await rows('SELECT * FROM calendar_series'),receipts=await rows('SELECT * FROM ph26_calendar_changes')
  const response=await post(route,body,key)
  assert.equal(response.status,202)
  const data=await response.json()
  assert.equal(data.preview.kind,body.kind)
  assert.equal(data.preview.ordinal,body.ordinal)
  assert.equal(data.preview.scope,body.scope)
  assert.equal(data.preview.version,body.version)
  assert.equal(data.preview.seriesId,route.split('/')[3])
  assert.equal(data.expiresAt,now+300000)
  assert.deepEqual(await rows('SELECT * FROM calendar_series'),before)
  assert.deepEqual(await rows('SELECT * FROM ph26_calendar_changes'),receipts)
  return data
 }
 const editKey=crypto.randomUUID()
 const pending=await prepare(path,edit,editKey)
 assert.equal(pending.preview.before.start,'2027-01-02T14:00')
 assert.equal(pending.preview.after.start,'2027-01-02T16:00')
 const snapshot=await rows('SELECT * FROM calendar_series')
 assert.equal((await change({...edit,confirmationToken:crypto.randomUUID()},editKey)).status,409)
 assert.equal((await change({...edit,confirmationToken:pending.confirmationToken})).status,409)
 assert.equal((await change({...edit,draft:{...edit.draft,title:'different'},confirmationToken:pending.confirmationToken},editKey)).status,409)
 assert.equal((await change({...edit,draft:{...draft,start:'2027-01-02T14:00',end:'2027-01-02T15:00'}},editKey)).status,409)
 assert.deepEqual(await rows('SELECT * FROM calendar_series'),snapshot)
 const accepted={...edit,confirmationToken:pending.confirmationToken}
 const edited=await change(accepted,editKey)
 assert.equal(edited.status,200)
 const first=await edited.json()
 assert.deepEqual(await (await change(accepted,editKey)).json(),first)
 assert.equal((await change({...accepted,draft:{...edit.draft,title:'different'}},editKey)).status,409)
 assert.equal((await change(edit)).status,409)
 // A timezone-only change needs confirmation; ordinary title/notes edit does not.
 const zoneEdit={...edit,version:first.version,draft:{...edit.draft,timezone:'Europe/Moscow'}}
 const zoneKey=crypto.randomUUID()
 const zonePending=await prepare(path,zoneEdit,zoneKey)
 const ordinary={...edit,version:first.version,draft:{...edit.draft,title:'Renamed',notes:'Edited'}}
 const ordinaryResponse=await change(ordinary)
 assert.equal(ordinaryResponse.status,200)
 const renamed=await ordinaryResponse.json()
 assert.equal((await change({...zoneEdit,confirmationToken:zonePending.confirmationToken},zoneKey)).status,409)
 // All-day conversion also needs confirmation; expiry cannot authorize it.
 const allDayEdit={...ordinary,version:renamed.version,draft:{...ordinary.draft,allDay:true,start:'2027-01-02',end:'2027-01-02'}}
 const allDayKey=crypto.randomUUID()
 const allDayPending=await prepare(path,allDayEdit,allDayKey)
 now=allDayPending.expiresAt
 assert.equal((await change({...allDayEdit,confirmationToken:allDayPending.confirmationToken},allDayKey)).status,409)
 const splitEdit={kind:'edit',scope:'future',ordinal:3,version:renamed.version,draft:{...draft,start:'2027-01-04T18:00',end:'2027-01-04T19:00',recurrence:{frequency:'weekly',count:3,until:null}}}
 const splitKey=crypto.randomUUID(),splitPending=await prepare(path,splitEdit,splitKey)
 const splitResult=await change({...splitEdit,confirmationToken:splitPending.confirmationToken},splitKey)
 assert.equal(splitResult.status,200)
 const second=await splitResult.json()
 assert.ok(second.nextId&&second.nextVersion)
 const newPath='/calendar/events/'+second.nextId+'/change'
 const seriesEdit={kind:'edit',scope:'series',ordinal:1,version:second.nextVersion,draft:{...splitEdit.draft,start:'2027-01-04T19:00',end:'2027-01-04T20:00'}}
 const seriesKey=crypto.randomUUID(),seriesPending=await prepare(newPath,seriesEdit,seriesKey)
 assert.equal(seriesPending.preview.seriesAfter.start,'2027-01-04T19:00')
 const movedSeries=await post(newPath,{...seriesEdit,confirmationToken:seriesPending.confirmationToken},seriesKey)
 assert.equal(movedSeries.status,200)
 const moved=await movedSeries.json()
 const trash={kind:'trash',scope:'series',ordinal:0,version:moved.version}
 assert.equal((await post(newPath,{...trash,confirm:true})).status,400)
 for(const scope of ['one','future'])await prepare(newPath,{...trash,scope},crypto.randomUUID())
 const delKey=crypto.randomUUID(),delPending=await prepare(newPath,trash,delKey)
 const confirmedTrash={...trash,confirmationToken:delPending.confirmationToken}
 const deleted=await post(newPath,confirmedTrash,delKey)
 assert.equal(deleted.status,200)
 const removed=await deleted.json()
 assert.deepEqual(await (await post(newPath,confirmedTrash,delKey)).json(),removed)
 const restored=await post(newPath,{kind:'restore',scope:'series',ordinal:0,version:removed.version})
 assert.equal(restored.status,200)
 const restoredReceipt=await restored.json()
 assert.equal((await post('/calendar/events/'+other+'/change',edit)).status,404)
 assert.equal((await change({...edit,version:second.version},undefined,{authorization:'invalid'})).status,401)
 assert.deepEqual(await rows('SELECT * FROM ai_grants'),grantBefore)
 assert.equal((await rows('SELECT * FROM ph26_calendar_changes')).length,6)
 assert.ok(!JSON.stringify(await rows('SELECT * FROM ph26_calendar_changes')).includes(draft.notes))
 assert.deepEqual(await rows('PRAGMA foreign_key_check'),[])
 const revokeKey=crypto.randomUUID(),revokeTrash={...trash,version:restoredReceipt.version}
 const revokePending=await prepare(newPath,revokeTrash,revokeKey)
 await run('UPDATE ai_grants SET revoked_at=?,version=version+1 WHERE id=?',now,id)
 assert.equal((await post(newPath,{...revokeTrash,confirmationToken:revokePending.confirmationToken},revokeKey)).status,401)
 assert.equal((await rows('SELECT * FROM ph26_calendar_changes')).length,6)
 now=expires
 assert.equal((await call(q,{authorization})).status,401)
 assert.equal((await change(edit,editKey)).status,401)
 console.log('PASS #54 full read pagination, create/replay, edit/split/trash/restore, CAS, owner isolation, unchanged grant, confirmed moves/trash, token/scope/version/expiry/revocation')
}finally{await app.dispose()}
