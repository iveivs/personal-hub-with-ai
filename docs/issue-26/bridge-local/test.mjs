import test from 'node:test'
import assert from 'node:assert/strict'
import {randomBytes,randomUUID} from 'node:crypto'
import disabled,{localBridge} from './bridge.mjs'
const token=()=>randomBytes(32).toString('base64url')
const env={STAND_ORIGIN:'https://ph26-stand.invalid',STAND_ACCESS:token(),GRANT:'phai_test.'+randomUUID()+'.'+token()}
const path=env.STAND_ORIGIN+'/api/v1/ai/calendar/events'
const read='ph26_read',create='ph26_create',timezone='Europe/Moscow'
const q={from:'2027-02-14',to:'2027-02-15',timezone}
const event={title:'Картонная комета',start:'2027-02-13T20:45',end:'2027-02-13T21:15',allDay:false,timezone:'UTC'}
const a={...event,operationId:randomUUID()}
const empty={items:[],partial:false,nextCursor:null,visibility:'opt-in'}
const page={...empty,items:Array.from({length:50},()=>({title:'Я'.repeat(250),instanceId:randomBytes(16).toString('hex'),
 allDay:false,start:'2027-02-13T23:45:00+03:00',end:'2027-02-14T00:15:00+03:00',timezone})),
 partial:true,nextCursor:randomBytes(32).toString('hex')}
const secret='PRIVATE_TEST'
async function call(bridge,name,args,config=env,uid='synthetic'){
 const req=new Request('https://bridge.invalid/mcp',{method:'POST',
  headers:{'oai-authenticated-user-id':uid,Cookie:'no-forward',Authorization:'no-forward'},
  body:JSON.stringify({jsonrpc:'2.0',id:1,method:name?'tools/call':'tools/list',params:{name,arguments:args}})})
 const res=await bridge.fetch(req,config)
 assert.match(res.headers.get('cache-control'),/no-store/)
 const raw=await res.text()
 for(const s of [secret,env.GRANT,env.STAND_ACCESS])assert.ok(!raw.includes(s))
 const {result}=JSON.parse(raw)
 if(!name)return result.tools.map(x=>x.name)
 const value=JSON.parse(result.content[0].text)
 assert.equal(result.isError,!!(value.status>=400))
 return value
}
test('tool list; no live transport, host override or leaked credentials',async()=>{
 assert.deepEqual(await call(disabled),[read,create])
 assert.deepEqual(await call(disabled,read,q),{status:503})
 let calls=0
 const b=localBridge(()=>{calls++})
 for(const STAND_ORIGIN of ['http://ph26-stand.invalid',env.STAND_ORIGIN+'.invalid',env.STAND_ORIGIN+'@other.invalid',env.STAND_ORIGIN+'/api',undefined])
  assert.deepEqual(await call(b,read,q,{...env,STAND_ORIGIN}),{status:503})
 for(const k of ['GRANT','STAND_ACCESS'])assert.deepEqual(await call(b,create,a,{...env,[k]:''}),{status:503})
 assert.deepEqual(await call(b,create,a,env,''),{status:401})
 for(const [name,args] of [['approve',{}],[read,{...q,url:'https://other.invalid'}],[read,{...q,from:q.to}],
  [read,{...q,to:'2027-03-19'}],[read,{...q,cursor:'bad'}],[read,{...q,timezone:'Unknown/Zone'}],
  [create,{op:'chat26',code:'SKY'}],[create,{...a,notes:secret}],[create,{...a,owner:'x'}],
  [create,{...a,start:a.start+'Z'}],[create,{...a,title:' '}],[create,{...a,operationId:'bad'}]])
   assert.deepEqual(await call(b,name,args),{status:400})
 assert.equal(calls,0)
})
test('one POST per call, lost response, same key, replay and conflict',async()=>{
 const calls=[],id=randomUUID(),seen=new Map()
 const b=localBridge(async(url,opts)=>{
  calls.push({url,opts})
  const key=opts.headers['Idempotency-Key']
  if(seen.has(key))return seen.get(key)===opts.body?Response.json({id}):Response.json({secret},{status:409})
  seen.set(key,opts.body)
  if(calls.length===1)throw Error(secret)
  return Response.json({id:randomUUID()},{status:201})
 })
 assert.deepEqual(await call(b,create,{...a,title:' '+a.title+' '}),{status:503})
 assert.equal(calls.length,1)
 assert.deepEqual(await call(b,create,a),{status:200,id})
 assert.deepEqual(await call(b,create,{...a,title:'Иной заголовок'}),{status:409})
 assert.equal(seen.size,1)
 assert.equal((await call(b,create,{...a,operationId:randomUUID(),allDay:true,start:q.from,end:q.from})).status,201)
 for(const {url,opts} of calls.slice(0,2)){
  assert.equal(url,path);assert.equal(opts.method,'POST');assert.equal(opts.credentials,'omit')
  assert.equal(opts.redirect,'error');assert.deepEqual(JSON.parse(opts.body),event)
  assert.deepEqual(Object.keys(opts.headers).sort(),['Authorization','Content-Type','Idempotency-Key','X-PH26-Access'])
  assert.ok(opts.headers.Authorization==='Bearer '+env.GRANT&&opts.headers['X-PH26-Access']===env.STAND_ACCESS)
  assert.equal(opts.headers['Idempotency-Key'],a.operationId)
 }
})
test('bounded opt-in pages, explicit continuation, dates inclusive',async()=>{
 const urls=[],last={...empty,items:[{...page.items[0],instanceId:'a'.repeat(32),start:q.from,end:q.from,allDay:true}]}
 const b=localBridge(async(url,opts)=>{urls.push([url,opts.method,opts.redirect]);return Response.json(urls.length===1?page:last)})
 assert.deepEqual(await call(b,read,q),page)
 assert.equal(urls.length,1)
 const next={...q,cursor:page.nextCursor}
 assert.deepEqual(await call(b,read,next),last)
 assert.deepEqual(urls,[q,next].map(args=>[path+'?'+new URLSearchParams(args),'GET','error']))
})
test('refuse redirects, malformed pages, oversized bodies and private fields',async()=>{
 for(const data of [{...empty,partial:true},{...page,nextCursor:null},{...page,items:page.items.slice(1)},
  {...empty,visibility:'all'},{...empty,items:[{...page.items[0],notes:secret}]},
  {...empty,items:[...page.items,page.items[0]]},{...empty,debug:secret}]){
  assert.deepEqual(await call(localBridge(()=>Response.json(data)),read,q),{status:503})
 }
 const huge=' '.repeat(131073)+JSON.stringify(empty)
 assert.deepEqual(await call(localBridge(()=>new Response(huge,{headers:{'Content-Type':'application/json'}})),read,q),{status:503})
 assert.deepEqual(await call(localBridge(()=>Response.json({id:randomUUID(),extra:secret})),create,a),{status:503})
 let calls=0
 const redirect=localBridge(()=>{calls++;return Response.redirect('https://other.invalid',307)})
 assert.deepEqual(await call(redirect,create,a),{status:503})
 assert.equal(calls,1)
})
test('status only, never proxy error bodies',async()=>{
 for(const status of [400,401,403,409,429,503,500]){
  const b=localBridge(()=>Response.json({secret,token:env.GRANT},{status}))
  for(const [name,args] of [[read,q],[create,a]])assert.deepEqual(await call(b,name,args),{status:status===500?503:status})
 }
})
test('no reflected credential or stalled pagination',async()=>{
 const leak={...empty,items:[{...page.items[0],title:env.GRANT}]}
 assert.deepEqual(await call(localBridge(()=>Response.json(leak)),read,q),{status:503})
 assert.deepEqual(await call(localBridge(()=>Response.json(page)),read,{...q,cursor:page.nextCursor}),{status:503})
})
