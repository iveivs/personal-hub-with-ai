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
  return await provision(proxy.env.DB,{dispose:()=>proxy.dispose()})
 }catch(error){await proxy.dispose();throw error}
}

export async function provision(DB,{dispose,send=dispatch,origin=api.origin,run=crypto.randomUUID(),started=Date.now(),database}){
  const sql=(q,...args)=>DB.prepare(q).bind(...args)
  check(!await DB.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT GLOB '_cf_*' AND name NOT GLOB 'sqlite_*'").first())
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
  const owner=crypto.randomUUID(),deadline=started+ttl
  const operator=randomToken(),access=randomToken()
  const env={DB,run,APP_ORIGIN:origin,AI_ENABLED:'true',AI_ENVIRONMENT:'test',
   operatorHash:await hashToken(operator),bridgeHash:await hashToken(access)}
  await DB.prepare('CREATE TABLE stand_run(id TEXT PRIMARY KEY,owner TEXT,started INTEGER,deadline INTEGER,enabled INTEGER)').run()
  await DB.batch([sql('INSERT INTO users VALUES (?,?,?,?)',owner,'Europe/Moscow',started,started),
   sql('INSERT INTO stand_run VALUES (?,?,?,?,2)',run,owner,started,deadline)])
  await DB.prepare('ALTER TABLE stand_run ADD COLUMN pair_hits INTEGER DEFAULT 0').run()
  await DB.prepare('ALTER TABLE stand_run ADD COLUMN pair_minute INTEGER DEFAULT 0').run()
  await DB.prepare('CREATE UNIQUE INDEX stand_one_grant ON ai_grants(user_id)').run()
  await DB.prepare(`CREATE TABLE stand_pair(
    run TEXT PRIMARY KEY,request_hash TEXT NOT NULL,code_hash TEXT,expires INTEGER NOT NULL,
    state TEXT NOT NULL DEFAULT 'pending',attempts INTEGER DEFAULT 0,last_poll INTEGER DEFAULT 0,
    grant_id TEXT,access_hash TEXT,token_hash TEXT)`).run()
  // Activation and the audited grant commit together. No grant exists during delivery.
  await DB.prepare(`CREATE TRIGGER pair_activate AFTER UPDATE OF enabled ON stand_run
   WHEN NEW.enabled=1 AND EXISTS(SELECT 1 FROM stand_pair WHERE run=NEW.id)
   BEGIN
    INSERT INTO ai_grants(id,user_id,environment,token_hash,label,scopes,created_at,expires_at,updated_at,request_id)
    SELECT grant_id,NEW.owner,'test',token_hash,'PH26 bridge','["calendar.read","calendar.create"]',
     CAST(unixepoch('subsec')*1000 AS INTEGER),NEW.deadline,CAST(unixepoch('subsec')*1000 AS INTEGER),grant_id
    FROM stand_pair WHERE run=NEW.id AND state='acked' AND expires>unixepoch('subsec')*1000;
    SELECT CASE WHEN changes()!=1 THEN RAISE(ABORT,'pair closed') END;
   END`).run()
  await DB.prepare(`CREATE TRIGGER pair_cancel AFTER UPDATE OF enabled ON stand_run WHEN NEW.enabled=0
   BEGIN
    UPDATE stand_pair SET state='closed',code_hash=NULL WHERE run=NEW.id;
    UPDATE ai_grants SET revoked_at=MAX(updated_at,CAST(unixepoch('subsec')*1000 AS INTEGER)),
     updated_at=CAST(unixepoch('subsec')*1000 AS INTEGER),version=version+1,request_id=lower(hex(randomblob(16)))
     WHERE user_id=NEW.owner AND revoked_at IS NULL;
   END`).run()
  // Enforce deadline even on interrupted session provisioning.
  await DB.prepare(`CREATE TRIGGER session_cap AFTER INSERT ON web_sessions BEGIN
   UPDATE web_sessions SET expires_at=(SELECT deadline FROM stand_run) WHERE token_hash=NEW.token_hash; END`).run()
  await DB.prepare(`CREATE TRIGGER stand_cutoff BEFORE INSERT ON ai_audit
   WHEN NEW.action!='grant.revoke' AND NOT EXISTS(SELECT 1 FROM stand_run WHERE (enabled=1 OR (enabled=2 AND NEW.action='grant.issue'))
   AND owner=NEW.user_id AND deadline>unixepoch('subsec')*1000)
   BEGIN SELECT RAISE(ABORT,'closed'); END`).run()
  if(database){
   await DB.prepare('CREATE TABLE stand_binding(database_id TEXT PRIMARY KEY,run TEXT)').run()
   await sql('INSERT INTO stand_binding VALUES (?,?)',database,run).run()
  }
  check(Date.now()<started+ttl)
  const session=await issueSession(DB,owner,started)
  const sessionHash=await hashToken(session.token)
  async function admin(path,method='GET',body){
   const response=await send(new Request(origin+'/api/v1/'+path,{method,headers:{
    Origin:origin,Cookie:'__Host-ph_session='+session.token,'X-PH31-Access':operator,
    'Content-Type':'application/json'},body,redirect:'error'}),env)
   check(response.ok)
   return response.json()
  }
  // enabled: 2 pending, 1 active, 0 permanently stopped.
  let attempted=false,delivered
  async function issue(deliver){
   check(!attempted)
   attempted=true
   const grant=await admin('integrations/grants','POST',JSON.stringify(grantBody))
   check(grant.expiresAt===deadline)
   await deliver({access,bearer:grant.token})
   delivered=grant.id
   return grant.id
  }
  async function approve(code){
   check(typeof code==='string'&&code.length<=64)
   const digest=await hashToken(run+code.toUpperCase().replace(/[- ]/g,'').replace(/^(.{4})(.{4})$/,'$1-$2'))
   const row=await sql(`UPDATE stand_pair SET
    state=CASE WHEN code_hash=? THEN 'approved' WHEN attempts>=4 THEN 'closed' ELSE 'pending' END,
    attempts=attempts+1,code_hash=CASE WHEN code_hash=? OR attempts>=4 THEN NULL ELSE code_hash END
    WHERE run=? AND state='pending' AND attempts<5 AND expires>unixepoch('subsec')*1000
    AND EXISTS(SELECT 1 FROM stand_run WHERE id=? AND enabled=2 AND deadline>unixepoch('subsec')*1000)
    AND EXISTS(SELECT 1 FROM web_sessions WHERE token_hash=? AND user_id=? AND revoked_at IS NULL
      AND expires_at>unixepoch('subsec')*1000 AND created_at<=unixepoch('subsec')*1000)
    RETURNING state`,digest,digest,run,run,sessionHash,owner).first()
   if(!row||row.state==='closed'){await stop();throw Error('pair closed')}
   return row.state==='approved'
  }
  async function activatePair(expected,confirmed){
   try{
    check(typeof expected==='string'&&expected.trim()&&expected===confirmed)
    const result=await sql(`UPDATE stand_run SET enabled=1 WHERE id=? AND owner=? AND enabled=2
     AND deadline>unixepoch('subsec')*1000 AND EXISTS(SELECT 1 FROM stand_pair WHERE run=? AND state='acked'
      AND expires>unixepoch('subsec')*1000)
     AND EXISTS(SELECT 1 FROM web_sessions WHERE token_hash=? AND revoked_at IS NULL AND expires_at>unixepoch('subsec')*1000)
     RETURNING (SELECT grant_id FROM stand_pair WHERE run=?) AS grant_id`,run,owner,run,sessionHash,run).first()
    check(result?.grant_id)
    return result.grant_id
   }catch{await stop();throw Error('activation refused')}
  }
  async function activate(expected,confirmed){
   check(delivered&&typeof expected==='string'&&expected.trim()&&expected===confirmed)
   const result=await sql(`UPDATE stand_run SET enabled=1 WHERE id=? AND owner=? AND enabled=2
    AND deadline>unixepoch('subsec')*1000 AND EXISTS(SELECT 1 FROM ai_grants
    WHERE id=? AND user_id=? AND revoked_at IS NULL AND expires_at>unixepoch('subsec')*1000)
    RETURNING enabled`,run,owner,delivered,owner).first()
   check(result?.enabled===1)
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
  return {env,deadline,approve,activatePair,issue,activate,consent,inspect:id=>admin('calendar/'+id),revoke:id=>admin('integrations/grants/'+id+'/revoke','POST'),
   stop,close:async()=>{try{await stop()}finally{await dispose()}}}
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
