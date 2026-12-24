// Bundle only via build.mjs. The PH31 pin is a build constant, never an MCP field.
import {localBridge} from '../bridge-local/bridge.mjs'
import {slot,validPair} from './pair.mjs'

const pin=PH31_PIN
const path='/api/v1/ai/calendar/events'
async function send(target,options) {
  const u=new URL(target)
  const get=options.method==='GET'
  if(Date.now()>=PH31_DEADLINE||u.origin!==pin||u.pathname!==path||u.username||u.password||u.hash||
     (!get&&(options.method!=='POST'||u.search))||options.redirect!=='error')throw Error()
  const headers=new Headers()
  const allow=['Authorization','X-PH31-Access']
  if(!get)allow.push('Content-Type','Idempotency-Key')
  for(const name of allow)headers.set(name,options.headers[name])
  const destination=pin+path+u.search
  const response=await fetch(destination,{method:options.method,headers,body:options.body,
    signal:options.signal,redirect:'error',credentials:'omit',cache:'no-store'})
  if(response.redirected||response.url!==destination||response.status>=300&&response.status<400)throw Error()
  return response
}
const bridge=localBridge(send)
export default {
  fetch(req,env){
    let pair
    try {
      const raw=env[slot]
      if(typeof raw==='string'&&raw.length<=256)pair=JSON.parse(raw)
    }catch{}
    return bridge.fetch(req,Date.now()<PH31_DEADLINE&&validPair(pair)?
      {STAND_ORIGIN:pin,STAND_ACCESS:pair.access,GRANT:pair.bearer}:{})
  }
}
