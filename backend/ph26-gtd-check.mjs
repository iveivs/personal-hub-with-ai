// #58: isolated D1, personal GTD, atomic receipts and confirmation.
import assert from 'node:assert/strict'
import {readFileSync,readdirSync} from 'node:fs'
import {createRequire} from 'node:module'
import {buildSync} from 'esbuild'
import {randomSecret} from '../integration/ph26/vault.mjs'
const require=createRequire(import.meta.url)
const {Miniflare,convertV4MiniflareOptions:convert=x=>x}=require('miniflare')
const {unstable_splitSqlQuery:split}=require('wrangler')
const day=86400000,t=Date.UTC(2027,0,1),owner='fixture',api='https://owner.invalid'
const hash=async s=>Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))).toString('hex')
const script=buildSync({stdin:{contents:`import {createApp} from './src/app'
 export default {fetch(req,env){const now=Number(req.headers.get('x-clock'));return createApp({clock:()=>now}).fetch(req,env)}}`,resolveDir:process.cwd()},bundle:true,format:'esm',platform:'browser',write:false}).outputFiles[0].text
const app=new Miniflare(convert({host:'127.0.0.1',modules:true,compatibilityDate:'2026-11-30',script,
 d1Databases:['DB'],bindings:{PH26_OWNER:owner,APP_ORIGIN:api,PH26_ENABLED:'true'},outboundService:()=>new Response(null,{status:403})}))
let now=t
const call=(path,headers={},body)=>app.dispatchFetch(api+'/api/v1/ph26'+path,{
 headers:{...headers,'x-clock':String(now)},method:body===undefined?'GET':'POST',body,redirect:'manual'})
try{
 const db=await app.getD1Database('DB')
 const run=(s,...a)=>db.prepare(s).bind(...a).run()
 const rows=async s=>(await db.prepare(s).all()).results
 const migrate=async path=>db.batch(split(readFileSync(path,'utf8')).map(s=>db.prepare(s)))
 for(const f of readdirSync('migrations').filter(x=>x.endsWith('.sql')).sort())await migrate('migrations/'+f)
 for(const f of ['0012_personal.sql','0013_year.sql'])await migrate('migrations-ph26/'+f)
 await run('INSERT INTO users VALUES(?,?,?,?)',owner,'UTC',t,t)
 await run('INSERT INTO users VALUES(?,?,?,?)','other','UTC',t,t)
 const session=randomSecret(),cookie='__Host-ph_session='+session,otherSession=randomSecret()
 await run('INSERT INTO web_sessions VALUES(?,?,?,?,NULL)',await hash(session),owner,t,t+30*day)
 await run('INSERT INTO web_sessions VALUES(?,?,?,?,NULL)',await hash(otherSession),'other',t,t+30*day)
 const id=crypto.randomUUID(),secret=randomSecret(),authorization='Bearer phai_owner.'+id+'.'+secret
 const expires=t+365*day
 await run("INSERT INTO ai_grants VALUES(?,?,'personal',?,'PH26',?,?,?,NULL,0,?,?)",
  id,owner,await hash(secret),JSON.stringify(['calendar.read','calendar.create']),t,expires,t,crypto.randomUUID())
 const grantBefore=await rows('SELECT * FROM ai_grants')
 await migrate('migrations-ph26/0014_availability.sql')
 await migrate('migrations-ph26/0015_calendar_changes.sql')
 assert.deepEqual(await rows('SELECT * FROM ai_grants'),grantBefore)
 assert.deepEqual(await rows('PRAGMA foreign_key_check'),[])
 await migrate('migrations-ph26/0016_gtd.sql')
 assert.deepEqual(await rows('SELECT * FROM ai_grants'),grantBefore)
 const headers={authorization,'content-type':'application/json'}
 const read=(query,extra={})=>call('/gtd/read',{...headers,...extra},JSON.stringify(query))
 const mutate=(action,key=crypto.randomUUID(),confirmationToken,extra={})=>call('/gtd/change',{...headers,'Idempotency-Key':key,...extra},JSON.stringify({action,...(confirmationToken?{confirmationToken}:{})}))
 async function result(r,status=200){assert.equal(r.status,status,await r.clone().text());return r.json()}
 async function saved(action,key,token){return result(await mutate(action,key,token))}
 const find=async(entity,id,view)=>{const page=await result(await read({entity,...(view?{view}:{})}));return page.items.find(x=>x.id===id)}
 const otherGrant=crypto.randomUUID(),otherSecret=randomSecret()
 await run("INSERT INTO ai_grants VALUES(?,?,'personal',?,'PH26',?,?,?,NULL,0,?,?)",otherGrant,'other',await hash(otherSecret),JSON.stringify(['calendar.read','calendar.create']),t,expires,t,crypto.randomUUID())
 const bothGrants=await rows('SELECT * FROM ai_grants')
 assert.equal((await read({entity:'tasks'},{authorization:'Bearer phai_owner.'+otherGrant+'.'+otherSecret})).status,401)
 assert.equal((await read({entity:'tasks'},{authorization:authorization.replace('phai_owner','phai_test')})).status,401)
 const privateTask=crypto.randomUUID()
 await run("INSERT INTO tasks(user_id,id,title,status,created_at,updated_at) VALUES(?,?,?,'inbox',?,?)",'other',privateTask,'OTHER SECRET',t,t)
 assert.equal((await read({entity:'tasks'},{authorization:'invalid'})).status,401)
 assert.equal((await read({entity:'tasks'},{cookie})).status,401)
 assert.equal((await mutate({kind:'taskEdit',id:privateTask,version:t,fields:{title:'bad'}})).status,404)
 const project=await saved({kind:'projectCreate',fields:{title:'Fixture project',outcome:'Outcome'}})
 const ctx=await saved({kind:'catalogueCreate',entity:'contexts',name:'Study'})
 const tag=await saved({kind:'catalogueCreate',entity:'tags',name:'Fixture tag'})
 const action={kind:'taskCreate',fields:{title:'Fixture task',notes:'SYNTHETIC PRIVATE',status:'next',due:'2027-01-02',focus:'2027-01-02',urgent:true,projectId:project.id,contextId:ctx.id,tagIds:[tag.id]}}
 const key=crypto.randomUUID(),task=await saved(action,key)
 assert.deepEqual(await saved(action,key),task)
 assert.equal((await mutate({...action,fields:{...action.fields,title:'changed'}},key)).status,409)
 const item=await find('tasks',task.id)
 assert.equal(item.version,task.version);assert.equal(item.notes,action.fields.notes)
 assert.deepEqual(item.tagIds,[tag.id]);assert.equal(item.urgent,true)
 const p=await result(await read({entity:'tasks',dateField:'due',from:'2027-01-02',to:'2027-01-02',urgent:true,tagId:tag.id,projectId:project.id}))
 assert.deepEqual(p.items.map(x=>x.id),[task.id])
 assert.equal((await read({entity:'projects',dateField:'due',from:'2027-01-02'})).status,400)
 assert.equal((await mutate({kind:'projectEdit',id:project.id,version:project.version,fields:{status:'done'}})).status,409)
 const otherTask=await saved({kind:'taskCreate',fields:{title:'Another task'}})
 const page=await result(await read({entity:'tasks',limit:1}));assert.ok(page.nextCursor)
 const page2=await result(await read({entity:'tasks',limit:1,after:page.nextCursor}))
 assert.notEqual(page.items[0].id,page2.items[0].id);assert.equal(page2.nextCursor,null)
 const converted=await saved({kind:'projectConvert',id:otherTask.id,version:otherTask.version,title:'Converted',outcome:'Output',first:'First action'})
 assert.equal(converted.relatedId,otherTask.id)
 const step=await saved({kind:'projectStep',id:converted.id,version:converted.version,title:'Second action'})
 assert.equal((await find('tasks',step.id)).projectId,converted.id)
 now+=60001
 const ordinary=await saved({kind:'taskEdit',id:task.id,version:task.version,fields:{notes:'Updated note',tagIds:[],energy:'high'}})
 assert.equal((await find('tasks',task.id)).version,ordinary.version)
 const move={kind:'taskEdit',id:task.id,version:ordinary.version,fields:{due:'2027-01-03'}}
 async function prepare(action,key){
  const before=await rows('SELECT * FROM tasks'),receipts=await rows('SELECT * FROM ph26_gtd_changes')
  const preview=await result(await mutate(action,key),202)
  assert.deepEqual(await rows('SELECT * FROM tasks'),before)
  assert.deepEqual(await rows('SELECT * FROM ph26_gtd_changes'),receipts)
  assert.equal(preview.preview.id,action.id)
  return preview
 }
 const moveKey=crypto.randomUUID(),preview=await prepare(move,moveKey)
 assert.equal(preview.preview.before.due,'2027-01-02');assert.equal(preview.preview.after.due,'2027-01-03')
 assert.equal((await mutate(move,moveKey,crypto.randomUUID())).status,409)
 assert.equal((await mutate({...move,fields:{due:'2027-01-04'}},moveKey,preview.confirmationToken)).status,409)
 assert.equal((await mutate({...move,fields:{title:'changed'}},moveKey)).status,409)
 assert.equal((await mutate(move,crypto.randomUUID(),preview.confirmationToken)).status,409)
 const moved=await saved(move,moveKey,preview.confirmationToken)
 assert.deepEqual(await saved(move,moveKey,preview.confirmationToken),moved)
 const complete=await saved({kind:'taskComplete',id:task.id,version:moved.version})
 assert.equal((await find('tasks',task.id)).status,'done')
 const reopened=await saved({kind:'taskReopen',id:task.id,version:complete.version})
 assert.equal((await find('tasks',task.id)).status,'next')
 const trash={kind:'taskTrash',id:task.id,version:reopened.version},trashKey=crypto.randomUUID(),trashPreview=await prepare(trash,trashKey)
 now=trashPreview.expiresAt
 assert.equal((await mutate(trash,trashKey,trashPreview.confirmationToken)).status,409)
 const trashKey2=crypto.randomUUID(),fresh=await prepare(trash,trashKey2)
 const trashed=await saved(trash,trashKey2,fresh.confirmationToken)
 assert.equal((await find('tasks',task.id)),undefined)
 assert.ok(await find('tasks',task.id,'trash'))
 const restored=await saved({kind:'taskRestore',id:task.id,version:trashed.version})
 const rename=await saved({kind:'catalogueRename',entity:'contexts',id:ctx.id,version:ctx.version,name:'New context'})
 const remove={kind:'catalogueRemove',entity:'contexts',id:ctx.id,version:rename.version},removeKey=crypto.randomUUID(),removePreview=await prepare(remove,removeKey)
 assert.equal(removePreview.preview.affectedTasks,1)
 const altered=await saved({kind:'taskEdit',id:task.id,version:restored.version,fields:{title:'Updated'}})
 assert.equal((await mutate(remove,removeKey,removePreview.confirmationToken)).status,409)
 const removeKey2=crypto.randomUUID(),removePreview2=await prepare(remove,removeKey2)
 const removed=await saved(remove,removeKey2,removePreview2.confirmationToken)
 assert.equal(removed.version,null);assert.equal((await find('tasks',task.id)).contextId,null)
 assert.ok((await find('tasks',task.id)).version>altered.version)
 assert.deepEqual(await rows('SELECT * FROM ai_grants'),bothGrants)
 assert.deepEqual(await rows('PRAGMA foreign_key_check'),[])
 assert.ok(!JSON.stringify(await rows('SELECT * FROM ph26_gtd_changes')).includes('SYNTHETIC PRIVATE'))
 // New grant scopes have not been added, and old calendar endpoint still works.
 assert.equal((await call('/calendar/events?from=2027-01-01&to=2027-01-02&timezone=UTC',{authorization})).status,200)
 const newest=await find('tasks',task.id),revokeAction={kind:'taskTrash',id:task.id,version:newest.version},revokeKey=crypto.randomUUID(),pending=await prepare(revokeAction,revokeKey)
 await run('UPDATE ai_grants SET revoked_at=?,version=version+1,updated_at=? WHERE id=?',now,now,id)
 assert.equal((await mutate(revokeAction,revokeKey,pending.confirmationToken)).status,401)
 assert.equal((await read({entity:'tasks'})).status,401)
 console.log('PASS #58 GTD full read, filters, CRUD, links, notes, pagination, atomic receipts, confirmation expiry/version/parameters, isolation and revoke')
}finally{await app.dispose()}
