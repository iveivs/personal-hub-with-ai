// In-memory Workers + D1. Intercept every outbound request, no HTTP listener on the public network.
import {createRequire} from 'node:module'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {pairingSimulation} from './build.mjs'
import {randomSecret} from './vault.mjs'
const {Miniflare,convertV4MiniflareOptions:convert=x=>x}=createRequire(new URL('../../../backend/package.json',import.meta.url))('miniflare')
const site='https://ph26-bridge.iveivs.chatgpt.site',pin='https://ph31-network.invalid'
const run=crypto.randomUUID(),secret=randomSecret(),pair={access:randomSecret(),bearer:'phai_test.'+crypto.randomUUID()+'.'+randomSecret()}
const calls=[]
let requestSecret
const mf=new Miniflare(convert({host:'127.0.0.1',modules:true,script:await pairingSimulation(run,Date.now()+1800000),
 compatibilityDate:'2025-09-01',
 d1Databases:['PH26_SESSIONS'],bindings:{PH26_WRAP_KEY:secret},
 outboundService:async req=>{
   const body=await req.text(),key=req.headers.get('X-PH-Request')
   if(!requestSecret)requestSecret=key
   const step=req.url.slice((pin+'/pair/').length)
   calls.push(step)
   if(!key||key!==requestSecret||req.method!=='POST'||req.url!==pin+'/pair/'+step||
     req.headers.has('Cookie')||req.headers.has('Origin')||body!==JSON.stringify({run}))return new Response(null,{status:403})
   if(step==='start')return Response.json({code:'ABCD-2345',expiresAt:Date.now()+60000},{status:201})
   if(step==='claim')return Response.json(pair)
   if(step==='ack'&&req.headers.get('Authorization')==='Bearer '+pair.bearer&&req.headers.get('X-PH31-Access')===pair.access||
      step==='cancel')return Response.json({ok:true})
   return new Response(null,{status:403})
 }}))
try{
 const db=await mf.getD1Database('PH26_SESSIONS')
 await db.prepare(readFileSync(new URL('./session.sql',import.meta.url),'utf8')).run()
 const step=async action=>{
   const r=await mf.dispatchFetch(site+'/link/'+action,{method:'POST',headers:{
    'oai-authenticated-user-email':'owner@example.invalid',Origin:site,'Sec-Fetch-Site':'same-origin','Sec-Fetch-Mode':'navigate'}})
   const text=await r.text()
   assert.ok([secret,requestSecret,pair.access,pair.bearer].every(s=>s&&!text.includes(s)))
   return text.match(/<p>(.*?)<\/p>/)?.[1]
 }
 assert.ok(await step('start')==='ABCD-2345')
 await new Promise(resolve=>setTimeout(resolve,5100))
 assert.ok(await step('claim')==='ACKED')
 const box=await db.prepare('SELECT box FROM ph26_session').first('box')
 assert.ok(box&&[secret,requestSecret,pair.access,pair.bearer].every(s=>!box.includes(s)))
 assert.ok(await step('cancel')==='CANCELLED')
 assert.equal(await db.prepare('SELECT count(*) AS n FROM ph26_session WHERE box IS NOT NULL').first('n'),0)
 assert.deepEqual(calls,['start','claim','ack','cancel'])
 console.log('PASS private link + workerd + isolated local D1 + mock #39')
} finally {await mf.dispose()}
