import {spawn} from 'node:child_process'
import {fileURLToPath} from 'node:url'

// Only the local child receives the pair, via an anonymous pipe.
export function privateWindow(deadline){
 let used=false
 return async ({access,bearer})=>{
  const timeout=Math.min(120000,deadline-Date.now())
  if(used||process.platform!=='darwin'||!Number.isSafeInteger(timeout)||timeout<1)throw Error('window unavailable')
  used=true
  const bytes=Buffer.from(JSON.stringify({access,bearer}))
  try{
   await new Promise((resolve,reject)=>{
    const child=spawn(fileURLToPath(new URL('./OwnerWindow',import.meta.url)),[],{
     stdio:['pipe','ignore','ignore'],timeout,killSignal:'SIGKILL',env:{}})
    const fail=()=>{child.kill('SIGKILL');reject(Error('window closed'))}
    child.once('error',fail)
    child.stdin.once('error',fail)
    child.once('close',code=>code===0?resolve():reject(Error('window cancelled')))
    child.stdin.end(bytes)
   })
  }finally{bytes.fill(0)}
 }
}
