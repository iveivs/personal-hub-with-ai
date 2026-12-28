// Isolated synthetic D1: new permission, privacy and availability only.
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
 assert.deepEqual(await rows('SELECT * FROM ai_grants'),grantBefore)
 assert.deepEqual(await rows('PRAGMA foreign_key_check'),[])
 async function seed(start,end,opts={}){
  const event=crypto.randomUUID(),draft={title:'PRIVATE TITLE '+event,notes:'PRIVATE NOTE',allDay:false,start,end,timezone:'UTC',
   recurrence:{frequency:'none',until:null,count:null},...opts.draft}
  await run('INSERT INTO calendar_series(user_id,id,payload,created_at,updated_at,deleted_at) VALUES(?,?,?,?,?,?)',
   opts.owner??owner,event,JSON.stringify({draft,exceptions:opts.exceptions??[],deletedTails:opts.tails??[]}),t,t,opts.deleted?t:null)
  return event
 }
 const visible=await seed('2027-01-02T10:00','2027-01-02T11:00')
 await run('INSERT INTO ai_visibility(user_id,series_id,version,ordinal) VALUES(?,?,?,0)',owner,visible,t)
 await seed('2027-01-02T10:30','2027-01-02T12:00')
 await seed('2027-01-02T12:00','2027-01-02T13:00')
 await seed('2027-01-02T08:00','2027-01-02T09:00',{deleted:true})
 await seed('2027-01-02T13:00','2027-01-02T14:00',{owner:'other'})
 await seed('2027-01-01T14:00','2027-01-01T15:00',{draft:{recurrence:{frequency:'daily',until:null,count:5}},exceptions:[{ordinal:1,fields:null,deleted:true}],tails:[3]})
 await seed('2027-01-03','2027-01-03',{draft:{allDay:true,timezone:'America/New_York'}})
 await seed('2027-03-13T03:30','2027-03-13T04:30',{draft:{timezone:'America/New_York',recurrence:{frequency:'daily',until:null,count:2}}})
 await seed('2027-02-01T09:00','2027-02-01T10:00',{draft:{recurrence:{frequency:'daily',until:null,count:2}},
  exceptions:[{ordinal:0,deleted:false,fields:{title:'PRIVATE MOVED',notes:'PRIVATE NOTE',allDay:false,start:'2027-01-06T16:00',end:'2027-01-06T17:00',timezone:'UTC'}}]})
 const query={from:'2027-01-02T09:00:00Z',to:'2027-01-02T15:00:00Z',timezone:'UTC',mode:'free'}
 const check=(body=query,headers={})=>call('/calendar/availability',{authorization,'content-type':'application/json',...headers},JSON.stringify(body))
 const manage=(action,headers={})=>call('/manage/availability-'+action,{cookie,origin:api,'content-type':'application/x-www-form-urlencoded',...headers},'grant='+id)
 const read=()=>call('/calendar/events?from=2027-01-02&to=2027-01-03&timezone=UTC',{authorization})
 assert.equal((await check()).status,403)
 assert.equal((await check(query,{authorization:'invalid'})).status,401)
 assert.equal((await check(query,{cookie})).status,401)
 assert.equal((await manage('enable',{origin:'https://foreign.invalid'})).status,403)
 assert.equal((await manage('enable',{cookie:'__Host-ph_session='+otherSession})).status,403)
 assert.equal((await manage('enable')).status,303)
 assert.deepEqual(await rows('SELECT * FROM ai_grants'),grantBefore)
 assert.equal((await read()).status,200)
 assert.equal((await (await read()).json()).items.length,3)
 const expected=({start,end})=>({start:start.replace('Z','.000Z'),end:end.replace('Z','.000Z')})
 assert.deepEqual(await (await check()).json(),{free:[
  expected({start:'2027-01-02T09:00:00Z',end:'2027-01-02T10:00:00Z'}),
  expected({start:'2027-01-02T13:00:00Z',end:'2027-01-02T15:00:00Z'})
 ]})
 const busy=(from,to,timezone='UTC')=>check({from,to,timezone,mode:'busy'})
 assert.deepEqual(await (await busy('2027-01-02T12:30:00Z','2027-01-02T13:00:00Z')).json(),{busy:true})
 assert.deepEqual(await (await busy('2027-01-02T13:00:00Z','2027-01-02T15:00:00Z')).json(),{busy:false})
 assert.deepEqual(await (await busy('2027-01-02T15:00:00Z','2027-01-02T16:00:00Z')).json(),{busy:false})
 // All-day dates float in the query zone, including the end date.
 assert.deepEqual(await (await busy('2027-01-02T21:00:00Z','2027-01-02T22:00:00Z','Europe/Moscow')).json(),{busy:true})
 assert.equal((await check()).status,429)
 now+=60001
 assert.deepEqual(await (await busy('2027-01-01T14:00:00Z','2027-01-01T15:00:00Z')).json(),{busy:true})
 assert.deepEqual(await (await busy('2027-01-04T14:00:00Z','2027-01-04T15:00:00Z')).json(),{busy:false})
 assert.deepEqual(await (await busy('2027-03-14T07:30:00Z','2027-03-14T08:00:00Z')).json(),{busy:true})
 assert.deepEqual(await (await busy('2027-01-06T16:00:00Z','2027-01-06T17:00:00Z')).json(),{busy:true})
 for(const bad of [{...query,timezone:'Wrong/Zone'},{...query,from:'2027-02-30T09:00:00Z'},
  {...query,to:query.from},{...query,to:'2027-01-10T09:00:00Z'},{...query,mode:'other'},{...query,extra:true},
  {...query,from:'2027-01-02T09:00:01Z'}])assert.equal((await check(bad)).status,400)
 // 9 admissions so far; another 21 across minutes reach the owner-hour limit.
 for(let i=0;i<21;i++){
  if(i%5===0)now+=60001
  assert.equal((await check()).status,200)
 }
 now+=60001
 assert.equal((await check()).status,429)
 now+=3600001
 assert.equal((await check()).status,200)
 assert.equal((await manage('disable')).status,303)
 assert.equal((await check()).status,403)
 assert.equal((await read()).status,200)
 const create=await call('/calendar/events',{authorization,'content-type':'application/json','Idempotency-Key':crypto.randomUUID()},
  JSON.stringify({title:'fixture',start:'2027-01-05T09:00',end:'2027-01-05T10:00',timezone:'UTC',allDay:false}))
 assert.equal(create.status,201)
 assert.equal((await manage('enable')).status,303)
 assert.deepEqual(await rows('SELECT * FROM ai_grants'),grantBefore)
 assert.equal((await call('/manage/stop',{cookie,origin:api},'')).status,303)
 assert.equal((await check()).status,401)
 assert.equal(await db.prepare('SELECT enabled FROM ph26_availability_permissions WHERE grant_id=?').bind(id).first('enabled'),0)
 // A different grant starts disabled, cannot inherit old permission, expires exactly.
 const id2=crypto.randomUUID(),secret2=randomSecret()
 await run("INSERT INTO ai_grants VALUES(?,?,'personal',?,'PH26',?,?,?,NULL,0,?,?)",
  id2,owner,await hash(secret2),JSON.stringify(['calendar.read','calendar.create']),now,now+365*day,now,crypto.randomUUID())
 const auth2='Bearer phai_owner.'+id2+'.'+secret2
 assert.equal((await check(query,{authorization:auth2})).status,403)
 assert.equal((await manage('enable')).status,409)
 assert.equal((await call('/manage/availability-enable',{cookie,origin:api,'content-type':'application/x-www-form-urlencoded'},'grant='+id2)).status,303)
 now+=365*day
 assert.equal((await check(query,{authorization:auth2})).status,401)
 const audit=JSON.stringify(await rows('SELECT * FROM ph26_availability_audit'))
 assert.ok(!audit.includes('PRIVATE')&&!audit.includes(query.from)&&!audit.includes(query.to))
 console.log('PASS #49 availability: opt-in, snapshot, privacy, boundaries, DST, recurrence, scope isolation, quota, revoke and expiry')
}finally{await app.dispose()}
