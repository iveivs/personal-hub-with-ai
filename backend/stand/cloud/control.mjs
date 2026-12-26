import {registry,requireMatch as check,live} from './build.mjs'

// No implicit global fetch, ambient credentials or stand HTTP dependency.
export function control(raw,approval,token,transport){
 const r=registry(raw,approval)
 check(typeof token==='string'&&token.trim().length>0&&typeof transport==='function')
 const script='/workers/scripts/'+r.name,db='/d1/database/'+r.database
 async function call(path,method='GET',body){
  const res=await transport('https://api.cloudflare.com/client/v4/accounts/'+r.account+path,{
   method,redirect:'error',signal:AbortSignal.timeout(10000),
   headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
   body:body===undefined?undefined:JSON.stringify(body)})
  check(res.ok&&!res.redirected)
  const data=await res.json()
  check(data.success===true)
  return data
 }
 async function database(){
  const {result:d}=await call(db)
  check(d.uuid===r.database&&d.name===r.name&&Date.parse(d.created_at)>=r.started)
 }
 async function worker(){
  const {result:list,result_info:info}=await call('/workers/scripts')
  check(Array.isArray(list)&&(!info||info.total_count===list.length))
  const w=list.find(x=>x.id===r.name)
  if(!w)return false
  check(Date.parse(w.created_on)>=r.started)
  const {result:{bindings}}=await call(script+'/settings')
  const databases=bindings.filter(x=>x.type==='d1')
  check(databases.length===1&&databases[0].name==='DB'&&databases[0].id===r.database)
  check(bindings.some(x=>x.name==='run'&&x.text===r.run))
  check(bindings.some(x=>x.name==='APP_ORIGIN'&&x.text===r.origin))
  return true
 }
 async function disable(){
  check(await worker())
  await call(script+'/subdomain','POST',{enabled:false,previews_enabled:false})
  const {result}=await call(script+'/subdomain')
  check(result.enabled===false&&result.previews_enabled===false)
  return 'disabled'
 }
 async function cleanup(){
  await database()
  if(await worker()){
   await disable()
   check(await worker())
   await call(script,'DELETE')
  }
  check(!await worker())
  await database()
  await call(db,'DELETE')
  const {result:list,result_info:info}=await call('/d1/database?per_page=100&page=1')
  check(Array.isArray(list)&&info.total_count===list.length&&!list.some(d=>d.uuid===r.database||d.name===r.name))
  check(!await worker())
  return 'removed'
 }
 // Private D1 adapter for the fixed commands in operator.mjs. Never returned to bridge.
 function prepare(sql){
  let params=[]
  return {bind(...values){params=values;return this},
   async run(){
    live(r)
    await database()
    const {result}=await call(db+'/query','POST',{sql,params})
    check(result.length===1&&result[0].success===true)
    return result[0]
   },
   async first(){return (await this.run()).results[0]??null}}
 }
 async function initialize(send){
  live(r)
  await database()
  check(!await worker())
  const {result:zone}=await call('/workers/subdomain')
  check(zone.subdomain===r.subdomain)
  const {provision}=await import('../operator.mjs')
  const DB={prepare,async batch(statements){
   // Provisioning is offline. Stop on first failure and discard the temporary DB.
   for(const statement of statements)await statement.run()
  }}
  const s=await provision(DB,{...r,dispose:async()=>{},send:async request=>{
   live(r)
   check(await worker())
   const reply=await send(new Request(request,{signal:AbortSignal.timeout(10000)}))
   check(!reply.redirected)
   return reply
  }})
  const {operatorHash,bridgeHash}=s.env
  async function stop(){
   await s.stop()
   const row=await DB.prepare(`SELECT enabled,
    (SELECT count(*) FROM web_sessions WHERE revoked_at IS NULL) sessions,
    (SELECT count(*) FROM ai_grants WHERE revoked_at IS NULL) grants,
    (SELECT count(*) FROM ai_visibility) consents FROM stand_run WHERE id=?`).bind(r.run).first()
   check(row&&[row.enabled,row.sessions,row.grants,row.consents].every(v=>v===0))
  }
  return {origin:r.origin,operatorHash,bridgeHash,approve:s.approve,activate:s.activatePair,inspect:s.inspect,consent:s.consent,revoke:s.revoke,stop}
 }
 return {initialize,disable,cleanup}
}
