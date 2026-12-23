import {createRequire} from 'node:module'
import {readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {timingSafeEqual} from 'node:crypto'
import assert from 'node:assert/strict'
const req=createRequire(new URL('../package.json',import.meta.url))
const bundle=req('esbuild').buildSync({stdin:{resolveDir:process.cwd(),contents:`
 export {createApp} from './backend/src/app.ts'
 export {issueSession} from './backend/src/auth/sessionRepository.ts'
 export {TEST_ORIGIN} from './backend/src/features/ai/security.ts'
 export {isDraft,occurrences,wallAt} from './shared/calendar/model.ts'
`},bundle:true,platform:'node',format:'esm',write:false})
const {createApp,issueSession,TEST_ORIGIN,isDraft,occurrences,wallAt}=await import(
 'data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
crypto.subtle.timingSafeEqual ??= timingSafeEqual
process.env.WRANGLER_SEND_METRICS='false'
const proxy=await req('wrangler').getPlatformProxy({
 configPath:fileURLToPath(new URL('./calendar-local.json',import.meta.url)),persist:false})
try{
 const DB=proxy.env.DB
 const sql=name=>readFileSync('backend/migrations'+name+'.sql','utf8')
 // Exact user/session DDL only. No external identity provider or persistent database.
 for(const [file,table] of [['/0001_initial','users'],['/0002_workspace_and_sessions','web_sessions']]){
  const statement=sql(file).split(';').find(s=>s.includes('CREATE TABLE '+table+' ('))
  await DB.prepare(statement.slice(statement.indexOf('CREATE TABLE'))).run()
 }
 for(const file of ['/0011_calendar','-ai-local/0012_ai_security_foundation','-ai-local/0013_calendar']){
  for(const part of sql(file).replace(/^--.*$/gm,'').split(/^CREATE /m).slice(1))
   await DB.prepare('CREATE '+part.trim()).run()
 }
 const user=crypto.randomUUID(),now=Date.now()
 await DB.prepare('INSERT INTO users VALUES (?,?,?,?)').bind(user,'Europe/Moscow',now,now).run()
 const session=await issueSession(DB,user,now)
 const env={DB,APP_ORIGIN:TEST_ORIGIN,AI_ENVIRONMENT:'test',AI_ENABLED:'true'}
 const app=createApp()
 const browser={Cookie:'__Host-ph_session='+session.token,Origin:TEST_ORIGIN}
 async function call(path,headers,status,body,discard=false){
  const r=await app.request(TEST_ORIGIN+'/api/v1/'+path,{
   method:body||path.endsWith('/revoke')?'POST':'GET',headers:{...headers,'Content-Type':'application/json'},
   body:body?JSON.stringify(body):undefined},env)
  assert.equal(r.status,status,path+' returned '+r.status)
  if(discard){await r.body.cancel(); return}
  return r.json()
 }
 const grant=await call('integrations/grants',browser,201,{label:'local-26',ttlSeconds:600,
  scopes:['calendar.read','calendar.create'],confirm:true})
 const ai={Authorization:'Bearer '+grant.token}
 const mos='Europe/Moscow',day='2027-02-14'
 function adapt({title,start,end,timezone,allDay=false,...extra}){
  assert.deepEqual(extra,{})
  const data={title,start,end,timezone,allDay,notes:'',recurrence:{frequency:'none',until:null,count:null}}
  assert.ok(isDraft(data))
  return {id:crypto.randomUUID(),data}
 }
 const events=[
  ['Лунный сад','2027-02-13T23:00','2027-02-14T00:00',mos],
  ['Парад комет','2027-02-13T20:45','2027-02-13T21:15','UTC'],
  ['Бумажный маяк',day,day,mos,true],
  ['Фестиваль облаков','2027-02-14T23:15','2027-02-15T00:00',mos],
  ['Синий вулкан','2027-02-15T00:00','2027-02-15T01:00',mos]
 ].map(([title,start,end,timezone,allDay])=>adapt({title,start,end,timezone,allDay}))
 const endpoint='ai/calendar/events'
 const post=(e,key,status)=>call(endpoint,{...ai,'Idempotency-Key':key},status,
  {title:e.title,start:e.start,end:e.end,timezone:e.timezone,allDay:e.allDay})
 const count=async()=>DB.prepare('SELECT count(*) FROM calendar_series').first('count(*)')
 const path=endpoint+'?from='+day+'&to=2027-02-15&timezone=Europe%2FMoscow'
 const only=await call("integrations/grants",browser,201,{label:"read",ttlSeconds:600,scopes:["calendar.read"],confirm:true})
 const read=()=>call(path,ai,200)
 const key=crypto.randomUUID(),draft=events[1].data
 const body=({title,allDay,start,end,timezone})=>({title,allDay,start,end,timezone})
 await call(endpoint,{...ai,'Idempotency-Key':key},201,body(draft),true)
 const retry=await post(draft,key,200)
 await post(events[0].data,key,409)
 for(const i of [0,2,3,4])await post(events[i].data,crypto.randomUUID(),201)
 assert.equal(await count(),5)
 assert.deepEqual((await read()).items,[])
 const {items}=await call('calendar',browser,200)
 assert.equal(items.length,5)
 assert.deepEqual(items.find(x=>x.id===retry.id).draft,draft)
 for(const e of events)assert.deepEqual(items.find(x=>x.draft.title===e.data.title).draft,e.data)
 const consent="INSERT INTO ai_visibility(user_id,series_id,version,ordinal) SELECT user_id,id,updated_at,0 FROM calendar_series"
 await DB.prepare(consent).run()
 const reader={Authorization:"Bearer "+only.token}
 const page=await call(path,reader,200)
 assert.deepEqual(page.items.map(x=>x.title),['Парад комет','Бумажный маяк','Фестиваль облаков'])
 assert.equal(page.items[0].start,'2027-02-13T23:45:00+03:00')
 assert.equal(page.items[0].end,'2027-02-14T00:15:00+03:00')
 assert.equal(page.items[1].end,day)
 assert.deepEqual(Object.keys(page.items[0]).sort(),['allDay','end','instanceId','start','timezone','title'])
 assert.equal(items.flatMap(s=>occurrences(s,day,day,mos)).length,3)
 for(const start of ['2027-03-28T02:15','2027-10-31T02:15']){
  await post({...draft,start,end:start.slice(0,10)+'T04:00',timezone:'Europe/Berlin'},key,400)
 }
 await call(endpoint,{...ai,'Idempotency-Key':key},400,{...body(draft),userId:user})
 await call(endpoint,{Authorization:'Bearer '+only.token,'Idempotency-Key':key},403,body(draft))
 await DB.prepare("CREATE TRIGGER broken BEFORE INSERT ON ai_audit WHEN NEW.action LIKE 'calendar.%' BEGIN SELECT RAISE(ABORT,'offline'); END").run()
 const race=crypto.randomUUID()
 await post(draft,race,503)
 await call(path,ai,503)
 assert.equal(await count(),5)
 await DB.prepare('DROP TRIGGER broken').run()
 const results=await Promise.all([1,2].map(()=>app.request(TEST_ORIGIN+'/api/v1/'+endpoint,{
  method:'POST',headers:{...ai,'Idempotency-Key':race,'Content-Type':'application/json'},body:JSON.stringify(body(draft))},env)))
 assert.deepEqual(results.map(r=>r.status).sort(),[200,201])
 assert.deepEqual(await results[0].json(),await results[1].json())
 assert.equal(await count(),6)
 await post(draft,crypto.randomUUID(),429)
 await call('integrations/grants/'+grant.id+'/revoke',browser,200)
 await post(draft,key,401)
 await post(draft,crypto.randomUUID(),401)
 assert.equal(await count(),6)
 const other=crypto.randomUUID()
 await DB.prepare('INSERT INTO users VALUES (?,?,?,?)').bind(other,mos,now,now).run()
 await DB.prepare("INSERT INTO calendar_series SELECT ?,'alien',payload,created_at,updated_at,NULL FROM calendar_series WHERE id=?").bind(other,retry.id).run()
 await DB.prepare(consent+' WHERE user_id=?').bind(other).run()
 await DB.prepare('UPDATE calendar_series SET updated_at=updated_at+1 WHERE id=?').bind(retry.id).run()
 await DB.prepare("UPDATE calendar_series SET deleted_at=? WHERE json_extract(payload,'$.draft.allDay')=1").bind(now).run()
 assert.deepEqual((await call(path,reader,200)).items.map(i=>i.title),['Фестиваль облаков'])
 await DB.prepare(`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<50)
 INSERT INTO calendar_series SELECT user_id,'copy'||i,payload,created_at,updated_at,NULL FROM calendar_series,n WHERE id=?`).bind(retry.id).run()
 await DB.prepare(consent+" WHERE id LIKE 'copy%'").run()
 const first=await call(path,reader,200)
 assert.equal(first.items.length,50)
 assert.ok(first.partial)
 const next=path+'&cursor='+first.nextCursor
 assert.equal((await call(next,reader,200)).items.length,1)
 await DB.prepare("DELETE FROM ai_visibility WHERE series_id='copy1'").run()
 await call(next,reader,409)
 await call('integrations/grants/'+only.id+'/revoke',browser,200)
 await call(next,reader,401)
 // Interleave revocation after middleware authentication, before D1 batch.
 const stale=await call('integrations/grants',browser,201,{label:'race',ttlSeconds:600,scopes:['calendar.create'],confirm:true})
 const before=await count()
 env.DB={prepare:DB.prepare.bind(DB),batch:async statements=>{
  env.DB=DB
  await call('integrations/grants/'+stale.id+'/revoke',browser,200)
  return DB.batch(statements)
 }}
 await call(endpoint,{Authorization:'Bearer '+stale.token,'Idempotency-Key':crypto.randomUUID()},401,body(draft))
 assert.equal(env.DB,DB)
 assert.equal(await count(),before)
 console.log('Local calendar checks OK')
}finally{await proxy.dispose()}
