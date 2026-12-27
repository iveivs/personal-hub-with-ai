// Private operator only. Never bundle into the Site. No stdout, files, CLI or env.
import {slot,validPair} from './pair.mjs'
const project_id='appgprj_6b2a718306a08191bc87ef5b2bee6b57'

// Requires a trusted, non-recording Sites SDK binding, not a URL supplied by MCP.
// In this checkout every invocation uses an in-memory test double.
export function handoff(update) {
  let phase='new'
  async function clear(){
    if(phase==='sending')throw Error('delivery pending')
    phase='uncertain'
    try {
      const r=await update({project_id,remove:[slot],set_values:[]})
      if(r.project_id!==project_id||!Number.isInteger(r.revision)||!Array.isArray(r.entries)||r.entries.some(e=>e.key===slot))throw Error()
      phase='removed'
      return r.revision
    }catch{throw Error('removal unconfirmed')}
  }
  async function deliver(pair){
    if(phase!=='new'||!validPair(pair))throw Error('delivery refused')
    phase='sending'
    try {
      const r=await update({project_id,set_values:[
        {key:slot,is_secret:true,value:JSON.stringify({access:pair.access,bearer:pair.bearer})}
      ]})
      const found=r.entries.filter(e=>e.key===slot)
      if(r.project_id!==project_id||!Number.isInteger(r.revision)||found.length!==1||
        found[0].is_secret!==true||found[0].value!=null)throw Error()
      phase='staged'
      return r.revision
    }catch{
      phase='uncertain'
      // May already have been staged. Operator must revoke even if removal succeeds.
      await clear()
      throw Error('delivery unconfirmed')
    }
  }
  return {deliver,clear}
}
