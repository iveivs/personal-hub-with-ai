// Run from a clean checkout with #34. Only process-local requests and temporary D1.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {createRequire} from 'node:module'
import {fileURLToPath} from 'node:url'
import {compile,registry,digest} from '../../../backend/stand/cloud/build.mjs'
import {provision} from '../../../backend/stand/operator.mjs'
import {bundle} from './build.mjs'
import {handoff} from './handoff.mjs'
import {applied} from './revision.mjs'
import {slot} from './pair.mjs'
const backend=new URL('../../../backend/',import.meta.url)
const {getPlatformProxy}=createRequire(new URL('package.json',backend))('wrangler')
const project='appgprj_6b2a718306a08191bc87ef5b2bee6b57'
const load=async code=>(await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'))).default
const uuid=()=>crypto.randomUUID()

function mockSites(loseAck){
  let pending,active,revision=1
  const metadata=()=>({project_id:project,revision,entries:pending?[{key:slot,is_secret:true,value:null}]:[]})
  async function update(input){
    assert.ok(input.project_id===project)
    if(input.remove){
      assert.deepEqual(input.remove,[slot])
      pending=undefined
    }else{
      const [v]=input.set_values
      assert.ok(!pending&&input.set_values.length===1&&v.key===slot&&v.is_secret===true)
      pending=v.value
    }
    revision++
    if(loseAck&&pending)throw Error('ack lost')
    return metadata()
  }
  function publish(previous,requested,present){
    const expected={project,version:uuid(),deployment:uuid(),revision:requested,previous,present}
    const status={project_id:project,id:expected.deployment,version_id:expected.version,
      type:'publish',status:'succeeded',publication_stage:'ready',env_set_revision:revision}
    assert.equal(applied(expected,metadata(),{...status,env_set_revision:previous}),false)
    assert.equal(applied(expected,metadata(),{...status,version_id:uuid()}),false)
    assert.ok(applied(expected,metadata(),status))
    active=pending
  }
  return {update,publish,metadata,invoke:(bridge,request)=>bridge.fetch(request,{[slot]:active})}
}
async function run(loseAck){
  const raw=JSON.stringify({run:uuid(),database:uuid(),account:uuid().replaceAll('-',''),subdomain:'synthetic',
    started:Date.now(),sha:execFileSync('git',['rev-parse','HEAD'],{cwd:backend,encoding:'utf8'}).trim()})
  const approval=digest(raw) // Only synthetic inputs. Real approval must be independent.
  const r=registry(raw,approval)
  const worker=await load(compile(raw,approval).code)
  const bridge=await load(await bundle(raw,approval))
  const sites=mockSites(loseAck)
  const h=handoff(sites.update)
  const proxy=await getPlatformProxy({configPath:fileURLToPath(new URL('stand/local.json',backend)),persist:false})
  const DB=proxy.env.DB
  let s,calls=0
  const native=globalThis.fetch
  try{
    s=await provision(DB,{...r,dispose:async()=>{},send:(req,env)=>worker.fetch(req,env)})
    globalThis.fetch=async (target,options)=>{
      const req=new Request(target,options)
      assert.ok(target===r.origin+'/api/v1/ai/calendar/events?from=2027-02-14&to=2027-02-15&timezone=UTC')
      assert.deepEqual([...req.headers.keys()],['authorization','x-ph31-access'])
      calls++
      const result=await worker.fetch(req,s.env)
      Object.defineProperty(result,'url',{value:target})
      return result
    }
    async function probe(){
      const request=new Request('https://bridge.invalid/mcp',{method:'POST',
        headers:{'oai-authenticated-user-id':'synthetic'},body:JSON.stringify({jsonrpc:'2.0',id:1,
          method:'tools/call',params:{name:'ph26_read',arguments:{from:'2027-02-14',to:'2027-02-15',timezone:'UTC'}}})})
      const {result}=await (await sites.invoke(bridge,request)).json()
      const body=JSON.parse(result.content[0].text)
      assert.ok(result.isError?Object.keys(body).join()==='status':
        Object.keys(body).sort().join()==='items,nextCursor,partial,visibility'&&body.items.length===0)
      return result.isError?body.status:200
    }
    const before=sites.metadata().revision
    let revision
    const issue=()=>s.issue(async pair=>{revision=await h.deliver(pair)})
    if(loseAck){
      await assert.rejects(issue(),/delivery unconfirmed/)
      await s.stop() // issuance already committed, ID never returned
      assert.equal(sites.metadata().entries.length,0)
      assert.equal(await probe(),503)
      assert.equal(calls,0)
    }else{
      const id=await issue()
      assert.equal(await probe(),503)
      assert.equal(calls,0)
      sites.publish(before,revision,true)
      assert.equal(await probe(),200)
      await s.revoke(id)
      assert.equal(await probe(),401)
      const removal=await h.clear()
      assert.equal(await probe(),401) // staged removal is not runtime removal
      sites.publish(revision,removal,false)
      assert.equal(await probe(),503)
      assert.equal(calls,3)
    }
    assert.equal(await DB.prepare('SELECT count(*) n FROM ai_grants WHERE revoked_at IS NULL').first('n'),0)
  }finally{
    globalThis.fetch=native
    try{if(s)await s.close()}finally{await proxy.dispose()}
  }
}
try{
  await run(false)
  console.log('PASS staged 503, published 200, revoked 401, pending removal 401, removed 503')
  await run(true)
  console.log('PASS lost acknowledgment: no dispatch, slot removed, grant revoked without returned ID')
}catch{
  console.error('Delivery test failed; sensitive diagnostics suppressed')
  process.exitCode=1
}
