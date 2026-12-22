import assert from "node:assert/strict"
import mock from "./mock.mjs"
import probe from "./probe.mjs"
const env={FIXTURE_KEY:crypto.randomUUID(),MOCK_ACCESS:crypto.randomUUID()}
let calls=0
globalThis.fetch=async (url,options)=>{
 calls++
 assert.equal(options.redirect,"manual")
 assert.equal(options.method,"GET")
 assert.equal(new URL(url).origin,"https://ph23-mock.iveivs.chatgpt.site")
 assert.equal(options.headers["OAI-Sites-Authorization"],"Bearer "+env.MOCK_ACCESS)
 return Promise.race([mock.fetch(new Request(url,options),env),new Promise((_,reject)=>options.signal.addEventListener("abort",()=>reject(Error("abort"))))])
}
async function run(identity, secrets=env,args={}){
 const req=new Request("https://local.invalid/mcp",{method:"POST",headers:identity?{"oai-authenticated-user-id":"synthetic"}:{},body:JSON.stringify({jsonrpc:"2.0",method:"tools/call",id:1,params:{name:"ph23_transport",arguments:args}})})
 const {result}=await (await probe.fetch(req,secrets)).json()
 for(const key of [...Object.values(env),"PRIVATE_CANARY","synthetic"])assert(!JSON.stringify(result).includes(key))
 return JSON.parse(result.content[0].text)
}
assert.equal(await run(false),"identity")
assert.equal(await run(true,{}),"secret")
assert.equal(await run(true,env,{url:"https://invalid.invalid"}),"invalid")
assert.equal(calls,0)
const {codes}=await run(true)
assert.deepEqual(codes,["ok","401","401","401","401","403","redirect","timeout","large","503","json","blocked","blocked","blocked"])
assert.equal(calls,11)
console.log("PASS",codes)
