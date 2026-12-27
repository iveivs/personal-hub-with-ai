// Offline regression harness only. Never used by bundle().
import {bridge} from './transport.mjs'
import {slot,validPair} from './pair.mjs'
const pin=PH31_PIN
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
