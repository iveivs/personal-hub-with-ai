import assert from 'node:assert/strict'
import {adapter} from './worker.mjs'
const id=crypto.randomUUID(),key=crypto.randomUUID(),token=crypto.randomUUID(),grant='synthetic'
let calls=0
async function invoke(name,args,data,status=200){
 const before=calls
 const r=await adapter(async(url,o)=>{calls++;assert.ok(url.includes('/activity/'));assert.equal(o.headers.Authorization,'Bearer '+grant);if(name==='ph26_activity_change')assert.equal(o.headers['Idempotency-Key'],key);return Response.json(data,{status})}).fetch(new Request('https://ph26-bridge.iveivs.chatgpt.site/mcp',{method:'POST',headers:{'oai-authenticated-user-id':'fixture'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:args}})}),{GRANT:grant})
 const m=(await r.json()).result;return {error:m.isError,value:JSON.parse(m.content[0].text),calls:calls-before}
}
const row={id,title:'Synthetic',date:'2027-01-02',type:'drums',minutes:45.5,kcal:null,bpm:null,notes:'',sets:[],time:null,timezone:'Europe/Moscow',muscleGroups:null,distanceKm:null,provenance:null,source:'manual',externalId:null,createdAt:1,version:2,deletedAt:null}
const page={kind:'activities',items:[row],nextCursor:null}
assert.equal((await invoke('ph26_activity_read',{kind:'activities'},page)).error,false)
assert.equal((await invoke('ph26_activity_read',{kind:'activities'},{...page,items:[{...row,minutes:'bad'}]})).error,true)
assert.equal((await invoke('ph26_activity_read',{kind:'activities',sql:'SELECT'},page)).calls,0)
const action={kind:'activityTrash',id,version:2},a={operationId:key,action},preview={kind:action.kind,id,version:2,before:{title:row.title,date:row.date,time:null,timezone:row.timezone,type:row.type,setCount:0},after:null,removedSets:[]}
assert.equal((await invoke('ph26_activity_change',a,{confirmationToken:token,expiresAt:Date.now()+300000,preview},202)).value.confirmationRequired,true)
const receipt={action:'activityTrash',id,version:3}
assert.equal((await invoke('ph26_activity_change',a,receipt)).error,true)
assert.equal((await invoke('ph26_activity_change',{...a,confirmationToken:token},receipt)).error,false)
console.log('PASS #70 activity bridge')
