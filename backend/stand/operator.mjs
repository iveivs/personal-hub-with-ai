// Private process only. No listener, network transport, persistent DB or credential output.
import {readFileSync,readdirSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {timingSafeEqual} from 'node:crypto'
import {buildSync} from 'esbuild'
import {createRequire} from 'node:module'
const dir=fileURLToPath(new URL('.',import.meta.url))
process.env.WRANGLER_SEND_METRICS='false'
const {getPlatformProxy,unstable_splitSqlQuery:split}=createRequire(import.meta.url)('wrangler')
crypto.subtle.timingSafeEqual??=timingSafeEqual
const bundle=buildSync({stdin:{resolveDir:dir,contents:`
 export * from './worker'
 export {issueSession,hashToken,randomToken} from '../src/auth/sessionRepository'
 export {createApp} from '../src/app'
`},bundle:true,platform:'node',format:'esm',write:false})
export const api=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const {dispatch,origin,ttl,grantBody,issueSession,hashToken,randomToken}=api
function check(value){if(!value)throw Error('stand refused')}
export async function openStand(){
 const proxy=await getPlatformProxy({configPath:dir+'local.json',persist:false})
 try{
  const {DB}=proxy.env
  const sql=(q,...args)=>DB.prepare(q).bind(...args)
  check(!await DB.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name IN ('users','stand_run','calendar_series')").first())
  let number=0
  for(const folder of ['migrations','migrations-ai-local']){
   const base=dir+'../'+folder+'/'
   for(const name of readdirSync(base).filter(x=>x.endsWith('.sql')).sort()){
    check(Number(name.slice(0,4))===++number&&number<=13)
    for(const stmt of split(readFileSync(base+name,'utf8')))await DB.prepare(stmt).run()
   }
  }
  check(number===13)
  for(const table of ['users','web_sessions','calendar_series','ai_visibility','ai_operations','ai_grants'])
   check(!await DB.prepare('SELECT 1 FROM '+table).first())
  const owner=crypto.randomUUID(),run=crypto.randomUUID(),started=Date.now(),deadline=started+ttl
  const operator=randomToken(),access=randomToken()
  const env={DB,run,APP_ORIGIN:origin,AI_ENABLED:'true',AI_ENVIRONMENT:'test',
   operatorHash:await hashToken(operator),bridgeHash:await hashToken(access)}
  await DB.prepare('CREATE TABLE stand_run(id TEXT PRIMARY KEY,owner TEXT,started INTEGER,deadline INTEGER,enabled INTEGER)').run()
  await DB.batch([sql('INSERT INTO users VALUES (?,?,?,?)',owner,'Europe/Moscow',started,started),
   sql('INSERT INTO stand_run VALUES (?,?,?,?,1)',run,owner,started,deadline)])
  // Enforce deadline even on interrupted session provisioning.
  await DB.prepare(`CREATE TRIGGER session_cap AFTER INSERT ON web_sessions BEGIN
   UPDATE web_sessions SET expires_at=(SELECT deadline FROM stand_run) WHERE token_hash=NEW.token_hash; END`).run()
  await DB.prepare(`CREATE TRIGGER stand_cutoff BEFORE INSERT ON ai_audit
   WHEN NEW.action!='grant.revoke' AND NOT EXISTS(SELECT 1 FROM stand_run WHERE enabled=1
   AND owner=NEW.user_id AND deadline>unixepoch('subsec')*1000)
   BEGIN SELECT RAISE(ABORT,'closed'); END`).run()
  const session=await issueSession(DB,owner,started)
  const sessionHash=await hashToken(session.token)
  async function admin(path,method='GET',body){
   const response=await dispatch(new Request(origin+'/api/v1/'+path,{method,headers:{
    Origin:origin,Cookie:'__Host-ph_session='+session.token,'X-PH31-Access':operator,
    'Content-Type':'application/json'},body}),env)
   check(response.ok)
   return response.json()
  }
  async function issue(deliver){
   const grant=await admin('integrations/grants','POST',JSON.stringify(grantBody))
   check(grant.expiresAt===deadline)
   await deliver({access,bearer:grant.token})
   return grant.id
  }
  async function consent(id,confirm){
   check(/^[a-f0-9-]{36}$/.test(id))
   const row=await admin('calendar/'+id)
   check(row.id===id&&row.deletedAt===null&&row.draft.recurrence.frequency==='none'&&!row.exceptions.length)
   const {title,start,end,timezone,allDay}=row.draft
   const decision=await confirm(Object.freeze({id,version:row.version,title,start,end,timezone,allDay,recipients:'ChatGPT + Dot'}))
   check(decision==='CONFIRM '+id+' '+row.version)
   const result=await sql(`INSERT INTO ai_visibility(user_id,series_id,version,ordinal)
    SELECT user_id,id,updated_at,0 FROM calendar_series WHERE user_id=? AND id=? AND updated_at=? AND deleted_at IS NULL
    AND EXISTS(SELECT 1 FROM stand_run WHERE id=? AND owner=? AND enabled=1 AND deadline>unixepoch('subsec')*1000)
    AND EXISTS(SELECT 1 FROM web_sessions WHERE token_hash=? AND user_id=? AND revoked_at IS NULL AND expires_at>unixepoch('subsec')*1000)
    ON CONFLICT(user_id,series_id,ordinal) DO UPDATE SET version=excluded.version,instance_id=lower(hex(randomblob(16)))
    WHERE version<>excluded.version RETURNING instance_id`,owner,id,row.version,run,owner,sessionHash,owner).first()
   check(result)
   return result.instance_id
  }
  async function stop(){
   await sql('UPDATE stand_run SET enabled=0 WHERE id=? AND owner=?',run,owner).run()
   const now=Date.now()
   await DB.batch([sql('UPDATE web_sessions SET revoked_at=? WHERE user_id=? AND revoked_at IS NULL',now,owner),
    sql('DELETE FROM ai_visibility WHERE user_id=?',owner),
    sql('UPDATE ai_grants SET revoked_at=?,updated_at=?,version=version+1,request_id=? WHERE user_id=? AND revoked_at IS NULL',now,now,crypto.randomUUID(),owner)])
  }
  return {env,deadline,issue,consent,inspect:id=>admin('calendar/'+id),revoke:id=>admin('integrations/grants/'+id+'/revoke','POST'),
   stop,close:async()=>{try{await stop()}finally{await proxy.dispose()}}}
 }catch(error){await proxy.dispose();throw error}
}

// The operator's private terminal only. No piped approvals or transcript files.
export async function approveAtTerminal(stand,id){
 const {stdin,stdout}=process
 check(stdin.isTTY&&stdout.isTTY)
 const {createInterface}=await import('node:readline/promises')
 const terminal=createInterface({input:stdin,output:stdout})
 try{
  return await stand.consent(id,view=>terminal.question(
   JSON.stringify(view)+'\nДля раскрытия обоим получателям введите CONFIRM '+view.id+' '+view.version+'\n> '))
 }finally{terminal.close()}
}
