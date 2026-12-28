import assert from 'node:assert/strict'
import {adapter} from './worker.mjs'
const id=crypto.randomUUID(),key=crypto.randomUUID(),token=crypto.randomUUID(),grant='synthetic'
let calls=0
async function invoke(name,args,data,status=200){
 const before=calls
 const r=await adapter(async(url,o)=>{calls++;assert.ok(url.includes('/sleep/'));assert.equal(o.headers.Authorization,'Bearer '+grant);if(name==='ph26_sleep_change')assert.equal(o.headers['Idempotency-Key'],key);return Response.json(data,{status})}).fetch(new Request('https://ph26-bridge.iveivs.chatgpt.site/mcp',{method:'POST',headers:{'oai-authenticated-user-id':'fixture'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:args}})}),{GRANT:grant})
 const m=(await r.json()).result;return {error:m.isError,value:JSON.parse(m.content[0].text),calls:calls-before}
}
const p={id,type:'night',day:'2027-01-02',start:null,end:null,startMs:null,endMs:null,timezone:'Europe/Moscow',durationMinutes:420,awakeMinutes:null,approximate:true,quality:null,notes:'',createdAt:1,version:2,deletedAt:null}
const page={kind:'periods',items:[p],nextCursor:null}
assert.equal((await invoke('ph26_sleep_read',{kind:'periods'},page)).error,false)
assert.equal((await invoke('ph26_sleep_read',{kind:'periods'},{...page,items:[{...p,start:'2027-01-02T02:00'}]})).error,true)
assert.equal((await invoke('ph26_sleep_read',{kind:'periods',sql:'SELECT'},page)).calls,0)
const stats={period:'day',anchor:p.day,summary:{from:p.day,to:p.day,count:1,averageMinutes:420,ratingCount:0,averageRating:null,goalMinutes:null,averageGoalDeviationMinutes:null,approximateDays:1},days:[{day:p.day,totalMinutes:420,rating:null,approximate:true,goalDeviationMinutes:null,knownTimes:[]}],nextCursor:null}
assert.equal((await invoke('ph26_sleep_stats',{period:'day',anchor:p.day},stats)).error,false)
const action={kind:'periodTrash',id,version:2},a={operationId:key,action},preview={kind:action.kind,id,version:2,before:{type:'night',day:p.day,start:null,end:null,timezone:p.timezone,minutes:420,approximate:true,awakeMinutes:null},after:null}
assert.equal((await invoke('ph26_sleep_change',a,{confirmationToken:token,expiresAt:Date.now()+300000,preview},202)).value.confirmationRequired,true)
const receipt={action:'periodTrash',id,version:3}
assert.equal((await invoke('ph26_sleep_change',a,receipt)).error,true)
assert.equal((await invoke('ph26_sleep_change',{...a,confirmationToken:token},receipt)).error,false)
assert.equal((await invoke('ph26_sleep_change',a,{},409)).error,true)
console.log('PASS #64 sleep MCP schemas, stats, unknown times and confirmed receipt')
