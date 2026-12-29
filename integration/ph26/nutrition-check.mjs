import assert from 'node:assert/strict'
import {adapter} from './worker.mjs'
const id=crypto.randomUUID(),key=crypto.randomUUID(),token=crypto.randomUUID(),grant='synthetic'
let calls=0
async function invoke(name,args,data,status=200){
 const before=calls
 const r=await adapter(async(url,o)=>{calls++;assert.ok(url.includes('/nutrition/'));assert.equal(o.headers.Authorization,'Bearer '+grant);if(name==='ph26_nutrition_change')assert.equal(o.headers['Idempotency-Key'],key);return Response.json(data,{status})}).fetch(new Request('https://ph26-bridge.iveivs.chatgpt.site/mcp',{method:'POST',headers:{'oai-authenticated-user-id':'fixture'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:args}})}),{GRANT:grant})
 const m=(await r.json()).result;return {error:m.isError,value:JSON.parse(m.content[0].text),calls:calls-before}
}
const row={id,title:'Synthetic',date:'2027-01-02',time:null,meal:null,grams:150,kcal:150.5,protein:null,fat:0,carbs:null,source:'manual',notes:'',mealNo:1,timezone:'Europe/Moscow',details:null,createdAt:1,version:2,deletedAt:null}
const page={kind:'positions',items:[row],nextCursor:null}
assert.equal((await invoke('ph26_nutrition_read',{kind:'positions'},page)).error,false)
assert.equal((await invoke('ph26_nutrition_read',{kind:'positions'},{...page,items:[{...row,kcal:'bad'}]})).error,true)
assert.equal((await invoke('ph26_nutrition_read',{kind:'positions',sql:'SELECT'},page)).calls,0)
const action={kind:'positionTrash',id,version:2},a={operationId:key,action},preview={kind:action.kind,id,version:2,before:{title:row.title,date:row.date,time:null,timezone:row.timezone,mealNo:1},after:null}
assert.equal((await invoke('ph26_nutrition_change',a,{confirmationToken:token,expiresAt:Date.now()+300000,preview},202)).value.confirmationRequired,true)
const receipt={action:'positionTrash',id,version:3}
assert.equal((await invoke('ph26_nutrition_change',a,receipt)).error,true)
assert.equal((await invoke('ph26_nutrition_change',{...a,confirmationToken:token},receipt)).error,false)
console.log('PASS #69 nutrition bridge')
