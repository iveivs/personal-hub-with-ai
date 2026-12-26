import assert from 'node:assert/strict'
import {privatePage} from './show.mjs'
process.env.CODESPACES='true'
process.env.CODESPACE_NAME='owner-test'
const origin='https://owner-test-8371.app.github.dev',local='http://127.0.0.1:8371'
const pair={access:'synthetic-access',bearer:'synthetic-bearer',operator:'excluded'}
let visibility='private'
const ports=async()=>[{sourcePort:8371,visibility,browseUrl:origin}]
const prepare=()=>privatePage(Date.now()+5000,ports)
for(visibility of ['public','org',undefined])await assert.rejects(prepare())
visibility='private'
await assert.rejects(privatePage(Date.now()+5000,async()=>{throw Error()}))
const post=(nonce,source=origin)=>fetch(local+'/show',{method:'POST',
 headers:{Origin:source,'X-PH-Origin':origin,'Sec-Fetch-Site':'same-origin','X-PH-Show':nonce}})
async function open(){
 const display=await prepare()
 const done=display(pair)
 done.catch(()=>{})
 await new Promise(resolve=>setImmediate(resolve))
 const r=await fetch(local+'/')
 assert.equal(r.headers.get('cache-control'),'no-store')
 assert.equal(r.headers.get('access-control-allow-origin'),null)
 assert.match(r.headers.get('content-security-policy'),/frame-ancestors 'none'/)
 const html=await r.text()
 assert.doesNotMatch(html,/X-Expires|Date.now/)
 assert.match(html,/const budget=[0-9]+/)
 assert.ok(!html.includes(pair.access)&&!html.includes(pair.bearer))
 return {display,done,nonce:html.match(/script nonce="([a-f0-9]+)"/)[1]}
}
{
 const {display,done,nonce}=await open()
 for(const [response,code] of [
  [await post(nonce,'https://foreign.invalid'),'ORIGIN'],
  [await post('bad'),'CSRF'],
  [await fetch(local+'/show',{method:'POST',headers:{Origin:origin,'X-PH-Origin':origin,'X-PH-Show':nonce}}),'SITE']
 ]){
  assert.equal(response.status,403)
  assert.equal(response.headers.get('x-ph-stage'),code)
 }
 const r=await post(nonce)
 assert.equal(r.headers.get('cache-control'),'no-store')
 assert.ok(await r.text()===JSON.stringify({access:pair.access,bearer:pair.bearer}))
 await done
 await assert.rejects(display(pair))
 await assert.rejects(post(nonce))
}
{
 const {nonce,done}=await open()
 visibility='public'
 const denied=await post(nonce)
 assert.equal(denied.status,403)
 assert.equal(denied.headers.get('x-ph-stage'),'PRIVATE')
 await assert.rejects(done)
 visibility='private'
}
const timeout=await privatePage(Date.now()+100,ports)
await assert.rejects(timeout(pair))
await assert.rejects(fetch(local+'/'))
const {issueForOwner}=await import('./show.mjs')
let issues=0,stops=0,disables=0
const s={async issue(){issues++;throw Error()},async stop(){stops++}}
const control={async disable(){disables++}}
visibility='org'
await assert.rejects(issueForOwner(s,control,Date.now()+5000,ports))
assert.equal(issues,0)
visibility='private'
await assert.rejects(issueForOwner(s,control,Date.now()+5000,ports))
assert.deepEqual([issues,stops,disables],[1,1,1])

{
 const {nonce,done}=await open()
 const headers={Host:'localhost:8371',Origin:'http://localhost:8371','X-PH-Origin':origin,
  'Sec-Fetch-Site':'same-origin','X-PH-Show':nonce}
 const viaTunnel=extra=>fetch('http://localhost:8371'+'/show',{method:'POST',headers:{...headers,...extra}})
 for(const bad of [{Origin:'http://localhost:8372'},{Origin:'null'},{Origin:''},{Origin:'https://foreign.invalid'},
  {'X-PH-Origin':''},{'X-PH-Origin':origin+'.invalid'},{'Sec-Fetch-Site':'cross-site'},
  {'X-PH-Show':'bad'}])assert.equal((await viaTunnel(bad)).status,403)
 assert.equal((await post(nonce,headers.Origin)).status,403)
 assert.equal((await viaTunnel({})).status,200)
 await done
 await assert.rejects(viaTunnel({}))
}
console.log('PASS private display, tunnel origin and shutdown')
