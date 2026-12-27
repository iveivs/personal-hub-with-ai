import {vault,randomSecret} from './vault.mjs'
import {validPair} from './pair.mjs'

const exact=(v,names)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')===names
const check=ok=>{if(!ok)throw Error()}
const stop={status:'STOP_OPERATOR'}
export function session(env,{run,pin,deadline}){
  const store=vault(env,run,pin,deadline)
  async function post(action,state){
    const url=pin+'/pair/'+action
    const headers={'Content-Type':'application/json','X-PH-Request':state.secret}
    if(action==='ack'){
      headers['X-PH31-Access']=state.pair.access
      headers.Authorization='Bearer '+state.pair.bearer
    }
    const res=await fetch(url,{method:'POST',headers,body:JSON.stringify({run}),
      redirect:'manual',credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(5000)})
    check(res.url===url&&!res.redirected&&res.ok&&res.headers.get('content-type')?.split(';')[0]==='application/json')
    const reader=res.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true})
    let raw='',size=0
    for(;;){
      const {done,value}=await reader.read()
      if(done)break
      size+=value.length
      if(size>1024){await reader.cancel();throw Error()}
      raw+=decoder.decode(value,{stream:true})
    }
    const data=JSON.parse(raw+decoder.decode())
    if(action==='ack'||action==='cancel')check(res.status===200&&exact(data,'ok')&&data.ok===true)
    return {data,status:res.status}
  }
  async function close(state,cancel=false){
    let cleared=false
    try{cleared=(await store.close())?.revision==='closed'}catch{}
    if(state?.secret)try{
      await post('cancel',state)
      if(cancel&&cleared)return {status:'CANCELLED'}
    }catch{}
    return stop
  }
  async function handle(action){
    let state
    try{
      state=await store.load()
      if(state?.closed)return stop
      const now=Date.now()
      if(now>=deadline||state&&now>=state.until)return await close(state)
      if(action==='cancel')return await close(state,true)
      if(action==='calendar')return state?.phase==='ready'&&validPair(state.pair)?{pair:state.pair}:stop
      if(action==='start'){
        if(state)return {status:'ALREADY_STARTED'}
        state={phase:'starting',secret:randomSecret(),until:Math.min(now+300000,deadline)}
        const revision=await store.save(state)
        if(!revision)return {status:'ALREADY_STARTED'}
        const {status,data}=await post('start',state)
        check(status===201&&exact(data,'code,expiresAt')&&typeof data.code==='string'&&
          /^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/.test(data.code)&&
          Number.isSafeInteger(data.expiresAt)&&data.expiresAt<=deadline&&data.expiresAt>Date.now()&&data.expiresAt<=Date.now()+300000)
        check(await store.save({phase:'waiting',secret:state.secret,until:Math.min(state.until,data.expiresAt),next:Date.now()+5000},revision))
        return {code:data.code}
      }
      if(action!=='claim'||state?.phase!=='waiting'||now<state.next)return {status:'WAIT'}
      const pending={secret:state.secret,until:state.until}
      const lock=await store.save({...pending,phase:'claiming'},state.revision)
      if(!lock)return {status:'WAIT'}
      const {data,status}=await post('claim',state)
      check(Date.now()<state.until)
      if(status===202&&exact(data,'pending')&&data.pending===true){
        check(await store.save({...pending,phase:'waiting',next:Date.now()+5000},lock))
        return {status:'WAIT'}
      }
      check(status===200&&validPair(data)&&data.access!==state.secret&&!data.bearer.endsWith('.'+state.secret))
      const stored=await store.save({...pending,phase:'acking',pair:data},lock)
      check(stored)
      const saved=await store.load()
      check(saved?.revision===stored&&saved.secret===state.secret&&validPair(saved.pair)&&Date.now()<saved.until)
      await post('ack',saved)
      check(Date.now()<saved.until&&await store.save({...saved,phase:'ready',until:deadline},stored))
      return {status:'ACKED'}
    }catch{return await close(state)}
  }
  return handle
}
