import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {execFileSync} from 'node:child_process'
import {compile,digest,registry} from './build.mjs'
import {control} from './control.mjs'
const data={account:crypto.randomUUID().replaceAll('-',''),run:crypto.randomUUID(),database:crypto.randomUUID(),
 subdomain:'synthetic',started:Date.now()-1000,sha:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim()}
const raw=JSON.stringify(data),approval=digest(raw),r=registry(raw,approval)
const {code,config}=compile(raw,approval)
assert.equal(config.d1_databases[0].database_id,r.database)
assert.ok(!code.includes('api.cloudflare.com'))
assert.throws(()=>compile(raw+' ',approval))
for(const patch of [{database:'0f93565d-12db-4ae8-862f-dae5427f0d5f'},{account:''},{subdomain:'a/b'},{started:Date.now()-1800001}]){
 const bad=JSON.stringify({...data,...patch})
 assert.throws(()=>compile(bad,digest(bad)))
}
const sql=new DatabaseSync(':memory:')
let present=false,enabled=false,removed=false,wrong=false,stuck=false,offline=false
const mutations=[]
const created=new Date().toISOString()
const script='/workers/scripts/'+r.name,db='/d1/database/'+r.database
async function simulate(url,{method,body,redirect}){
 const prefix='https://api.cloudflare.com/client/v4/accounts/'+r.account
 assert.ok(url.startsWith(prefix+'/'))
 assert.equal(redirect,'error')
 const path=url.slice(prefix.length)
 if(method!=='GET')mutations.push(method+' '+path)
 let result={},result_info
 if(path==='/workers/subdomain')result={subdomain:r.subdomain}
 else if(path==='/workers/scripts')result=present?[{id:r.name,created_on:created}]:[]
 else if(path===db&&method==='GET')result={name:r.name,uuid:wrong?'foreign':r.database,created_at:created}
 else if(path===db+'/query'){
  const q=JSON.parse(body)
  result=[{success:true,results:sql.prepare(q.sql).all(...q.params)}]
 }else if(path===script+'/settings')result={bindings:[{name:'DB',type:'d1',id:wrong?'foreign':r.database},
  {name:'run',text:r.run},{name:'APP_ORIGIN',text:r.origin}]}
 else if(path===script+'/subdomain'){
  if(method==='POST'&&!stuck)enabled=JSON.parse(body).enabled
  result={enabled,previews_enabled:false}
 }else if(path===script&&method==='DELETE')present=false
 else if(path===db&&method==='DELETE')removed=true
 else if(path==='/d1/database?per_page=100&page=1'&&removed){result=[];result_info={total_count:0}}
 else assert.fail('unexpected management request')
 return Response.json({success:true,result,result_info})
}
const tools=control(raw,approval,crypto.randomUUID(),simulate)
const worker=(await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'))).default
const DB={prepare(q){
 const stmt=sql.prepare(q)
 let args=[]
 return {bind(...values){args=values;return this},all(){return {results:stmt.all(...args)}},first(){return stmt.get(...args)},run(){return stmt.run(...args)}}
}}
const env={...config.vars,DB}
async function send(req){
 if(offline)throw Error('offline')
 return worker.fetch(req,env)
}
wrong=true
await assert.rejects(tools.initialize(send))
assert.equal(mutations.length,0)
wrong=false
const s=await tools.initialize(send)
Object.assign(env,{operatorHash:s.operatorHash,bridgeHash:s.bridgeHash})
present=enabled=true
const request=url=>worker.fetch(new Request(url+'/api/v1/ai/calendar/events'),env)
assert.equal((await request('https://foreign.invalid')).status,403)
const key=crypto.getRandomValues(new Uint8Array(32))
const headers={'Content-Type':'application/json','X-PH-Request':Buffer.from(key).toString('base64url')}
const pair=(op,extra={})=>send(new Request(r.origin+'/pair/'+op,{method:'POST',headers:{...headers,...extra},body:JSON.stringify({run:r.run})}))
const start=await pair('start')
assert.equal(start.status,201)
assert.ok(await s.approve((await start.json()).code))
const claim=await pair('claim')
assert.equal(claim.status,200)
const {access,bearer}=await claim.json()
assert.equal((await pair('ack',{'X-PH31-Access':access,Authorization:'Bearer '+bearer})).status,200)
const id=await s.activate('revision','revision')
await s.revoke(id)
offline=true
await assert.rejects(s.inspect(crypto.randomUUID()),/offline/)
wrong=true
const count=mutations.length
await assert.rejects(tools.disable())
await assert.rejects(tools.cleanup())
assert.equal(mutations.length,count)
wrong=false
stuck=true
await assert.rejects(tools.disable())
stuck=false
assert.equal(await tools.disable(),'disabled')
assert.equal(enabled,false)
await s.stop()
assert.equal(await tools.cleanup(),'removed')
assert.ok(!present&&removed)
sql.close()
console.log('PASS pinned build, synthetic control, offline Worker, wrong resource, readback and cleanup')
