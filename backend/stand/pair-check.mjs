import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {api,provision} from './operator.mjs'

// No Worker runtime, sockets, platform proxy, credentials or persistent storage.
async function synthetic(clock){
 const db=new DatabaseSync(':memory:')
 if(clock)db.function('unixepoch',_unit=>clock()/1000)
 const DB={
  prepare(q){
   const stmt=db.prepare(q)
   let args=[]
   return {bind(...a){args=a;return this},run(){return stmt.run(...args)},
    all(){return {results:stmt.all(...args)}},
    first(key){const row=stmt.get(...args);return key?row?.[key]:row}}
  },
  batch(stmts){
   db.exec('BEGIN')
   try{const results=stmts.map(s=>s.all());db.exec('COMMIT');return results}
   catch(error){db.exec('ROLLBACK');throw error}
  }
 }
 return provision(DB,{dispose:()=>db.close()})
}
const {origin,dispatch,randomToken}=api
if(process.argv.includes('--timer')){
 for(const mode of ['late','expired','revoked','session','stand']){
  let now=Date.now()
  const s=await synthetic(()=>now)
  try{
   const {env,deadline}=s
   const start=()=>dispatch(new Request(origin+'/pair/start',{method:'POST',
    headers:{'Content-Type':'application/json','X-PH-Request':randomToken()},
    body:JSON.stringify({run:env.run})}),env,()=>now)
   const zero=deadline-api.ttl
   now=zero+(mode==='stand'?29:7)*60000
   if(mode==='session')await env.DB.prepare('UPDATE web_sessions SET expires_at=?').bind(now+60000).run()
   const first=await start()
   assert.equal(first.status,201)
   const {code,expiresAt}=await first.json()
   assert.equal(expiresAt,Math.min(now+(mode==='session'?60000:300000),deadline))
   now+=30000
   assert.equal(await s.approve('00000000'),false)
   assert.equal((await start()).status,409)
   assert.equal(await env.DB.prepare('SELECT expires FROM stand_pair').first('expires'),expiresAt)
   now+=30000
   if(mode==='revoked')await env.DB.prepare('UPDATE web_sessions SET revoked_at=?').bind(now).run()
   if(mode==='expired')now=expiresAt+1
   if(mode==='late')assert.equal(await s.approve(code),true)
   else await assert.rejects(s.approve(code))
   console.log(mode,'PASS')
  }finally{await s.close()}
 }
}else for(const mode of ['success','limit','expired','lost','cancel']){
 const s=await synthetic()
 try{
  const {env}=s,key=randomToken()
  const call=(op,secret=key,headers={},now=Date.now(),run=env.run)=>dispatch(new Request(origin+'/pair/'+op,{
   method:'POST',headers:{'Content-Type':'application/json','X-PH-Request':secret,...headers},
   body:JSON.stringify({run})}),env,()=>now)
  const status=async(p,n)=>assert.equal((await p).status,n)
  const read=headers=>dispatch(new Request(origin+'/api/v1/ai/calendar/events?from=2027-01-01&to=2027-01-02&timezone=UTC',{headers}),env)
  const start=await call('start')
  assert.equal(start.status,201)
  const {code,expiresAt}=await start.json()
  assert.ok(/^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/.test(code)&&expiresAt<=Date.now()+300000)
  await status(call('start'),409)
  await status(call('claim',randomToken()),403)
  await status(call('claim',code),403)
  await status(call('claim',key,{},Date.now(),crypto.randomUUID()),403)
  if(mode==='limit'){
   for(let i=0;i<4;i++)assert.equal(await s.approve('00000000'),false)
   await assert.rejects(s.approve('00000000'))
   await assert.rejects(s.approve(code))
   await status(call('claim'),403)
  }else if(mode==='expired'){
   await status(call('claim',key,{},expiresAt),410)
   await env.DB.prepare('UPDATE stand_pair SET expires=0').run()
   await assert.rejects(s.approve(code))
  }else{
   await status(call('claim'),202)
   await status(call('claim'),429)
   assert.equal(await s.approve('00000000'),false)
   assert.equal(await s.approve(code),true)
   const claim=()=>call('claim',key,{},Date.now()+6000)
   const results=await Promise.all([claim(),claim()])
   assert.equal(results.filter(r=>r.status===200).length,1)
   await status(claim(),409)
   const {access,bearer}=await results.find(r=>r.ok).json()
   const h={'X-PH31-Access':access,Authorization:'Bearer '+bearer}
   await status(read(h),403)
   await status(call('ack',randomToken(),h),403)
   if(mode==='lost'){
    await assert.rejects(s.activatePair('r','r'))
    await status(call('ack',key,h),403)
   }else{
    await status(call('ack',key,h),200)
    await status(call('ack',key,h),409)
    await status(read(h),403)
    const id=await s.activatePair('r','r')
    await status(read(h),200)
    if(mode==='cancel'){
     await status(call('cancel'),200)
     await status(read(h),403)
    }else{
     await s.revoke(id)
     await status(read(h),401)
    }
   }
  }
  assert.equal(await env.DB.prepare('SELECT count(*) n FROM ai_grants WHERE revoked_at IS NULL').first('n'),0)
  console.log(mode,'PASS')
 }finally{await s.close()}
}
