import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import {synthetic39,bundle} from './build.mjs'
import {onlyRun as run,onlyPin as pin,randomSecret,vault} from './single-run.mjs'
import {digest} from '../../../backend/stand/cloud/build.mjs'
const {Miniflare,convertV4MiniflareOptions:convert=x=>x}=createRequire(new URL('../../../backend/package.json',import.meta.url))('miniflare')
const raw=JSON.stringify({account:'ca6ce0d2a5a1c6b07bc5227cc425375d',run,database:crypto.randomUUID(),subdomain:'ph26-test',
 started:Date.now(),sha:'4fc074fd4561e2ef81f542ba2c225f7dce99c4a4'})
const src=await synthetic39(raw,digest(raw))
assert.ok(!src.includes('PH26_WRAP_KEY')&&src.includes('PH26_SESSIONS'))
assert.ok((await bundle(raw,digest(raw))).includes('PH26_WRAP_KEY'))
const wrong=raw.replace(run,crypto.randomUUID())
await assert.rejects(synthetic39(wrong,digest(wrong)))
const mf=new Miniflare(convert({host:'127.0.0.1',modules:true,script:src,compatibilityDate:'2025-09-01',
 d1Databases:['PH26_SESSIONS'],outboundService:()=>new Response(null,{status:503})}))
try{
 const db=await mf.getD1Database('PH26_SESSIONS')
 await db.prepare(readFileSync(new URL('./session.sql',import.meta.url),'utf8')).run()
 const env={PH26_SESSIONS:db},deadline=Date.now()+60000
 const a=vault(env,run,pin,deadline),b=vault(env,run,pin,deadline)
 const value={until:deadline,secret:randomSecret(),phase:'waiting'}
 const rev=await a.save(value)
 assert.ok((await b.load()).secret===value.secret)
 await assert.rejects(a.save({...value,until:Date.now()-1},rev))
 await assert.rejects(vault(env,run,pin,deadline-1).load())
 assert.throws(()=>vault(env,run,pin,deadline+1800000))
 const pair={access:randomSecret(),bearer:randomSecret()}
 assert.ok(await b.save({...value,pair,phase:'ready'},rev))
 assert.ok((await a.load()).pair.access===pair.access)
 await b.close()
 assert.equal(await db.prepare('SELECT COUNT(box) AS n FROM ph26_session').first('n'),0)
 assert.equal(await a.save(value,rev),undefined)
 assert.equal(await a.save(value),undefined)
 console.log('PASS single test binding, isolation, expiry, purge, no resurrection')
}finally{await mf.dispose()}
