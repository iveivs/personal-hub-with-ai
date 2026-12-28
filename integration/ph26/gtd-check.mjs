import assert from 'node:assert/strict'
import {adapter} from './worker.mjs'
const id=crypto.randomUUID(),operationId=crypto.randomUUID(),grant='synthetic'
let calls=0
async function invoke(name,args,data,status=200,inspect,auth=true){
 const before=calls
 const r=await adapter(async(url,options)=>{
  calls++;assert.equal(options.headers.Authorization,'Bearer '+grant)
  assert.equal(options.redirect,'manual');assert.equal(options.credentials,'omit')
  inspect?.(url,options)
  return Response.json(data,{status})
 }).fetch(new Request('https://ph26-bridge.iveivs.chatgpt.site/mcp',{method:'POST',
 headers:auth?{'oai-authenticated-user-id':'fixture'}:{},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:args}})}),{GRANT:grant})
 const m=(await r.json()).result
 return {error:m.isError,value:JSON.parse(m.content[0].text),calls:calls-before}
}
const query={entity:'tasks',dateField:'due',from:'2027-01-02',to:'2027-01-02',urgent:true}
const item={id,tagIds:[],title:'Fixture',notes:'Note',status:'next',prevStatus:null,contextId:null,projectId:null,timeEstimate:null,energy:null,waitingFor:'',due:'2027-01-02',focus:null,urgent:true,createdAt:1,version:2,doneAt:null,deletedAt:null}
const page={entity:'tasks',items:[item],nextCursor:null}
assert.deepEqual((await invoke('ph26_gtd_read',query,page,200,(url,o)=>{assert.ok(url.endsWith('/gtd/read'));assert.deepEqual(JSON.parse(o.body),query)})).value,{status:200,...page})
assert.equal((await invoke('ph26_gtd_read',{...query,sql:'SELECT *'},page)).calls,0)
assert.equal((await invoke('ph26_gtd_read',query,{...page,items:[{...item,token:'bad'}]})).error,true)
assert.equal((await invoke('ph26_gtd_read',query,page,200,undefined,false)).calls,0)
const action={kind:'taskEdit',id,version:2,fields:{due:'2027-01-03'}}
const args={operationId,action},token=crypto.randomUUID()
const preview={kind:'taskEdit',entity:'tasks',id,version:2,before:{title:'Fixture',status:'next',due:'2027-01-02',focus:null},after:{title:'Fixture',status:'next',due:'2027-01-03',focus:null},affectedTasks:1}
const pending={confirmationToken:token,expiresAt:Date.now()+300000,preview}
const p=await invoke('ph26_gtd_change',args,pending,202,(url,o)=>{assert.ok(url.endsWith('/gtd/change'));assert.equal(o.headers['Idempotency-Key'],operationId);assert.deepEqual(JSON.parse(o.body),{action})})
assert.equal(p.value.confirmationRequired,true)
assert.equal((await invoke('ph26_gtd_change',args,{...pending,preview:{...preview,version:999}},202)).error,true)
const receipt={action:'taskEdit',entity:'tasks',id,version:3,relatedId:null,relatedVersion:null}
assert.deepEqual((await invoke('ph26_gtd_change',{...args,confirmationToken:token},receipt,200,(_u,o)=>assert.equal(JSON.parse(o.body).confirmationToken,token))).value,{status:200,...receipt})
assert.equal((await invoke('ph26_gtd_change',{...args,confirmationToken:token},{},409)).error,true)
assert.equal((await invoke('ph26_gtd_change',{operationId,action:{kind:'taskTrash',id,version:2}},{...receipt,action:'taskTrash'})).error,true)
assert.equal((await invoke('ph26_gtd_change',{operationId,action:{kind:'taskCreate',fields:{title:'fixture',tagIds:['x','x']}}},receipt)).calls,0)
console.log('PASS #58 GTD bridge schema, filters, preview, confirm, actual receipts, fail closed')
