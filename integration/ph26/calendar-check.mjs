import assert from 'node:assert/strict'
import {adapter} from './worker.mjs'
const id=crypto.randomUUID(),operationId=crypto.randomUUID(),grant='synthetic'
const read={from:'2027-01-01',to:'2027-01-02',timezone:'UTC'}
const draft={title:'fixture',notes:'fixture note',allDay:false,start:'2027-01-01T14:00',end:'2027-01-01T15:00',timezone:'UTC',recurrence:{frequency:'daily',count:2,until:null}}
const item={seriesId:id,version:1,ordinal:0,...draft,seriesDraft:draft,displayTimezone:'UTC',displayStart:'2027-01-01T14:00:00+00:00',displayEnd:'2027-01-01T15:00:00+00:00'}
let calls=0
async function invoke(name,args,result,inspect,status=200,auth=true){
 const before=calls
 const r=await adapter(async(url,options)=>{
  calls++;assert.equal(options.headers.Authorization,'Bearer '+grant)
  assert.equal(options.redirect,'manual');assert.equal(options.credentials,'omit')
  inspect?.(url,options)
  return Response.json(result,{status})
 }).fetch(new Request('https://ph26-bridge.iveivs.chatgpt.site/mcp',{method:'POST',
 headers:auth?{'oai-authenticated-user-id':'fixture'}:{},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:args}})}),{GRANT:grant})
 const m=(await r.json()).result
 return {error:m.isError,value:JSON.parse(m.content[0].text),calls:calls-before}
}
const page={items:[item],visibility:'all',partial:false,nextCursor:null}
assert.deepEqual((await invoke('ph26_read',read,page)).value,{...page,scheduleComplete:true})
assert.equal((await invoke('ph26_read',read,{...page,visibility:'opt-in'})).error,true)
assert.equal((await invoke('ph26_read',read,{items:[],visibility:'all',partial:true,nextCursor:id+'.3660001.'+'a'.repeat(64)})).value.scheduleComplete,false)
assert.equal((await invoke('ph26_create',{...draft,operationId},{id},(_url,o)=>assert.deepEqual(JSON.parse(o.body),{title:draft.title,allDay:false,start:draft.start,end:draft.end,timezone:'UTC',notes:draft.notes,recurrence:draft.recurrence}),201)).value.id,id)
const edit={operationId,seriesId:id,version:1,ordinal:0,scope:'one',kind:'edit',draft}
const receipt={id,version:2,nextId:null,nextVersion:null}
assert.deepEqual((await invoke('ph26_change',edit,receipt,(url,o)=>{assert.ok(url.endsWith('/'+id+'/change'));assert.equal(o.headers['Idempotency-Key'],operationId);assert.equal(JSON.parse(o.body).kind,'edit')})).value,{status:200,...receipt})
const {draft:_,...base}=edit
const trash={...base,kind:'trash'}
const confirmationToken=crypto.randomUUID()
const {notes,recurrence,...fields}=draft
const preview={kind:'trash',scope:trash.scope,seriesId:id,version:trash.version,ordinal:trash.ordinal,before:fields,after:null,seriesBefore:{...fields,recurrence},seriesAfter:null}
const pending={confirmationToken,expiresAt:Date.now()+300000,preview}
const proposal=await invoke('ph26_change',trash,pending,(_url,o)=>assert.ok(!('confirmationToken' in JSON.parse(o.body))),202)
assert.equal(proposal.error,false)
assert.equal(proposal.value.confirmationRequired,true)
assert.equal(proposal.value.status,202)
assert.equal(proposal.value.preview.before.start,draft.start)
assert.equal((await invoke('ph26_change',trash,receipt)).error,true)
assert.equal((await invoke('ph26_change',{...trash,confirm:true},receipt)).calls,0)
assert.equal((await invoke('ph26_change',trash,{...pending,preview:{...preview,version:999}},undefined,202)).error,true)
assert.equal((await invoke('ph26_change',{...trash,confirmationToken},receipt,(_url,o)=>assert.equal(JSON.parse(o.body).confirmationToken,confirmationToken))).error,false)
const move={...edit,draft:{...draft,start:'2027-01-01T16:00',end:'2027-01-01T17:00'}}
const movedFields={...fields,start:move.draft.start,end:move.draft.end}
const movePreview={...pending,preview:{...preview,kind:'edit',after:movedFields,seriesAfter:{...fields,recurrence}}}
assert.equal((await invoke('ph26_change',move,movePreview,undefined,202)).value.confirmationRequired,true)
assert.equal((await invoke('ph26_change',{...move,confirmationToken},receipt)).error,false)
assert.equal((await invoke('ph26_change',{...move,confirmationToken},movePreview,undefined,202)).error,true)
assert.equal((await invoke('ph26_change',{...base,kind:'restore'},receipt)).error,false)
assert.equal((await invoke('ph26_change',edit,{},undefined,409)).value.status,409)
assert.equal((await invoke('ph26_change',edit,receipt,undefined,200,false)).calls,0)
console.log('PASS #54 bridge read/create/change, strict result, preview and confirmed move/trash')
