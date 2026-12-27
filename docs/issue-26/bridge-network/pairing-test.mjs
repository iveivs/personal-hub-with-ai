import {test} from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
import {pairingSimulation} from './build.mjs'
import {randomSecret,vault} from './vault.mjs'

const site='https://ph26-bridge.iveivs.chatgpt.site'
const pin='https://ph31-network.invalid'
const run=crypto.randomUUID(),deadline=Date.now()+1800000
const source=await pairingSimulation(run,deadline)
const load=async n=>(await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64')+'#'+n)).default
const clients=[await load(1),await load(2)]
const code='ABCD-2345'
const owner={'oai-authenticated-user-email':'fiction@example.invalid',Origin:site,
  'Sec-Fetch-Site':'same-origin','Sec-Fetch-Mode':'navigate'}
function setup(t,mode=''){
  const db=new DatabaseSync(':memory:')
  db.exec(readFileSync(new URL('./session.sql',import.meta.url),'utf8'))
  const env={PH26_WRAP_KEY:randomSecret(),PH26_SESSIONS:{
    prepare:sql=>({bind:(...args)=>({first:async()=>db.prepare(sql).get(...args)})})}}
  const store=vault(env,run,pin,deadline)
  const raw=()=>db.prepare('SELECT box FROM ph26_session').get()?.box
  const pair={access:randomSecret(),bearer:'phai_test.'+crypto.randomUUID()+'.'+randomSecret()}
  const original=Date.now
  let clock=original(),secret,index=0,violation=false
  t.mock.method(Date,'now',()=>clock)
  const calls=[]
  t.mock.method(globalThis,'fetch',async(url,o)=>{
    const action=url.slice((pin+'/pair/').length)
    calls.push(action)
    const h=new Headers(o.headers)
    if(!secret)secret=h.get('X-PH-Request')
    if(!['start','claim','ack','cancel'].includes(action)||url!==pin+'/pair/'+action||
       o.method!=='POST'||o.redirect!=='manual'||o.credentials!=='omit'||o.cache!=='no-store'||
       h.has('Cookie')||h.has('Origin')||h.get('Content-Type')!=='application/json'||
       o.body!==JSON.stringify({run})||h.get('X-PH-Request')!==secret||!/^[\w-]{43}$/.test(secret)||
       (action==='ack'?(h.get('Authorization')!=='Bearer '+pair.bearer||h.get('X-PH31-Access')!==pair.access||
       (await store.load()).phase!=='acking'):h.has('Authorization')||h.has('X-PH31-Access')))violation=true
    const reply=(status,data)=>Object.defineProperty(Response.json(data,{status}),'url',{value:url})
    if(action==='start')return reply(201,{code:mode==='badCode'?'ABCD-0000':code,expiresAt:clock+300000})
    if(action==='claim'){
      if(mode==='lost')throw Error()
      if(mode==='foreign')return reply(403,{})
      if(mode==='limit')return reply(429,{})
      if(mode==='pending'&&calls.length===2)return reply(202,{pending:true})
      if(mode==='malformed')return reply(200,{...pair,extra:1})
      if(mode==='redirect')return Object.defineProperty(Response.json(pair),'url',{value:'https://other.invalid'})
      return reply(200,pair)
    }
    if(action==='ack'&&mode==='lostAck')throw Error()
    return reply(200,{ok:true})
  })
  t.after(()=>{db.close();assert.ok(!violation)})
  async function request(action,headers=owner){
    const res=await clients[index++%2].fetch(new Request(site+'/link/'+action,{method:'POST',headers}),env)
    const text=await res.text()
    assert.ok(!text.includes(secret||'never')&&!text.includes(pair.access)&&!text.includes(pair.bearer))
    if(raw())assert.ok(![secret,pair.access,pair.bearer,code].some(v=>raw().includes(v)))
    return text.match(/<p>(.*?)<\/p>/)?.[1]??res.status
  }
  return {request,store,env,raw,calls,advance:(ms=5001)=>clock+=ms}
}

test('private owner page, pending, encrypted persistence across isolates, ack, cancellation',async t=>{
 const x=setup(t,'pending')
 assert.ok(!source.includes('PH26_CALENDAR_PAIR'))
 assert.equal(await x.request('start',{}),403)
 assert.equal(await x.request('start',{...owner,Origin:'https://other.invalid'}),403)
 assert.equal(await x.request('start'),code)
 assert.equal(await x.request('start'),'ALREADY_STARTED')
 assert.equal(await x.request('claim'),'WAIT')
 x.advance()
 assert.equal(await x.request('claim'),'WAIT')
 x.advance()
 assert.equal(await x.request('claim'),'ACKED')
 assert.equal((await x.store.load()).phase,'ready')
 assert.equal(await x.request('claim'),'WAIT')
 assert.equal(await x.request('cancel'),'CANCELLED')
 assert.equal(x.raw(),null)
 assert.equal(await x.request('start'),'STOP_OPERATOR')
 assert.deepEqual(x.calls,['start','claim','claim','ack','cancel'])
})
test('competing start and claim requests yield one code and one ack',async t=>{
 const x=setup(t)
 const both=a=>Promise.all([x.request(a),x.request(a)])
 assert.equal((await both('start')).filter(v=>v===code).length,1)
 x.advance()
 assert.equal((await both('claim')).filter(v=>v==='ACKED').length,1)
 assert.deepEqual(x.calls,['start','claim','ack'])
})
for(const mode of ['badCode','expired','foreign','limit','lost','lostAck','malformed','redirect']){
 test(mode+' closes without retry',async t=>{
  const x=setup(t,mode)
  let result=await x.request('start')
  if(mode!=='badCode'){
    x.advance(mode==='expired'?300001:5001)
    result=await x.request('claim')
  }
  assert.equal(result,'STOP_OPERATOR')
  assert.equal(x.raw(),null)
  assert.equal(x.calls.at(-1),'cancel')
  const count=x.calls.length
  assert.equal(await x.request('claim'),'STOP_OPERATOR')
  assert.equal(x.calls.length,count)
 })
}
test('different key or run context cannot decrypt, expiry clears pair',async t=>{
 const x=setup(t)
 await x.request('start')
 await assert.rejects(vault({...x.env,PH26_WRAP_KEY:randomSecret()},run,pin,deadline).load())
 await assert.rejects(vault(x.env,run,pin,deadline+1).load())
 x.advance()
 assert.equal(await x.request('claim'),'ACKED')
 x.advance(1800000)
 assert.equal(await x.request('claim'),'STOP_OPERATOR')
 assert.equal(x.raw(),null)
})
