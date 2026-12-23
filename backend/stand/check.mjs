import assert from 'node:assert/strict'
import {api,openStand} from './operator.mjs'
import {buildSync} from 'esbuild'
const {origin,dispatch,createApp}=api
const release=buildSync({entryPoints:['src/index.ts'],bundle:true,write:false,metafile:true})
assert.ok(!Object.keys(release.metafile.inputs).some(path=>path.includes('stand/')))
assert.ok(!release.outputFiles[0].text.includes(origin))
const s=await openStand()
try{
 const {env,deadline}=s,{DB}=env
 const scalar=q=>DB.prepare(q).first('value')
 assert.equal(await scalar('SELECT expires_at value FROM web_sessions'),deadline)
 let auth
 const grant=await s.issue(keys=>{auth={'X-PH31-Access':keys.access,Authorization:'Bearer '+keys.bearer}})
 const url=origin+'/api/v1/ai/calendar/events'
 const read=url+'?from=2027-02-14&to=2027-02-15&timezone=Europe%2FMoscow'
 const request=(target=read,headers=auth)=>new Request(target,{headers})
 const status=async(p,n)=>assert.equal((await p).status,n)
 const get=async()=>{const r=await dispatch(request(),env);assert.equal(r.status,200);return (await r.json()).items}
 await status(createApp().fetch(request(),env),503)
 await status(dispatch(request(read.replace(origin,'https://foreign.invalid')),env),403)
 await status(dispatch(request(read,{...auth,Origin:'https://foreign.invalid'}),env),403)
 await status(dispatch(request(read,{Authorization:auth.Authorization}),env),403)
 await status(dispatch(request(),{...env,run:crypto.randomUUID()}),403)
 await status(dispatch(request(),{...env,AI_ENABLED:'false'}),403)
 await status(dispatch(request(),env,()=>deadline),403)
 await status(dispatch(request(origin+'/api/v1/session'),env),404)
 await status(dispatch(request(origin+'/api/v1/calendar',{'X-PH31-Access':auth['X-PH31-Access'],Origin:origin}),env),403)
 await status(dispatch(request(read,{...auth,Cookie:'x=y'}),env),403)
 const post=()=>dispatch(new Request(url,{method:'POST',headers:{...auth,'Content-Type':'application/json','Idempotency-Key':crypto.randomUUID()},
  body:JSON.stringify({title:'Synthetic 31',start:'2027-02-14',end:'2027-02-14',timezone:'UTC',allDay:true})}),env)
 const response=await post()
 assert.equal(response.status,201)
 const {id}=await response.json()
 assert.deepEqual(await get(),[])
 await assert.rejects(s.consent(id,()=>false))
 const confirm=x=>'CONFIRM '+x.id+' '+x.version
 const change=()=>DB.prepare('UPDATE calendar_series SET updated_at=updated_at+1 WHERE id=?').bind(id).run()
 await assert.rejects(s.consent(id,async x=>{await change();return confirm(x)}))
 assert.deepEqual(await get(),[])
 const instance=await s.consent(id,x=>{
  assert.equal(x.recipients,'ChatGPT + Dot')
  assert.equal(x.title,'Synthetic 31')
  return confirm(x)
 })
 assert.deepEqual((await get()).map(x=>x.instanceId),[instance])
 await change()
 assert.deepEqual(await get(),[])
 await s.consent(id,confirm)
 await s.revoke(grant)
 await status(dispatch(request(),env),401)
 await status(post(),401)
 assert.equal(await scalar('SELECT count(*) value FROM calendar_series'),1)
 await s.issue(keys=>{auth={'X-PH31-Access':keys.access,Authorization:'Bearer '+keys.bearer}})
 await s.stop()
 await status(dispatch(request(),env),403)
 await assert.rejects(s.inspect(id))
 for(const table of ['web_sessions WHERE revoked_at IS NULL','ai_grants WHERE revoked_at IS NULL','ai_visibility'])
  assert.equal(await scalar('SELECT count(*) value FROM '+table),0)
 console.log('PASS isolated entry, release guard, consent CAS, revocation, emergency stop and cleanup')
}finally{await s.close()}
