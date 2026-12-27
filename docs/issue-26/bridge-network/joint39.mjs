// Run from #27 with a separate local checkout of #40 as argument. No outbound network.
import assert from 'node:assert/strict'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {readFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import {pairingSimulation} from './build.mjs'
import {randomSecret} from './vault.mjs'
const dir=resolve(process.argv[2],'backend/stand')
const {provision}=await import(pathToFileURL(dir+'/operator.mjs'))
const require=createRequire(dir+'/operator.mjs')
const {Miniflare,convertV4MiniflareOptions:convert=x=>x}=require('miniflare')
const run=crypto.randomUUID(),database=crypto.randomUUID(),started=Date.now()
const origin='https://ph31-network.invalid',site='https://ph26-bridge.iveivs.chatgpt.site'
const pin={origin,run,started,database}
const code=require('esbuild').buildSync({entryPoints:[dir+'/worker.ts'],bundle:true,platform:'browser',
  format:'esm',write:false,define:{PH33:JSON.stringify(pin)}}).outputFiles[0].text
const {dispatch}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'))
let stand
const calls=[]
const isolated=new Miniflare(convert({host:'127.0.0.1',script:'export default {}',modules:true,
 compatibilityDate:'2025-09-01',d1Databases:['FAKE_STAND']}))
const mf=new Miniflare(convert({host:'127.0.0.1',modules:true,compatibilityDate:'2025-09-01',
 script:await pairingSimulation(run,started+1800000),bindings:{PH26_WRAP_KEY:randomSecret()},
 d1Databases:['PH26_SESSIONS'],
 outboundService:async req=>{
  const u=new URL(req.url)
  if(u.origin!==origin||!/^\/pair\/(start|claim|ack|cancel)$/.test(u.pathname))return new Response(null,{status:403})
  const response=await dispatch(new Request(req.url,{method:req.method,headers:req.headers,body:await req.text()}),stand.env)
  calls.push([u.pathname,response.status])
  return response
 }}))
try{
 const db=await mf.getD1Database('PH26_SESSIONS')
 await db.prepare(readFileSync(new URL('./session.sql',import.meta.url),'utf8')).run()
 const synthetic=await isolated.getD1Database('FAKE_STAND')
 stand=await provision(synthetic,{...pin,dispose:async()=>{}})
 async function step(action){
   const r=await mf.dispatchFetch(site+'/link/'+action,{method:'POST',headers:{
    'oai-authenticated-user-email':'owner@example.invalid',Origin:site,'Sec-Fetch-Site':'same-origin','Sec-Fetch-Mode':'navigate'}})
   const text=await r.text()
   assert.ok(!text.includes('phai_test.')&&!/[a-zA-Z0-9_-]{43}/.test(text))
   return text.match(/<p>(.*?)<\/p>/)?.[1]
 }
 const short=await step('start')
 assert.ok(/^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/.test(short))
 assert.equal(await stand.approve('00000000'),false)
 assert.equal(await stand.approve(short),true)
 await new Promise(resolve=>setTimeout(resolve,5100))
 assert.ok(await step('claim')==='ACKED')
 assert.equal(await synthetic.prepare('SELECT enabled FROM stand_run').first('enabled'),2)
 const id=await stand.activatePair('synthetic','synthetic')
 assert.ok(id)
 assert.ok(await step('cancel')==='CANCELLED')
 assert.equal(await db.prepare('SELECT count(*) AS n FROM ph26_session WHERE box IS NOT NULL').first('n'),0)
 assert.equal(await synthetic.prepare('SELECT count(*) AS n FROM ai_grants WHERE revoked_at IS NULL').first('n'),0)
 assert.deepEqual(calls,[['/pair/start',201],['/pair/claim',200],['/pair/ack',200],['/pair/cancel',200]])
 console.log('PASS #27 + #40: owner code, ack gate, activation, cancellation, cleanup')
} catch {
 console.error('FAIL #27 + #40',calls)
 process.exitCode=1
} finally {try{await stand?.stop()}finally{await Promise.all([mf.dispose(),isolated.dispose()])}}
