// One operator-controlled, offline integration run. No listener or global fetch.
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {api,openStand} from '../../../backend/stand/operator.mjs'
import {localBridge} from './bridge.mjs'

const q={from:'2027-02-14',to:'2027-02-15',timezone:'Europe/Moscow'}
const a={title:'Картонная комета',start:'2027-02-13T20:45',end:'2027-02-13T21:15',allDay:false,timezone:'UTC'}
const b={title:'Янтарный причал',start:'2027-02-14T23:20',end:'2027-02-15T00:00',allDay:false,timezone:q.timezone}
const s=await openStand()
let credentials
const count=table=>s.env.DB.prepare('SELECT count(*) n FROM '+table).first('n')
try{
  assert.equal(api.origin,'https://ph31.invalid')
  const grant=await s.issue(({access,bearer})=>{
    assert.ok(/^[A-Za-z0-9_-]{43}$/.test(access))
    assert.ok(/^phai_test\.[a-f0-9-]{36}\.[A-Za-z0-9_-]{43}$/.test(bearer))
    credentials={STAND_ORIGIN:api.origin,STAND_ACCESS:access,GRANT:bearer}
  })
  const statuses=[]
  // The adapter gets only the function and bridge credentials, never the operator object.
  const bridge=localBridge(async(target,options)=>{
    const req=new Request(target,options)
    assert.equal(new URL(target).origin,api.origin)
    assert.equal(req.redirect,'error')
    assert.ok(!req.headers.has('cookie'))
    assert.ok(req.headers.get('X-PH31-Access')===credentials.STAND_ACCESS)
    assert.ok(req.headers.get('authorization')==='Bearer '+credentials.GRANT)
    const result=await api.dispatch(req,s.env)
    statuses.push(result.status)
    return result
  })
  async function call(name,args,denied=false){
    const req=new Request('https://bridge.invalid/mcp',{method:'POST',
      headers:{'oai-authenticated-user-id':'synthetic'},
      body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:args}})})
    const raw=await (await bridge.fetch(req,credentials)).text()
    assert.ok(!raw.includes(credentials.GRANT)&&!raw.includes(credentials.STAND_ACCESS))
    const {result}=JSON.parse(raw)
    assert.equal(result.isError,denied)
    return JSON.parse(result.content[0].text)
  }
  async function visible(...items){
    assert.deepEqual(await call('ph26_read',q),{items,visibility:'opt-in',partial:false,nextCursor:null})
  }
  async function approve(id,event){
    const row=await s.inspect(id)
    assert.equal(row.id,id)
    assert.deepEqual(row.draft,{...event,notes:'',recurrence:{frequency:'none',until:null,count:null}})
    // Synthetic operator only. Real approval must use the private terminal.
    return s.consent(id,view=>{
      assert.deepEqual(view,{id,version:row.version,...event,recipients:'ChatGPT + Dot'})
      return 'CONFIRM '+view.id+' '+view.version
    })
  }
  const first={...a,operationId:randomUUID()}
  const one=await call('ph26_create',first)
  assert.equal(one.status,201)
  assert.deepEqual(await call('ph26_create',first),{status:200,id:one.id})
  assert.equal(await count('calendar_series'),1)
  await visible()
  const sky={...a,instanceId:await approve(one.id,a),timezone:q.timezone,
    start:'2027-02-13T23:45:00+03:00',end:'2027-02-14T00:15:00+03:00'}
  await visible(sky)
  const two=await call('ph26_create',{...b,operationId:randomUUID()})
  assert.equal(two.status,201)
  assert.notEqual(two.id,one.id)
  await visible(sky)
  const sea={...b,instanceId:await approve(two.id,b),
    start:'2027-02-14T23:20:00+03:00',end:'2027-02-15T00:00:00+03:00'}
  await visible(sky,sea)
  for(const table of ['calendar_series','ai_operations','ai_visibility'])assert.equal(await count(table),2)
  await s.revoke(grant)
  assert.equal(await count('ai_grants WHERE revoked_at IS NULL'),0)
  for(const title of ['Отказ один','Отказ два']){
    assert.deepEqual(await call('ph26_read',q,true),{status:401})
    assert.deepEqual(await call('ph26_create',{...b,title,operationId:randomUUID()},true),{status:401})
  }
  assert.deepEqual(statuses,[201,200,200,200,201,200,200,401,401,401,401])
  for(const table of ['calendar_series','ai_operations'])assert.equal(await count(table),2)
  console.log('PASS dispatch',statuses.join(','),'visible 0/1/1/2, series 2, operations 2')
}finally{
  credentials=undefined
  try{
    await s.stop()
    for(const table of ['stand_run WHERE enabled=1','web_sessions WHERE revoked_at IS NULL',
      'ai_grants WHERE revoked_at IS NULL','ai_visibility'])assert.equal(await count(table),0)
  }finally{await s.close()}
  console.log('PASS cleanup: disabled, sessions/grants/consents 0, proxy disposed')
}
