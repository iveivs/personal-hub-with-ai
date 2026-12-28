// Only isolated in-memory workerd services. No network fallback.
import assert from 'node:assert/strict'
import {readFileSync,readdirSync} from 'node:fs'
import {createRequire} from 'node:module'
import {buildSync} from 'esbuild'
import {randomSecret} from '../integration/ph26/vault.mjs'
const require=createRequire(import.meta.url)
const {Miniflare,convertV4MiniflareOptions:convert=x=>x}=require('miniflare')
const {unstable_splitSqlQuery:split}=require('wrangler')
const bundle=path=>buildSync({entryPoints:[path],bundle:true,write:false,format:'esm',platform:'browser'}).outputFiles[0].text
const api='https://calendar.invalid',site='https://bridge.invalid',manage='/api/v1/ph26/manage'
const runtime=options=>new Miniflare(convert({host:'127.0.0.1',modules:true,compatibilityDate:'2026-11-30',outboundService:()=>new Response(null,{status:403}),...options}))
const bindings={APP_ORIGIN:api,PH26_OWNER:'synthetic',PH26_ENABLED:'true'}
const app=runtime({script:bundle('src/index.ts'),d1Databases:['DB'],bindings})
// Equivalent to password-manager output, including noncanonical final base64 bits.
const key=Array.from(crypto.getRandomValues(new Uint8Array(43)),n=>
 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-'[n%64]).join('')
const script=bundle('../integration/ph26/worker.mjs').replaceAll('https://personal-hub-api.iveivs.workers.dev',api).replaceAll('https://ph26-bridge.iveivs.chatgpt.site',site)
const bridge=runtime({script,d1Databases:['PH26_SESSIONS'],bindings:{PH26_ENABLED:'true',PH26_WRAP_KEY:key},
 outboundService:async req=>{
  assert.equal(new URL(req.url).origin,api)
  return app.dispatchFetch(req.url,{method:req.method,headers:req.headers,body:req.body?await req.text():undefined})
 }})
try{
 const disabled=runtime({script:bundle('src/index.ts'),bindings:{APP_ORIGIN:api}})
 try{assert.equal((await disabled.dispatchFetch(api+manage)).status,503)}finally{await disabled.dispose()}
 const db=await app.getD1Database('DB'),box=await bridge.getD1Database('PH26_SESSIONS')
 for(const folder of ['migrations','migrations-ph26'])
  for(const f of readdirSync(folder).filter(f=>f.endsWith('.sql')).sort())
   for(const q of split(readFileSync(folder+'/'+f,'utf8')))await db.prepare(q).run()
 await box.exec(readFileSync('../integration/ph26/session.sql','utf8').trim())
 const now=Date.now(),token=randomSecret()
 const hash=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token))).toString('hex')
 await db.prepare('INSERT INTO users VALUES(?,?,?,?)').bind('synthetic','Europe/Moscow',now,now).run()
 await db.prepare('INSERT INTO web_sessions VALUES(?,?,?,?,NULL)').bind(hash,'synthetic',now,now+600000).run()
 const owner=(path,body,origin=api)=>app.dispatchFetch(api+path,{method:body===undefined?'GET':'POST',redirect:'manual',
  headers:{cookie:'__Host-ph_session='+token,origin,'content-type':'application/x-www-form-urlencoded'},body})
 assert.equal((await owner(manage+'/start?days=365','','https://bad.invalid')).status,403)
 assert.equal((await app.dispatchFetch(api+manage)).status,401)
 const code=(await (await owner(manage+'/start?days=365','')).text()).match(/<strong>([A-Z2-9]{12})<\/strong>/)?.[1]
 assert.ok(code)
 const missing=runtime({script,bindings:{PH26_ENABLED:'true'},d1Databases:['PH26_SESSIONS']})
 try{
  const result=await missing.dispatchFetch(site+'/link',{headers:{'oai-authenticated-user-email':'owner@example.invalid'}})
  assert.ok((await result.text()).includes('недоступно'))
 }finally{await missing.dispose()}
 const link=()=>bridge.dispatchFetch(site+'/link',{method:'POST',headers:{'oai-authenticated-user-email':'test@example.invalid',origin:site,
  'Sec-Fetch-Mode':'navigate','Sec-Fetch-Site':'same-origin','Content-Type':'application/x-www-form-urlencoded'},body:'code='+code})
 assert.ok((await (await link()).text()).includes('Подключено'))
 assert.ok((await (await link()).text()).includes('использован'))
 const stored=await box.prepare('SELECT box FROM ph26_session').first('box')
 assert.ok(stored&&!stored.includes('phai_owner')&&!stored.includes(code))
 async function tool(name,args){
  const r=await bridge.dispatchFetch(site+'/mcp',{method:'POST',headers:{'oai-authenticated-user-id':'synthetic'},
   body:JSON.stringify({jsonrpc:'2.0',method:'tools/call',id:1,params:{name,arguments:args}})})
  return JSON.parse((await r.json()).result.content[0].text)
 }
 const timezone='Europe/Moscow',day='2027-01-10'
 const read=()=>tool('ph26_read',{from:day,to:'2027-01-11',timezone})
 const event={operationId:crypto.randomUUID(),title:'Тест 41',allDay:false,start:day+'T10:00',end:day+'T11:00',timezone}
 const created=await tool('ph26_create',event)
 assert.equal(created.status,201)
 assert.deepEqual(await tool('ph26_create',event),{status:200,id:created.id})
 assert.equal((await tool('ph26_create',{...event,title:'Изменено'})).status,409)
 const list=await (await owner('/api/v1/calendar')).json()
 assert.equal(list.items.length,1)
 assert.equal(list.items[0].id,created.id)
 const privatePage=await read()
 assert.equal(privatePage.items.length,0)
 assert.equal(privatePage.scheduleComplete,false)
 const html=await (await owner(manage+'?day='+day)).text()
 const value=html.match(/name="item" value="([^"]+)"/)?.[1]
 assert.ok(value)
 assert.equal((await owner(manage+'/show','item='+encodeURIComponent(value.replace(created.id,crypto.randomUUID())))).status,409)
 assert.equal((await owner(manage+'/show','item='+encodeURIComponent(value))).status,303)
 const page=await read()
 assert.equal(page.items.length,1)
 assert.equal(page.items[0].title,event.title)
 assert.equal(page.scheduleComplete,false)
 assert.equal((await owner(manage+'/stop','')).status,303)
 assert.equal((await read()).status,401)
 assert.equal(await box.prepare('SELECT count(*) n FROM ph26_session').first('n'),0)
 console.log('PASS PH26 pairing, replay, owner calendar, consent, restricted read, revoke and purge')
}finally{await Promise.all([bridge.dispose(),app.dispose()])}
