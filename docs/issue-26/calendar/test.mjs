import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {createHash,randomBytes} from 'node:crypto'
import {readFileSync} from 'node:fs'
import bridge from './bridge.mjs'
import vault from './vault.mjs'
const db=new DatabaseSync(':memory:')
db.exec(readFileSync(new URL('../single-owner/fixture.sql',import.meta.url),'utf8'))
const key=randomBytes(32).toString('base64url')
const env={DB:{prepare:sql=>({first:()=>db.prepare(sql).get()})},
 CALENDAR_HASH:createHash('sha256').update(key).digest('hex')}
const request=(path,opts={})=>new Request("https://test.invalid"+path,opts)
globalThis.fetch=(url,opts)=>{
 assert.equal(opts.method,"GET")
 const u=new URL(url)
 assert.equal(u.searchParams.get('timezone'),'Europe/Moscow')
 return vault.fetch(request(u.pathname+u.search,opts),env)
}
async function call(name="ph26_read",args={}){
 const r=await bridge.fetch(request('/mcp',{method:'POST',headers:{'oai-authenticated-user-id':'synthetic'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:args}})}),{CALENDAR_KEY:key,VAULT_ACCESS:"mock"})
 return JSON.parse((await r.json()).result.content[0].text)
}
assert.equal(await call("ph26_create"),"invalid")
assert.equal(await call("ph26_read",{owner:"other"}),"invalid")
const result=await call()
const expected=[
 ["A","2027-01-09T23:45:00+03:00","2027-01-10T00:15:00+03:00"],
 ["B","2027-01-10","2027-01-10"],
 ["C","2027-01-10T00:00:00+03:00","2027-01-10T00:30:00+03:00"],
 ["D","2027-01-10T23:30:00+03:00","2027-01-11T00:00:00+03:00"]]
assert.deepEqual(result,{items:expected.map(([instanceId,start,end])=>({instanceId,title:"Тест "+instanceId,allDay:instanceId==="B",start,end,timezone:"Europe/Moscow"})),visibility:'opt-in',partial:false,nextCursor:null})
assert.equal((await vault.fetch(request('/revoke',{method:"POST",headers:{authorization:"Bearer "+key}}),env)).status,403)
assert.equal((await vault.fetch(request('/revoke',{method:"POST",headers:{origin:"https://test.invalid","sec-fetch-site":"same-origin","oai-authenticated-user-id":"synthetic"}}),env)).status,200)
assert.deepEqual(await call(),{status:401})
assert.deepEqual(db.prepare("SELECT outcome FROM audit ORDER BY seq").all().map(x=>x.outcome),['allowed','disabled','denied'])
db.exec("DROP TABLE audit")
assert.deepEqual(await call(),{status:503})
console.log("PASS",JSON.stringify(result))
