import test from 'node:test'
import assert from 'node:assert/strict'
import {randomBytes,randomUUID} from 'node:crypto'
import {simulation,bundle} from './build.mjs'
import {handoff} from './handoff.mjs'
import {slot} from './pair.mjs'

const secret=()=>randomBytes(32).toString('base64url')
const pair={access:secret(),bearer:'phai_test.'+randomUUID()+'.'+secret()}
const env={[slot]:JSON.stringify(pair)}
const url='https://ph31-network.invalid/api/v1/ai/calendar/events'
const q={from:'2027-02-14',to:'2027-02-15',timezone:'UTC'}
const create={title:'Synthetic',start:q.from,end:q.from,timezone:'UTC',allDay:true,operationId:randomUUID()}
const reply=(target,status,body)=>{
  const response=Response.json(body,{status})
  Object.defineProperty(response,'url',{value:target})
  return response
}
let route, calls=[]
const original=globalThis.fetch
globalThis.fetch=async (target,options)=>{
  calls.push({target,options})
  return route(target,options)
}
test.after(()=>{globalThis.fetch=original})
const source=await simulation()
const {default:bridge}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'))
async function invoke(args=q,config=env){
  const m={jsonrpc:'2.0',id:1,method:'tools/call',
    params:{name:args.operationId?'ph26_create':'ph26_read',arguments:args}}
  const r=await bridge.fetch(new Request('https://bridge.invalid/mcp',{method:'POST',
    headers:{'oai-authenticated-user-id':'synthetic',Cookie:'not-forwarded',Authorization:'not-forwarded'},
    body:JSON.stringify(m)}),config)
  const raw=await r.text()
  for(const s of [pair.access,pair.bearer,'not-forwarded'])assert.ok(!raw.includes(s))
  const {result}=JSON.parse(raw)
  const data=JSON.parse(result.content[0].text)
  assert.equal(result.isError,!!(data.status>=400))
  return data
}
test('fixed build destination and closed surface',async()=>{
  for(const target of ['http://wrong.invalid','https://other.invalid','https://ph31-demo.example.workers.dev',null])
    await assert.rejects(bundle(target))
  assert.ok(!source.includes('https://ph31.invalid')&&!source.includes('set_values'))
  assert.deepEqual(await invoke({...q,url:'https://other.invalid'}),{status:400})
  assert.equal(calls.length,0)
  route=t=>reply(t,200,{items:[],visibility:'opt-in',partial:false,nextCursor:null})
  assert.equal((await invoke(q,{...env,STAND_ORIGIN:'https://foreign.invalid'})).partial,false)
  const [{target,options:o}]=calls
  assert.equal(target,url+'?'+new URLSearchParams(q))
  assert.equal(o.method,'GET')
  assert.deepEqual([...o.headers.keys()],['authorization','x-ph31-access'])
  assert.ok(o.headers.get('authorization')==='Bearer '+pair.bearer&&o.headers.get('x-ph31-access')===pair.access)
  assert.equal(o.redirect,'manual')
  assert.equal(o.credentials,'omit')
})
test('unreachable, redirect and unexpected final URL fail closed',async()=>{
  for(const fn of [()=>{throw Error(pair.access)},()=>Response.redirect('https://wrong.invalid',307),
    ()=>reply('https://wrong.invalid',200,{}),t=>reply(t,503,pair)]){
    calls=[];route=fn
    assert.deepEqual(await invoke(create),{status:503})
    assert.equal(calls.length,1)
    assert.equal(calls[0].options.redirect,'manual')
  }
})
test('lost response never triggers automatic POST; explicit retry retains UUID',async()=>{
  calls=[]
  const id=randomUUID()
  route=()=>{throw Error(pair.bearer)}
  assert.deepEqual(await invoke(create),{status:503})
  assert.equal(calls.length,1)
  route=t=>reply(t,200,{id})
  assert.deepEqual(await invoke(create),{status:200,id})
  assert.equal(calls.length,2)
  for(const {target,options:o} of calls){
    assert.equal(target,url)
    assert.equal(o.method,'POST')
    assert.deepEqual([...o.headers.keys()],['authorization','content-type','idempotency-key','x-ph31-access'])
    assert.equal(o.headers.get('idempotency-key'),create.operationId)
    assert.ok(!o.body.includes(create.operationId))
  }
  assert.equal(calls[0].options.body,calls[1].options.body)
})
test('partial, malformed, missing or excessive credentials never leave the bridge',async()=>{
  calls=[]
  for(const data of [undefined,{},null,{access:pair.access},{bearer:pair.bearer},
    {...pair,bearer:'Bearer '+pair.bearer},{...pair,operator:secret()},{...pair,access:'wrong'}]){
    assert.deepEqual(await invoke(create,{[slot]:JSON.stringify(data)}),{status:503})
  }
  assert.equal(calls.length,0)
})
test('operator stages one masked secret; removal, duplicate and uncertain delivery',async()=>{
  let staged=false,sets=0
  const mock=async({project_id,set_values,remove})=>{
    if(remove){assert.deepEqual(remove,[slot]);staged=false}
    else{
      sets++
      const [v]=set_values
      assert.ok(set_values.length===1&&v.key===slot&&v.is_secret&&v.value===env[slot])
      staged=true
    }
    return {project_id,revision:2,entries:staged?[{key:slot,is_secret:true,value:null}]:[]}
  }
  const h=handoff(mock)
  await assert.rejects(h.deliver({...pair,session:secret()}),/refused/)
  assert.equal(sets,0)
  assert.equal(await h.deliver(pair),2)
  await assert.rejects(h.deliver(pair),/refused/)
  await h.clear()
  assert.equal(staged,false)
  const lost=handoff(async input=>{
    const r=await mock(input)
    if(!input.remove)throw Error(pair.access)
    return r
  })
  await assert.rejects(lost.deliver(pair),/^Error: delivery unconfirmed$/)
  assert.equal(staged,false)
  await assert.rejects(handoff(async()=>{throw Error(pair.bearer)}).deliver(pair),/^Error: removal unconfirmed$/)
})
test('unmasked or incomplete acknowledgement cannot activate delivery',async()=>{
  for(const entry of [null,{key:slot,is_secret:false,value:null},{key:slot,is_secret:true,value:pair.access}]){
    let cleared=false
    const h=handoff(async({project_id,remove})=>{
      if(remove)cleared=true
      return {project_id,revision:1,entries:remove||!entry?[]:[entry]}
    })
    await assert.rejects(h.deliver(pair),/^Error: delivery unconfirmed$/)
    assert.equal(cleared,true)
  }
})
