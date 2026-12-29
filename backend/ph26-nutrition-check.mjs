// #69: nutrition migration, calculation snapshots, owner and consent.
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
 for(const f of readdirSync('migrations').filter(x=>x.endsWith('.sql')&&!x.startsWith('0017')&&!x.startsWith('0019')).sort())await migrate('migrations/'+f)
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
 await migrate('migrations/0017_sleep.sql')
 await migrate('migrations-ph26/0018_sleep_receipts.sql')
 await run("INSERT INTO meals(user_id,id,title,date,time,meal,grams,kcal,protein,fat,carbs,source,notes,created_at,updated_at,deleted_at) VALUES(?,?,'Legacy synthetic','2026-12-30','12:00','lunch',100,123,NULL,0,20,'photo','synthetic',1,2,?)",owner,'old-live',null)
 await run("INSERT INTO meals(user_id,id,title,date,time,meal,grams,kcal,protein,fat,carbs,source,notes,created_at,updated_at,deleted_at) VALUES(?,?,'Legacy synthetic','2026-12-30','12:00','lunch',100,123,NULL,0,20,'photo','synthetic',1,3,?)",owner,'old-trash',3)
 const legacy=await rows('SELECT * FROM meals ORDER BY id')
 await migrate('migrations/0019_nutrition.sql')
 await migrate('migrations-ph26/0020_nutrition_receipts.sql')
 const after=await rows('SELECT * FROM meals ORDER BY id')
 assert.deepEqual(after.map(({meal_no,timezone,details,...r})=>r),legacy)
 assert.notEqual(after[0].meal_no,after[1].meal_no)
 assert.ok(after.every(r=>r.timezone===null&&r.details===null))
 assert.deepEqual(await rows('SELECT * FROM ai_grants'),grantBefore)
 assert.deepEqual(await rows('PRAGMA foreign_key_check'),[])
 const headers={authorization,'content-type':'application/json'}
 const read=(query,extra={})=>call('/nutrition/read',{...headers,...extra},JSON.stringify(query))
 const stats=query=>call('/nutrition/stats',headers,JSON.stringify(query))
 const mutate=(action,key=crypto.randomUUID(),confirmationToken,extra={})=>call('/nutrition/change',{...headers,'Idempotency-Key':key,...extra},JSON.stringify({action,...(confirmationToken?{confirmationToken}:{})}))
 async function result(r,status=200){assert.equal(r.status,status,await r.clone().text());return r.json()}
 const saved=async(action,key,token)=>result(await mutate(action,key,token))
 const find=async(id,view='live')=>(await result(await read({kind:'positions',view,limit:30}))).items.find(x=>x.id===id)
 assert.equal((await read({kind:'positions'},{authorization:'invalid'})).status,401)
 assert.equal((await read({kind:'positions'},{cookie})).status,401)
 assert.deepEqual((await result(await read({kind:'goal'}))).goal,{kcal:null,protein:null,fat:null,carbs:null,mode:'maintain',version:null})
 const basis={kcal:100,protein:10,fat:2,carbs:15,name:'Synthetic oats',brand:'A',characteristics:'variant',unit:'g',measure:100}
 const product=await saved({kind:'productCreate',data:basis})
 assert.equal((await mutate({kind:'productCreate',data:{...basis,name:'SYNTHETIC OATS'}})).status,409)
 await saved({kind:'productCreate',data:{...basis,brand:'B'}})
 const data={title:'Synthetic oats',date:'2027-01-02',time:null,meal:null,grams:150,kcal:150,protein:15,fat:3,carbs:22.5,source:'manual',notes:'',mealNo:1,timezone:'Europe/Moscow',details:{quantity:150,unit:'g',basis,productId:product.id,factor:null,approximate:false,reason:'Synthetic label'}}
 const create={kind:'positionCreate',data},key=crypto.randomUUID(),first=await saved(create,key)
 assert.deepEqual(await saved(create,key),first)
 assert.equal((await mutate(create)).status,409)
 assert.equal((await mutate({kind:'positionCreate',data:{...data,kcal:151}})).status,400)
 const unknown=await saved({kind:'positionCreate',data:{...data,title:'Synthetic coffee',grams:null,kcal:null,protein:null,fat:0,carbs:null,details:null}})
 const updated=await saved({kind:'productEdit',id:product.id,version:product.version,data:{...basis,kcal:200}})
 assert.equal((await find(first.id)).kcal,150)
 assert.equal((await find(first.id)).details.basis.kcal,100)
 const daily=await result(await stats({period:'day',anchor:data.date}))
 assert.equal(daily.summary.days,1);assert.equal(daily.days[0].positions,2);assert.equal(daily.days[0].totals.kcal.value,150);assert.equal(daily.days[0].totals.kcal.known,1);assert.equal(daily.summary.nutrients.kcal.averageComplete,null)
 await saved({kind:'goalSet',version:null,data:{kcal:200,protein:null,fat:null,carbs:null,mode:'maintain'}})
 await saved({kind:'daySet',day:data.date,version:null,complete:true})
 assert.equal((await result(await stats({period:'rolling7',anchor:'2027-01-05'}))).summary.days,2) // includes preserved 30 Dec record
 assert.equal((await result(await stats({period:'rolling7',anchor:'2027-01-08'}))).summary.days,1) // excludes December, missing dates are not zero
 const edit={kind:'positionEdit',id:first.id,version:first.version,data:{...data,date:'2027-01-03',mealNo:2}},moveKey=crypto.randomUUID()
 const before=await rows('SELECT * FROM meals')
 const pending=await result(await mutate(edit,moveKey),202)
 assert.deepEqual(await rows('SELECT * FROM meals'),before)
 assert.equal((await mutate({...edit,data:{...edit.data,date:'2027-01-04'}},moveKey,pending.confirmationToken)).status,409)
 now+=60001
 const moved=await saved(edit,moveKey,pending.confirmationToken)
 assert.equal((await find(first.id)).date,'2027-01-03')
 const trash={kind:'positionTrash',id:first.id,version:moved.version},trashKey=crypto.randomUUID()
 const preview=await result(await mutate(trash,trashKey),202)
 const trashed=await saved(trash,trashKey,preview.confirmationToken)
 assert.equal((await find(first.id,'trash')).id,first.id)
 const restored=await saved({kind:'positionRestore',id:first.id,version:trashed.version})
 assert.equal((await find(first.id)).version,restored.version)
 const productTrash={kind:'productTrash',id:product.id,version:updated.version},pkey=crypto.randomUUID(),pp=await result(await mutate(productTrash,pkey),202)
 await saved(productTrash,pkey,pp.confirmationToken)
 assert.equal((await find(first.id)).details.basis.kcal,100)
 const browser=await app.dispatchFetch(api+'/api/v1/meals/'+first.id,{headers:{cookie,'x-clock':String(now)}})
 assert.equal(browser.status,200);assert.equal((await browser.json()).kcal,150)
 const other=await app.dispatchFetch(api+'/api/v1/meals/'+first.id,{headers:{cookie:'__Host-ph_session='+otherSession,'x-clock':String(now)}})
 assert.equal(other.status,404)
 const revokeKey=crypto.randomUUID(),revokeAction={kind:'positionTrash',id:first.id,version:restored.version},revoke=await result(await mutate(revokeAction,revokeKey),202)
 await run('UPDATE ai_grants SET revoked_at=?,updated_at=?,version=version+1 WHERE id=?',now,now,id)
 assert.equal((await mutate(revokeAction,revokeKey,revoke.confirmationToken)).status,401)
 console.log('PASS #69 legacy nutrition, snapshot, group, unknown values, coverage, duplicate, CAS, confirmation, owner and revoke')
}finally{await app.dispose()}
