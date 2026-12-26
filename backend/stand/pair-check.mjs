import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {api,provision} from './operator.mjs'

// No Worker runtime, sockets, platform proxy, credentials or persistent storage.
async function synthetic(){
 const db=new DatabaseSync(':memory:')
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
for(const mode of ['success','limit','expired','lost','cancel']){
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
