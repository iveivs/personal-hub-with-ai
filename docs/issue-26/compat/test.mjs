import {createRequire} from 'node:module'
import {readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {timingSafeEqual} from 'node:crypto'
import assert from 'node:assert/strict'
const req=createRequire(new URL('../../../backend/package.json',import.meta.url))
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
 configPath:fileURLToPath(new URL('../live-grant/wrangler.json',import.meta.url)),persist:false})
try{
 const DB=proxy.env.DB
 const sql=name=>readFileSync('backend/migrations'+name+'.sql','utf8')
 // Exact user/session DDL only. No external identity provider or persistent database.
 for(const [file,table] of [['/0001_initial','users'],['/0002_workspace_and_sessions','web_sessions']]){
  const statement=sql(file).split(';').find(s=>s.includes('CREATE TABLE '+table+' ('))
  await DB.prepare(statement.slice(statement.indexOf('CREATE TABLE'))).run()
 }
 for(const file of ['/0011_calendar','-ai-local/0012_ai_security_foundation']){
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
 await post(events[1].data,crypto.randomUUID(),404)
 assert.equal(await count(),0)
 // Separate authenticated browser control. Never translate a grant to a cookie.
 for(const event of events)await call('calendar',browser,201,event,event===events[1])
 const retry=await call('calendar',browser,200,events[1])
 assert.equal(retry.id,events[1].id)
 const {items}=await call('calendar',browser,200)
 assert.equal(items.length,5)
 for(const e of events)assert.deepEqual(items.find(x=>x.id===e.id).draft,e.data)
 const visible=items.flatMap(row=>occurrences(row,day,day,mos))
 assert.deepEqual(visible.map(x=>x.seriesId).sort(),events.slice(1,4).map(x=>x.id).sort())
 const cross=visible.find(x=>x.seriesId===events[1].id)
 assert.equal(wallAt(cross.startMs,mos),'2027-02-13T23:45')
 assert.equal(wallAt(cross.endMs,mos),'2027-02-14T00:15')
 await call(endpoint+'?from='+day+'&to=2027-02-15&timezone=Europe%2FMoscow',ai,404)

 await call('integrations/grants/'+grant.id+'/revoke',browser,200)
 await post({...events[0].data,title:'Янтарная орбита'},crypto.randomUUID(),401)
 assert.equal(await count(),5)
 console.log('Browser 201 x5, retry 200, rows 5, projected 3. AI POST/GET 404; revoked POST 401, rows 5.')
}finally{await proxy.dispose()}
