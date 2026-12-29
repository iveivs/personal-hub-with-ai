// #64: isolated D1, migration, sleep data and PH26 confirmation.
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
 for(const f of readdirSync('migrations').filter(x=>x.endsWith('.sql')&&!x.startsWith('0017')).sort())await migrate('migrations/'+f)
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
 await migrate('migrations-ph26/0016_gtd.sql')
 assert.deepEqual(await rows('SELECT * FROM ai_grants'),grantBefore)
 const old=(id,start,end,quality,updated,deleted=null)=>run("INSERT INTO sleep(user_id,id,type,start_at,end_at,timezone,day,quality,notes,created_at,updated_at,deleted_at) VALUES(?,?,'night',?,?,'Europe/Moscow','2026-12-30',?,'Legacy synthetic',?,?,?)",owner,id,Date.parse(start),Date.parse(end),quality,t,updated,deleted)
 await old('old1','2026-12-29T20:00Z','2026-12-30T04:00Z',3,t)
 await old('old2','2026-12-30T06:00Z','2026-12-30T07:00Z',5,t+1)
 await old('old-trash','2026-12-29T20:00Z','2026-12-30T04:00Z',2,t+2,t+2)
 const legacy=await rows('SELECT id,quality,updated_at,deleted_at,notes FROM sleep ORDER BY id')
 await migrate('migrations/0017_sleep.sql')
 await migrate('migrations-ph26/0018_sleep_receipts.sql')
 assert.deepEqual(await rows('SELECT id,quality,updated_at,deleted_at,notes FROM sleep ORDER BY id'),legacy)
 assert.deepEqual(await rows('SELECT day,rating FROM sleep_ratings'),[{day:'2026-12-30',rating:5}])
 assert.deepEqual(await rows('SELECT * FROM ai_grants'),grantBefore)
 assert.deepEqual(await rows('PRAGMA foreign_key_check'),[])
 const headers={authorization,'content-type':'application/json'}
 const read=(query,extra={})=>call('/sleep/read',{...headers,...extra},JSON.stringify(query))
 const stats=query=>call('/sleep/stats',headers,JSON.stringify(query))
 const mutate=(action,key=crypto.randomUUID(),confirmationToken,extra={})=>call('/sleep/change',{...headers,'Idempotency-Key':key,...extra},JSON.stringify({action,...(confirmationToken?{confirmationToken}:{})}))
 async function result(r,status=200){assert.equal(r.status,status,await r.clone().text());return r.json()}
 const saved=async(action,key,token)=>result(await mutate(action,key,token))
 const find=async(id,view='live')=>(await result(await read({kind:'periods',view,limit:30}))).items.find(x=>x.id===id)
 assert.equal((await read({kind:'periods'},{authorization:'invalid'})).status,401)
 assert.equal((await read({kind:'periods'},{cookie})).status,401)
 assert.equal((await read({kind:'periods'},{authorization:authorization.replace('phai_owner','phai_test')})).status,401)
 assert.deepEqual((await result(await read({kind:'goal'}))).goal,{minutes:null,version:null})
 const night={kind:'periodCreate',data:{type:'night',start:'2027-01-02T02:50',end:'2027-01-02T08:10'}}
 const key=crypto.randomUUID(),first=await saved(night,key)
 assert.deepEqual(await saved(night,key),first)
 assert.equal((await mutate(night)).status,409)
 assert.equal((await mutate({...night,data:{...night.data,end:'2027-01-02T08:11'}},key)).status,409)
 const nap=await saved({kind:'periodCreate',data:{type:'nap',start:'2027-01-02T09:00',end:'2027-01-02T12:00'}})
 const rating=await saved({kind:'ratingSet',day:'2027-01-02',version:null,rating:4})
 const goal=await saved({kind:'goalSet',version:null,minutes:480})
 let daily=await result(await stats({period:'day',anchor:'2027-01-02'}))
 assert.equal(daily.summary.averageMinutes,500);assert.equal(daily.days[0].rating,4);assert.equal(daily.days[0].goalDeviationMinutes,20)
 assert.equal((await find(first.id)).timezone,'Europe/Moscow')
 const interval=await saved({kind:'periodCreate',data:{type:'night',start:'2027-01-02T23:00',end:'2027-01-03T08:00',awakeMinutes:30}})
 assert.equal((await result(await stats({period:'day',anchor:'2027-01-03'}))).summary.averageMinutes,510)
 const only=await saved({kind:'periodCreate',data:{type:'night',day:'2027-01-04',durationMinutes:360,approximate:true}})
 assert.equal((await find(only.id)).startMs,null)
 assert.equal((await mutate({kind:'periodCreate',data:{type:'night',day:'2027-01-04',durationMinutes:360}})).status,409)
 await saved({kind:'periodCreate',data:{type:'night',day:'2027-01-06',durationMinutes:480}})
 const stat=await result(await stats({period:'rolling7',anchor:'2027-01-10'}))
 assert.equal(stat.summary.count,2);assert.equal(stat.summary.averageMinutes,420);assert.equal(stat.summary.approximateDays,1);assert.equal(stat.days[0].knownTimes.length,0)
 now+=60001
 const dst=await saved({kind:'periodCreate',data:{type:'night',start:'2027-03-28T01:00',end:'2027-03-28T04:00',timezone:'Europe/Stockholm'}})
 assert.equal((await result(await stats({period:'day',anchor:'2027-03-28'}))).summary.averageMinutes,120)
 assert.equal((await mutate({kind:'periodCreate',data:{type:'night',start:'2027-10-31T02:30',end:'2027-10-31T04:00',timezone:'Europe/Stockholm'}})).status,400)
 const fold=await saved({kind:'periodCreate',data:{type:'night',start:'2027-10-31T02:30+01:00',end:'2027-10-31T04:00',timezone:'Europe/Stockholm'}})
 assert.equal((await find(fold.id)).timezone,'Europe/Stockholm')
 for(const period of ['rolling7','rolling30','rolling90','rolling180','rolling365','week','month','quarter','halfyear','year','all']){
  const out=await result(await stats({period,anchor:'2027-01-06',limit:1}));assert.equal(out.period,period)
 }
 const edit={kind:'periodEdit',id:first.id,version:first.version,data:{type:'night',start:'2027-01-02T03:00',end:'2027-01-02T08:10',timezone:'Europe/Moscow',notes:'Synthetic edited',approximate:false,awakeMinutes:null}}
 const prepare=async(a,key)=>{const before=await rows('SELECT * FROM sleep');const p=await result(await mutate(a,key),202);assert.deepEqual(await rows('SELECT * FROM sleep'),before);return p}
 const moveKey=crypto.randomUUID(),pending=await prepare(edit,moveKey)
 assert.equal((await mutate({...edit,data:{...edit.data,end:'2027-01-02T08:20'}},moveKey,pending.confirmationToken)).status,409)
 assert.equal((await mutate(edit,moveKey,crypto.randomUUID())).status,409)
 const edited=await saved(edit,moveKey,pending.confirmationToken)
 assert.deepEqual(await saved(edit,moveKey,pending.confirmationToken),edited)
 const ordinary=await saved({...edit,version:edited.version,data:{...edit.data,notes:'New note'}})
 assert.equal((await mutate({...edit,version:edited.version})).status,409)
 const trash={kind:'periodTrash',id:first.id,version:ordinary.version},trashKey=crypto.randomUUID(),preview=await prepare(trash,trashKey)
 now=preview.expiresAt
 assert.equal((await mutate(trash,trashKey,preview.confirmationToken)).status,409)
 const newKey=crypto.randomUUID(),again=await prepare(trash,newKey),trashed=await saved(trash,newKey,again.confirmationToken)
 assert.equal(await find(first.id),undefined);assert.ok(await find(first.id,'trash'))
 const restored=await saved({kind:'periodRestore',id:first.id,version:trashed.version})
 assert.equal((await find(first.id)).version,restored.version)
 const otherId=crypto.randomUUID()
 await run("INSERT INTO sleep(user_id,id,type,timezone,day,duration_minutes,created_at,updated_at) VALUES('other',?,'night','UTC','2027-01-01',420,?,?)",otherId,now,now)
 assert.equal((await mutate({kind:'periodTrash',id:otherId,version:now})).status,404)
 assert.equal(await find(otherId),undefined)
 // Same actual database through the cookie API.
 const browser=await app.dispatchFetch(api+'/api/v1/sleep/goal',{headers:{cookie,'x-clock':String(now)}})
 assert.equal(browser.status,200);assert.deepEqual(await browser.json(),{minutes:480,version:goal.version})
 assert.deepEqual(await rows('SELECT * FROM ai_grants'),grantBefore)
 assert.ok(!JSON.stringify(await rows('SELECT * FROM ph26_sleep_changes')).includes('Synthetic edited'))
 const revokeKey=crypto.randomUUID(),revokeAction={kind:'periodTrash',id:first.id,version:restored.version},revoke=await prepare(revokeAction,revokeKey)
 await run('UPDATE ai_grants SET revoked_at=?,updated_at=?,version=version+1 WHERE id=?',now,now,id)
 assert.equal((await mutate(revokeAction,revokeKey,revoke.confirmationToken)).status,401)
 assert.equal((await read({kind:'periods'})).status,401)
 assert.deepEqual(await rows('PRAGMA foreign_key_check'),[])
 console.log('PASS #64 migration, periods, unknown duration, rating/goal, ranges, DST, CAS, preview/expiry/revoke, browser/PH26 consistency')
}finally{await app.dispose()}
