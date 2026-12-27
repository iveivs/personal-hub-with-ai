// Run from the repository root with Node 24 and backend dependencies installed.
import {createRequire} from 'node:module'
import {readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {timingSafeEqual} from 'node:crypto'
import assert from 'node:assert/strict'
import bridge from '../single-owner/bridge.mjs'

const requireBackend=createRequire(new URL('../../../backend/package.json',import.meta.url))
const {buildSync}=requireBackend('esbuild')
const bundle=buildSync({stdin:{resolveDir:process.cwd(),contents:`
 export * from './backend/src/features/ai/grants.ts'
 export * from './backend/src/features/ai/security.ts'
`},bundle:true,platform:'node',format:'esm',write:false})
const {GrantRepository,parseIntegrationToken,aiEnabled,TEST_ORIGIN}=await import(
 'data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
// Workers primitive for the isolated Node process only.
crypto.subtle.timingSafeEqual ??= timingSafeEqual
process.env.WRANGLER_SEND_METRICS='false'
const {getPlatformProxy}=requireBackend('wrangler')
const proxy=await getPlatformProxy({configPath:fileURLToPath(new URL('./wrangler.json',import.meta.url)),persist:false})
try{
const db=proxy.env.DB
const run=sql=>db.prepare(sql).run()
const setup=`
 CREATE TABLE users(id TEXT PRIMARY KEY);
 CREATE TABLE web_sessions(token_hash TEXT,user_id TEXT,created_at INTEGER,expires_at INTEGER,revoked_at INTEGER);
 INSERT INTO users VALUES('fixture');
 INSERT INTO web_sessions VALUES('session','fixture',1000,300000,NULL);
 CREATE TABLE control(id INTEGER PRIMARY KEY CHECK(id=1),enabled INTEGER NOT NULL);
 INSERT INTO control VALUES(1,1);
 CREATE TABLE markers(owner TEXT,op TEXT,marker TEXT,PRIMARY KEY(owner,op));
`
for(const stmt of setup.split(';'))if(stmt.trim())await run(stmt)
// The local #25 migration uses one top-level CREATE per statement, including triggers.
const migration=readFileSync('backend/migrations-ai-local/0012_ai_security_foundation.sql','utf8')
for(const part of migration.replace(/^--.*$/gm,'').split(/^CREATE /m).slice(1))await run('CREATE '+part.trim())
await run(`CREATE TRIGGER stop_probe BEFORE INSERT ON ai_audit
 WHEN NEW.action='probe' AND NEW.result='success'
 AND NOT EXISTS(SELECT 1 FROM control WHERE id=1 AND enabled=1)
 BEGIN SELECT RAISE(ABORT,'disabled'); END`)
const repo=new GrantRepository(db)
const env={AI_ENVIRONMENT:'test',AI_ENABLED:'true',APP_ORIGIN:TEST_ORIGIN}
const owner='fixture'
let now=1000
const issue=()=>repo.issue(owner,'session','bridge-test',['calendar.read','calendar.create'],now+60000,now)
const revoke=g=>repo.revoke(owner,'session',g.id,now)
const setEnabled=v=>db.prepare('UPDATE control SET enabled=? WHERE id=1').bind(v).run()
const count=async table=>(await db.prepare('SELECT count(*) n FROM '+table).first()).n
const reply=(status,data={})=>Response.json(data,{status})
// Deterministic interleaving after authentication and before the D1 batch.
let beforeCommit
async function api(req){

 try{
  if(!aiEnabled(env,req.url))return reply(503)
  const write=req.method==='POST'
  if(req.url!==TEST_ORIGIN+'/fixture/records'||(!write&&req.method!=='GET'))return reply(404)
  if(req.headers.has('cookie'))return reply(401)
  const token=parseIntegrationToken(req.headers.get('authorization'))
  if(!token)return reply(401)
  const principal=await repo.authenticate(token.id,token.secret,now)
  if(!principal)return reply(401)
  const scope=write?'calendar.create':'calendar.read'
  if(!principal.scopes.includes(scope))return reply(403)
  const body=write?await req.json():null
  if(write&&(body?.op!=='chat26'||body?.marker!=='ORBIT'||Object.keys(body).length!==2))return reply(400)
  const hook=beforeCommit
  beforeCommit=null
  if(hook)await hook()
  // Use the unmodified repository's conditional audit INSERT as the
  // authorization decision. In this fixture, batch its .run() with one
  // operation gated by changes(). No caller can supply SQL or the owner.
  const op=write
   ?db.prepare('INSERT INTO markers SELECT ?,?,? WHERE changes()=1 RETURNING op')
      .bind(principal.userId,body.op,body.marker)
   :db.prepare('SELECT op,marker FROM markers WHERE owner=? AND changes()=1')
      .bind(principal.userId)
  let rows
  const guarded=new GrantRepository({prepare(sql){
   return {bind(...args){
    const stmt=db.prepare(sql).bind(...args)
    return {
     first:()=>stmt.first(),
     async run(){
      if(!sql.startsWith('INSERT INTO ai_audit('))throw Error('unexpected command')
      const [audit,result]=await db.batch([stmt,op])
      rows=result.results
      return audit
     }
    }
   }}
  }})
  const decision=await guarded.probe(principal,scope,now)
  if(decision!=='success')return reply(decision==='quota'?429:401)
  if(!rows||(write&&rows.length!==1))throw Error('unexpected effect')
  return reply(200,write?{result:'created'}:{items:rows})
 }catch{
  return reply(503)
 }
}
// No external calls. The real bridge's only upstream fetch ends at this local adapter.
globalThis.fetch=async (url,options)=>{
 assert.equal(url,'https://ph26-vault.iveivs.chatgpt.site/fixture/records')
 const headers=new Headers(options.headers)
 headers.delete('OAI-Sites-Authorization')
 return api(new Request(TEST_ORIGIN+'/fixture/records',{...options,headers}))
}
async function call(g,write=false){
 const params=write?{name:'ph26_create',arguments:{op:'chat26',marker:'ORBIT'}}:{name:'ph26_read',arguments:{}}
 const r=await bridge.fetch(new Request('https://fixture.invalid/mcp',{
  method:'POST',headers:{'oai-authenticated-user-id':'synthetic'},
  body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params})
 }),{FIXTURE_KEY:g.token,VAULT_ACCESS:'synthetic'})
 const {result}=await r.json()
 const data=JSON.parse(result.content[0].text)
 if(result.isError)assert.deepEqual(Object.keys(data),['status'])
 return result.isError?data.status:data
}
const first=await issue()
assert.deepEqual(await call(first),[])
beforeCommit=async()=>assert.equal(await revoke(first),1)
const successes=()=>db.prepare("SELECT count(*) n FROM ai_audit WHERE action='probe' AND result='success'").first('n')
const initialSuccess=await successes()
assert.equal(await call(first,true),401)
assert.equal(await successes(),initialSuccess)
assert.equal(await count('markers'),0)
assert.equal(await call(first),401)
const second=await issue()
beforeCommit=()=>setEnabled(0)
assert.equal(await call(second,true),503)
assert.equal(await call(second),503)
await setEnabled(1)
beforeCommit=()=>{now=second.expiresAt}
assert.equal(await call(second,true),401)
assert.equal(await count('markers'),0)
const third=await issue()
beforeCommit=async()=>{assert.ok(await repo.reduce(owner,'session',await repo.get(owner,third.id),['calendar.read'],now))}
assert.equal(await call(third,true),401)
assert.equal(await call(third,true),403)
const fresh=await issue()
assert.notEqual(fresh.id,third.id)
assert.deepEqual(await call(fresh),[])
assert.equal(await revoke(third),1)
assert.equal(await call(third),401)
const auditCount=await count('ai_audit')
await run("CREATE TRIGGER fail_write BEFORE INSERT ON markers BEGIN SELECT RAISE(ABORT,'fixture'); END")
assert.equal(await call(fresh,true),503)
assert.equal(await count('ai_audit'),auditCount)
await run('DROP TRIGGER fail_write')
assert.deepEqual(await call(fresh,true),{result:'created'})
assert.deepEqual(await call(fresh),[{op:'chat26',marker:'ORBIT'}])
beforeCommit=()=>revoke(fresh)
assert.equal(await call(fresh),401)
assert.equal(await call(fresh,true),401)
const final=await issue()
await run("CREATE TRIGGER fail_audit BEFORE INSERT ON ai_audit BEGIN SELECT RAISE(ABORT,'fixture'); END")
assert.equal(await call(final),503)
await run('DROP TRIGGER fail_audit')
assert.deepEqual(await call(final),[{op:'chat26',marker:'ORBIT'}])
await run('DROP TABLE control')
assert.equal(await call(final),503)
assert.equal(await call(final,true),503)
assert.equal(await count('markers'),1)
console.log('PASS bridge + #25: live revoke, rotation, scope, expiry, kill, rollback, closed failures')

} finally {await proxy.dispose()}
