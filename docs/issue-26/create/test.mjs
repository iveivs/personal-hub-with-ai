import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {createHash,randomBytes} from 'node:crypto'
import {readFileSync} from 'node:fs'
import bridge from './bridge.mjs'
import vault from './vault.mjs'
const db=new DatabaseSync(':memory:')
db.exec(readFileSync(new URL('../single-owner/fixture.sql',import.meta.url),'utf8'))
const key=randomBytes(32).toString('base64url')
const env={DB:{prepare:sql=>({first:()=>db.prepare(sql).get(),all:()=>({results:db.prepare(sql).all()})})},
 PILOT_HASH:createHash('sha256').update(key).digest('hex')}
const request=(path,opts={})=>new Request("https://test.invalid"+path,opts)
globalThis.fetch=(url,opts)=>{

 const u=new URL(url)
 if(opts.method==='GET')assert.equal(u.searchParams.get('timezone'),'Europe/Moscow')
 return vault.fetch(request(u.pathname+u.search,opts),env)
}
async function call(name="ph26_read",args={}){
 const r=await bridge.fetch(request('/mcp',{method:'POST',headers:{'oai-authenticated-user-id':'synthetic'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:args}})}),{PILOT_KEY:key,VAULT_ACCESS:"mock"})
 return JSON.parse((await r.json()).result.content[0].text)
}

const create=(op="chat26",code="SKY")=>call("ph26_create",{op,code})
const count=()=>db.prepare("SELECT count(*) n FROM audit WHERE outcome='created'").get().n
assert.deepEqual(await call(),{items:[]})
assert.equal(await call("ph26_create",{op:"chat26",code:"SKY",owner:"x"}),"invalid")
assert.equal(await call("ph26_delete"),"invalid")
const hash=env.PILOT_HASH
env.READ_HASH=hash
delete env.PILOT_HASH
assert.deepEqual(await call(),{items:[]})
assert.deepEqual(await create(),{status:403})
assert.equal(count(),0)
env.PILOT_HASH=hash
delete env.READ_HASH
db.exec("CREATE TRIGGER fail BEFORE INSERT ON audit BEGIN SELECT RAISE(ABORT,'fail'); END")
assert.deepEqual(await create(),{status:503})
assert.equal(count(),0)
db.exec("DROP TRIGGER fail")
const both=await Promise.all([create(),create()])
assert.deepEqual(both.map(x=>x.result).sort(),["created","replay"])
assert.deepEqual(await create("chat26","SEA"),{status:409})
assert.equal(count(),1)
assert.equal((await create("dot26","SEA")).result,"created")
const items=(await call()).items
assert.deepEqual(items.map(e=>[e.start,e.end,e.timezone]),["10:00/10:30","16:00/16:45"].map(pair=>[...pair.split("/").map(t=>"2027-01-10T"+t+":00+03:00"),"Europe/Moscow"]))
assert.equal((await vault.fetch(request('/revoke',{method:"POST",headers:{origin:"https://test.invalid","sec-fetch-site":"same-origin","oai-authenticated-user-id":"synthetic"}}),env)).status,200)
assert.deepEqual(await create(),{status:401})
assert.deepEqual(await create("dot26","SEA"),{status:401})
assert.deepEqual(await call(),{status:401})
assert.equal(count(),2)
console.log("PASS",items)

