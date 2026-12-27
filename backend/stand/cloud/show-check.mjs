import assert from 'node:assert/strict'
import {privatePage} from './show.mjs'
process.env.CODESPACES='true'
process.env.CODESPACE_NAME='owner-test'
const origin='https://owner-test-8371.app.github.dev',local='http://127.0.0.1:8371'
const pair={stand:'https://test.example.workers.dev',bridge:'PH26',approve:async code=>code==='ABCDEFGH'}
let visibility='private'
const ports=async()=>[{sourcePort:8371,visibility,browseUrl:origin}]
const prepare=()=>privatePage(Date.now()+5000,ports)
for(visibility of ['public','org',undefined])await assert.rejects(prepare())
visibility='private'
await assert.rejects(privatePage(Date.now()+5000,async()=>{throw Error()}))
const post=(nonce,source=origin,body='ABCDEFGH')=>fetch(local+'/show',{method:'POST',body,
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
 assert.ok(html.includes(pair.stand)&&html.includes(pair.bridge))
 assert.doesNotMatch(html,/bearer|access/i)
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
 assert.equal((await post(nonce,origin,'WRONG')).status,422)
 const r=await post(nonce)
 assert.equal(r.headers.get('cache-control'),'no-store')
 assert.equal(r.status,204);assert.equal(await r.text(),'')
 await done
 await assert.rejects(display(pair))
 await assert.rejects(post(nonce))
}
{
 const {nonce,done}=await open()
 visibility='public'
 const denied=await post(nonce)
 assert.equal(denied.status,409)

 await assert.rejects(done)
 visibility='private'
}
const timeout=await privatePage(Date.now()+100,ports)
await assert.rejects(timeout(pair))
await assert.rejects(fetch(local+'/'))
{
 const {nonce,done}=await open()
 const headers={Host:'localhost:8371',Origin:'http://localhost:8371','X-PH-Origin':origin,
  'Sec-Fetch-Site':'same-origin','X-PH-Show':nonce}
 const viaTunnel=extra=>fetch('http://localhost:8371'+'/show',{method:'POST',body:'ABCDEFGH',headers:{...headers,...extra}})
 for(const bad of [{Origin:'http://localhost:8372'},{Origin:'null'},{Origin:''},{Origin:'https://foreign.invalid'},
  {'X-PH-Origin':''},{'X-PH-Origin':origin+'.invalid'},{'Sec-Fetch-Site':'cross-site'},
  {'X-PH-Show':'bad'}])assert.equal((await viaTunnel(bad)).status,403)
 assert.equal((await post(nonce,headers.Origin)).status,403)
 assert.equal((await viaTunnel({})).status,204)
 await done
 await assert.rejects(viaTunnel({}))
}
console.log('PASS private display, tunnel origin and shutdown')

{
 const {nonce,done}=await open()
 assert.equal((await post(nonce,origin,'cancel')).status,409)
 await assert.rejects(done)
}
