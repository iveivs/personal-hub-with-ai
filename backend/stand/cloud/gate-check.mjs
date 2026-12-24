import {fork} from "node:child_process"
import {once} from "node:events"
import assert from 'node:assert/strict'
import {openStand,api} from '../operator.mjs'
import {privateWindow} from './show.mjs'

if(process.argv.includes("--interrupt")){
 process.once("message",()=>process.kill(process.pid,"SIGKILL"))
 process.send("issue")
}else{
for(const interrupted of [true,false]){
 const s=await openStand()
 try{
  let headers
  const child=interrupted?fork(new URL(import.meta.url),["--interrupt"],{silent:true}):null
  const exited=child&&once(child,"exit")
  if(child)await once(child,"message")
  const issue=s.issue(async ({access,bearer})=>{
   headers={'X-PH31-Access':access,Authorization:'Bearer '+bearer}
   if(child){
    child.send("grant committed")
    const [,signal]=await exited
    assert.equal(signal,"SIGKILL")
    throw Error("interrupted")
   }
  })
  const check=async status=>{
   for(const method of ['GET','POST']){
    const r=await api.dispatch(new Request(api.origin+'/api/v1/ai/calendar/events',{headers,method}),s.env)
    assert.equal(r.status,status)
   }
  }
  if(interrupted)await assert.rejects(issue,/interrupted/)
  else await issue
  await check(403)
  await assert.rejects(s.issue(()=>{}))
  await assert.rejects(s.activate('expected','other'))
  await check(403)
  if(interrupted)await assert.rejects(s.activate('expected','expected'))
  else{
   await s.activate('expected','expected')
   await check(400) // Passed gate, deliberately missing required input.
  }
  await s.stop()
  await check(403)
  await assert.rejects(s.activate('expected','expected'))
  assert.equal(await s.env.DB.prepare('SELECT count(*) n FROM ai_grants WHERE revoked_at IS NULL').first('n'),0)
 }finally{await s.close()}
}
if(process.platform!=='darwin')await assert.rejects(privateWindow(Date.now()+10000)({access:'fake',bearer:'fake'}))
console.log('PASS pending, interrupted callback, revision gate, stop, no reissue')
}
