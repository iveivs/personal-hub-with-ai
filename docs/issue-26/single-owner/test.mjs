import {DatabaseSync} from "node:sqlite"
import {readFileSync} from "node:fs"
import {createHash,randomBytes} from "node:crypto"
import assert from "node:assert/strict"
import vault from "./vault.mjs"
import bridge from "./bridge.mjs"
const db=new DatabaseSync(":memory:")
db.exec(readFileSync(new URL("./fixture.sql",import.meta.url),"utf8"))
db.exec("INSERT INTO records VALUES('other','chat26','JADE')")
const DB={
 prepare(sql){return {bind(...args){return {run:()=>({results:db.prepare(sql).all(...args)})}}}},
 batch(q){db.exec("BEGIN")
 try{const rows=q.map(s=>s.run());db.exec("COMMIT");return rows}
 catch(e){db.exec("ROLLBACK");throw e}}
}
const key=randomBytes(32).toString("base64url")
const cfg={DB,RIGHTS:"read,create",EXPIRES:"2030-01-01",ENABLED:"yes",ADAPTER_HASH:createHash("sha256").update(key).digest("hex")}
let calls=0
globalThis.fetch=(url,options)=>{
 calls++
 const req=new Request(url,options)
 assert(!req.headers.has("oai-authenticated-user-id"))
 req.headers.delete("OAI-Sites-Authorization")
 return vault.fetch(req,cfg)
}
async function run(args,uid="synthetic",secret=key){
 const req=new Request("https://test.invalid/mcp",{method:"POST",headers:{"oai-authenticated-user-id":uid},body:JSON.stringify({jsonrpc:"2.0",id:1,method:"tools/call",params:{name:args?"ph26_create":"ph26_read",arguments:args||{}}})})
 const {result}=await (await bridge.fetch(req,{FIXTURE_KEY:secret,VAULT_ACCESS:"dummy"})).json()
 assert(!JSON.stringify(result).includes(key))
 return JSON.parse(result.content[0].text)
}
const item={op:"chat26",marker:"ORBIT"}
assert.equal(await run(null,""),"denied")
assert.equal(await run({...item,owner:"other"}),"invalid")
assert.equal(calls,0)
assert.deepEqual(await run(),[])
assert.equal((await run(item)).result,"created")
assert.equal((await run(item)).result,"replay")
assert.equal((await run({...item,marker:"LIME"})).status,409)
assert.deepEqual(await run(),[item])
cfg.RIGHTS="read"
assert.equal((await run(item)).status,403)
cfg.RIGHTS="create"
assert.equal((await run()).status,403)
cfg.RIGHTS="read,create"
const hash=cfg.ADAPTER_HASH
cfg.ADAPTER_HASH="revoked"
for(const args of [null,item])assert.equal((await run(args)).status,401)
cfg.ADAPTER_HASH=hash
cfg.ENABLED="no"
assert.equal((await run()).status,503)
cfg.ENABLED="yes"
cfg.EXPIRES="2000-01-01"
assert.equal((await run()).status,401)
cfg.EXPIRES="2030-01-01"
assert.deepEqual(await run(null,"other-viewer"),[item]) // limitation if shared
db.exec("DROP TABLE audit")
assert.equal((await run({op:"dot26",marker:"LIME"})).status,503)
assert.equal(db.prepare("SELECT count(*) n FROM records WHERE owner='synthetic-26'").get().n,1)
console.log("PASS; foreign viewer with granted Site access shares adapter rights")
