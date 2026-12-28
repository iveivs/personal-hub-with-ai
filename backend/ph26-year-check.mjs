// Local D1 upgrade test. The test clock exists only inside these isolated bundles.
import assert from 'node:assert/strict'
import {readFileSync,readdirSync} from 'node:fs'
import {createRequire} from 'node:module'
import {buildSync} from 'esbuild'
import {randomSecret} from '../integration/ph26/vault.mjs'
const require=createRequire(import.meta.url)
const {Miniflare,convertV4MiniflareOptions:convert=x=>x}=require('miniflare')
const {unstable_splitSqlQuery:split}=require('wrangler')
const day=86400000,t=Date.UTC(2027,0,1),owner='fixture',api='https://owner.invalid',site='https://bridge.invalid'
const hash=async s=>Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))).toString('hex')
function runtime(source,options){
 const script=buildSync({stdin:{contents:source,resolveDir:process.cwd()},bundle:true,format:'esm',platform:'browser',write:false}).outputFiles[0].text
 return new Miniflare(convert({host:'127.0.0.1',modules:true,compatibilityDate:'2026-11-30',script,
  outboundService:()=>new Response(null,{status:403}),...options}))
}
const app=runtime(`import {createApp} from './src/app'
 export default {fetch(req,env){const now=Number(req.headers.get('x-clock'));return createApp({clock:()=>now}).fetch(req,env)}}`,
 {d1Databases:['DB'],bindings:{PH26_OWNER:owner,APP_ORIGIN:api,PH26_ENABLED:'true'}})
let now=t
const call=(path,headers={},body)=>app.dispatchFetch(api+'/api/v1/ph26'+path,{
 headers:{...headers,'x-clock':String(now)},method:body===undefined?'GET':'POST',body,redirect:'manual'})
const source=readFileSync('../integration/ph26/worker.mjs','utf8')
 .replace('./vault.mjs','../integration/ph26/vault.mjs').replaceAll('https://personal-hub-api.iveivs.workers.dev',api)
 .replaceAll('https://ph26-bridge.iveivs.chatgpt.site',site).replaceAll('Date.now()', "Number(req.headers.get('x-clock'))")
let bearer,calls=0
const bridge=runtime(source,{d1Databases:['PH26_SESSIONS'],bindings:{PH26_ENABLED:'true',PH26_WRAP_KEY:randomSecret()},
 outboundService:async req=>{
  assert.equal(new URL(req.url).origin,api)
  calls++
  if(req.headers.has('authorization'))bearer=req.headers.get('authorization')
  return call(req.url.slice((api+'/api/v1/ph26').length),Object.fromEntries(req.headers),req.body?await req.text():undefined)
 }})
try{
 const db=await app.getD1Database('DB'),box=await bridge.getD1Database('PH26_SESSIONS')
 const run=(s,...a)=>db.prepare(s).bind(...a).run()
 const rows=async s=>(await db.prepare(s).all()).results
 const migrate=async path=>db.batch(split(readFileSync(path,'utf8')).map(s=>db.prepare(s)))
 for(const f of readdirSync('migrations').filter(x=>x.endsWith('.sql')).sort())await migrate('migrations/'+f)
 await migrate('migrations-ph26/0012_personal.sql')
 await box.exec(readFileSync('../integration/ph26/session.sql','utf8').trim())
 await run('INSERT INTO users VALUES(?,?,?,?)',owner,'Europe/Moscow',t,t)
 const session=randomSecret(),cookie='__Host-ph_session='+session
 await run('INSERT INTO web_sessions VALUES(?,?,?,?,NULL)',await hash(session),owner,t,t+30*day)
 const read='/calendar/events?from=2027-01-01&to=2027-01-02&timezone=UTC'
 async function seed(start,revoked){
  const id=crypto.randomUUID(),secret=randomSecret()
  await run("INSERT INTO ai_grants VALUES(?,?,'personal',?,'PH26',?,?,?,?,0,?,?)",id,owner,await hash(secret),
   JSON.stringify(['calendar.read','calendar.create']),start,start+7*day,revoked,start,crypto.randomUUID())
  return {id,authorization:'Bearer phai_owner.'+id+'.'+secret}
 }
 const revoked=await seed(t-day,t-1),old=await seed(t-day,null)
 await run("INSERT INTO users VALUES('expired','UTC',?,?)",t,t)
 await run("INSERT INTO ai_grants SELECT ?, 'expired',environment,?,label,scopes,?,?,NULL,0,?,? FROM ai_grants WHERE id=?",
  crypto.randomUUID(),await hash(randomSecret()),t-9*day,t-2*day,t-9*day,crypto.randomUUID(),old.id)
 await run("INSERT INTO ai_operations VALUES(?,?,'calendar.create',?,?,?,201)",owner,old.id,crypto.randomUUID(),'digest',crypto.randomUUID())
 await run('INSERT INTO ai_visibility(user_id,series_id,version,ordinal) VALUES(?,?,1,0)',owner,crypto.randomUUID())
 const snapshot=()=>Promise.all(['ai_grants','ai_operations','ai_visibility','ai_audit'].map(name=>rows('SELECT * FROM '+name+' ORDER BY rowid')))
 const before=await snapshot()
 const objects=()=>rows("SELECT type,name FROM sqlite_master WHERE type IN ('index','trigger') AND name NOT LIKE 'sqlite_%' ORDER BY name")
 const schema=await objects()
 await migrate('migrations-ph26/0013_year.sql')
 assert.deepEqual(await snapshot(),before)
 assert.deepEqual(await objects(),schema)
 // Current application management requires the additive #49 tables.
 await migrate('migrations-ph26/0014_availability.sql')
 assert.deepEqual(await rows('PRAGMA foreign_key_check'),[])
 for(const name of ['ai_operations','ai_audit'])assert.ok((await rows('PRAGMA foreign_key_list('+name+')')).some(f=>f.table==='ai_grants'))
 const get=authorization=>call(read,{authorization})
 assert.equal((await get(old.authorization)).status,200)
 assert.equal((await get(revoked.authorization)).status,401)
 const manage=action=>call('/manage/'+action,{origin:api,cookie},'')
 const stop=async()=>assert.equal((await manage('stop')).status,303)
 await stop()
 assert.equal((await get(old.authorization)).status,401)
 assert.equal((await rows('SELECT * FROM ai_visibility')).length,0)
 assert.equal((await manage('start')).status,409)
 await run('INSERT INTO ph26_pending VALUES(?,?,?,?,0)',owner,await hash(session),await hash('ABCDEFGHJKLM'),t+300000)
 assert.equal((await call('/claim',{'content-type':'application/json'},JSON.stringify({code:'ABCDEFGHJKLM',hash:await hash(randomSecret())}))).status,401)
 const start=(await (await call('/manage',{cookie})).text()).match(/action="[^"]+\/(start\?days=365)"/)?.[1]
 assert.ok(start)
 const pair=async()=>{
  const code=(await (await manage(start)).text()).match(/<strong>([A-Z2-9]{12})<\/strong>/)?.[1]
  assert.ok(code)
  assert.equal((await rows('SELECT expires FROM ph26_pending'))[0].expires,now+300000)
  const result=await bridge.dispatchFetch(site+'/link',{method:'POST',headers:{origin:site,'x-clock':String(now),
   'oai-authenticated-user-email':'synthetic@example.invalid','Sec-Fetch-Mode':'navigate','Sec-Fetch-Site':'same-origin',
   'Content-Type':'application/x-www-form-urlencoded'},body:'code='+code})
  assert.ok((await result.text()).includes('Подключено'))
 }
 async function viaSite(){
  const result=await bridge.dispatchFetch(site+'/mcp',{method:'POST',headers:{'oai-authenticated-user-id':'fixture','x-clock':String(now)},
   body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'ph26_read',arguments:{from:'2027-01-01',to:'2027-01-02',timezone:'UTC'}}})})
  return JSON.parse((await result.json()).result.content[0].text)
 }
 await pair()
 await stop()
 assert.equal((await viaSite()).status,401)
 await pair()
 const end=t+365*day
 const grant=()=>db.prepare("SELECT expires_at FROM ai_grants WHERE user_id='fixture' AND revoked_at IS NULL").first('expires_at')
 assert.equal(await grant(),end)
 assert.ok((await (await call('/manage',{cookie})).text()).includes('2028-01-01'))
 await assert.rejects(run("UPDATE ai_grants SET expires_at=? WHERE user_id='fixture' AND revoked_at IS NULL",end+1))
 for(now of [t+8*day,end-1])assert.deepEqual((await viaSite()).items,[])
 assert.equal(await grant(),end)
 now=end
 assert.equal((await get(bearer)).status,401)
 const n=calls
 assert.equal((await viaSite()).status,503)
 assert.equal(calls,n)
 assert.equal(await box.prepare('SELECT count(*) n FROM ph26_session').first('n'),0)
 assert.equal((await rows("SELECT * FROM ai_audit WHERE action='grant.revoke'")).length,2)
 console.log('PASS 0012 -> 0013, preservation, revoke, day 8, deadline -1 ms, exact deadline and purge')
}finally{await Promise.all([bridge.dispose(),app.dispose()])}
