// #70: activity migration, catalogue, progress and consent.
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
 for(const f of readdirSync('migrations').filter(x=>x.endsWith('.sql')&&!x.startsWith('0017')&&!x.startsWith('0019')&&!x.startsWith('0021')).sort())await migrate('migrations/'+f)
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
 await migrate('migrations/0019_nutrition.sql')
 await migrate('migrations-ph26/0020_nutrition_receipts.sql')
 await run("INSERT INTO workouts(user_id,id,date,title,type,minutes,kcal,average_bpm,notes,source,external_id,created_at,updated_at,deleted_at,write_nonce) VALUES(?,?,'2026-12-30','Legacy synthetic','strength',35,NULL,100,'synthetic','manual',NULL,1,2,?,?)",owner,'old-live',null,'nonce-a')
 await run("INSERT INTO workouts(user_id,id,date,title,type,minutes,kcal,average_bpm,notes,source,external_id,created_at,updated_at,deleted_at,write_nonce) VALUES(?,?,'2026-12-30','Legacy imported','cardio',20,NULL,NULL,'synthetic','apple_health','fixture-external',1,3,?,?)",owner,'old-trash',3,'nonce-b')
 await run("INSERT INTO workout_sets(user_id,workout_id,id,position,exercise_name,exercise_key,reps,kg,minutes) VALUES(?,?,?,0,'Legacy exercise','legacy exercise',10,20,NULL)",owner,'old-live','legacy-set')
 const legacy=await rows('SELECT * FROM workouts ORDER BY id'),legacySets=await rows('SELECT * FROM workout_sets ORDER BY workout_id,id')
 await migrate('migrations/0021_activity.sql')
 await migrate('migrations-ph26/0022_activity_receipts.sql')
 const after=await rows('SELECT * FROM workouts ORDER BY id')
 assert.deepEqual(after.map(({activity_type,local_time,timezone,muscle_groups,distance_km,provenance,fingerprint,...r})=>r),legacy)
 assert.ok(after.every(r=>r.timezone===null&&r.muscle_groups===null&&r.fingerprint===null))
 assert.deepEqual((await rows('SELECT * FROM workout_sets ORDER BY workout_id,id')).map(({exercise_id,...r})=>r),legacySets)
 assert.deepEqual(await rows('SELECT * FROM ai_grants'),grantBefore)
 assert.deepEqual(await rows('PRAGMA foreign_key_check'),[])
 const headers={authorization,'content-type':'application/json'}
 const read=(query,extra={})=>call('/activity/read',{...headers,...extra},JSON.stringify(query))
 const stats=query=>call('/activity/stats',headers,JSON.stringify(query))
 const mutate=(action,key=crypto.randomUUID(),confirmationToken,extra={})=>call('/activity/change',{...headers,'Idempotency-Key':key,...extra},JSON.stringify({action,...(confirmationToken?{confirmationToken}:{})}))
 async function result(r,status=200){assert.equal(r.status,status,await r.clone().text());return r.json()}
 const saved=async(action,key,token)=>result(await mutate(action,key,token))
 const find=async(id,view='live')=>(await result(await read({kind:'activities',view,limit:30}))).items.find(x=>x.id===id)
 assert.equal((await read({kind:'activities'},{authorization:'invalid'})).status,401)
 assert.equal((await read({kind:'activities'},{cookie})).status,401)
 const draft={date:'2027-01-02',title:'Synthetic cardio',type:'cardio',minutes:20,kcal:null,bpm:null,notes:'',sets:[],time:null,timezone:'Europe/Moscow',muscleGroups:null,distanceKm:null,provenance:null}
 const a={kind:'activityCreate',data:draft},key=crypto.randomUUID(),cardio=await saved(a,key)
 assert.deepEqual(await saved(a,key),cardio);assert.equal((await mutate(a)).status,409)
 assert.equal((await mutate({...a,data:{...draft,minutes:21}},key)).status,409)
 const drums=await saved({kind:'activityCreate',data:{...draft,title:'Synthetic drums',type:'drums',minutes:45,provenance:{minutes:{source:'reported',approximate:true,reason:'Synthetic estimate'}}}})
 const rehearsal=await saved({kind:'activityCreate',data:{...draft,title:'Synthetic rehearsal',type:'rehearsal',minutes:null}})
 assert.equal((await find(drums.id)).type,'drums');assert.equal((await find(rehearsal.id)).minutes,null)
 assert.equal((await mutate({kind:'activityCreate',data:{...draft,type:'strength'}})).status,400)
 const exercise={name:'Synthetic row',aliases:['Synthetic pull'],groups:['Back']},catalogue=await saved({kind:'exerciseCreate',data:exercise})
 assert.equal((await mutate({kind:'exerciseCreate',data:{...exercise,name:'SYNTHETIC ROW'}})).status,409)
 assert.equal((await result(await read({kind:'exercises',query:'synthetic pull'}))).items[0].id,catalogue.id)
 const strengthData={...draft,title:'Synthetic strength',type:'strength',muscleGroups:['Back'],minutes:60,sets:[{id:'one',name:'Synthetic pull',kg:40,reps:8,minutes:null},{id:'two',name:'Synthetic row',kg:null,reps:null,minutes:null}]}
 const strength=await saved({kind:'activityCreate',data:strengthData})
 const stored=await find(strength.id);assert.equal(stored.sets[0].exerciseId,catalogue.id);assert.equal(stored.sets[1].exerciseId,catalogue.id);assert.equal(stored.sets[1].reps,null)
 const changed=await saved({kind:'exerciseEdit',id:catalogue.id,version:catalogue.version,data:{...exercise,name:'Synthetic renamed'}})
 assert.equal((await find(strength.id)).sets[0].name,'Synthetic pull')
 const another=await saved({kind:'exerciseCreate',data:{name:'Synthetic alternate',aliases:['Synthetic pull'],groups:['Shoulders']}})
 assert.equal((await mutate({kind:'activityCreate',data:{...strengthData,title:'Ambiguous workout'}})).status,409)
 const stat=await result(await stats({period:'day',anchor:draft.date}))
 assert.equal(stat.summary.count,4);assert.equal(stat.summary.training.count,2);assert.equal(stat.summary.training.minutes,80);assert.equal(stat.summary.other.count,2);assert.equal(stat.summary.other.minutes,45);assert.equal(stat.summary.other.timed,1)
 assert.equal(stat.summary.groups[0].count,1);assert.equal(stat.summary.approximateActivities,1)
 const progress=stat.days[0].exercises[0];assert.equal(progress.exerciseId,catalogue.id);assert.equal(progress.maxKg,40);assert.equal(progress.knownReps,1);assert.equal(progress.sets,2)
 assert.equal((await result(await stats({period:'rolling7',anchor:'2027-01-08'}))).summary.days,1)
 assert.equal((await result(await stats({period:'rolling7',anchor:'2027-01-05'}))).summary.days,2)
 const move={kind:'activityEdit',id:strength.id,version:strength.version,data:{...strengthData,date:'2027-01-03',sets:[{...strengthData.sets[0],exerciseId:catalogue.id}]}},moveKey=crypto.randomUUID()
 const before=await rows('SELECT * FROM workouts')
 const pending=await result(await mutate(move,moveKey),202)
 assert.equal(pending.preview.removedSets.length,1);assert.deepEqual(await rows('SELECT * FROM workouts'),before)
 assert.equal((await mutate({...move,data:{...move.data,date:'2027-01-04'}},moveKey,pending.confirmationToken)).status,409)
 now+=60001
 const moved=await saved(move,moveKey,pending.confirmationToken);assert.equal((await find(strength.id)).date,'2027-01-03')
 const trash={kind:'activityTrash',id:strength.id,version:moved.version},trashKey=crypto.randomUUID(),preview=await result(await mutate(trash,trashKey),202)
 const trashed=await saved(trash,trashKey,preview.confirmationToken);assert.equal((await find(strength.id,'trash')).id,strength.id)
 const restored=await saved({kind:'activityRestore',id:strength.id,version:trashed.version});assert.equal((await find(strength.id)).version,restored.version)
 const et={kind:'exerciseTrash',id:catalogue.id,version:changed.version},ek=crypto.randomUUID(),ep=await result(await mutate(et,ek),202)
 const archived=await saved(et,ek,ep.confirmationToken);assert.equal((await find(strength.id)).sets[0].exerciseId,catalogue.id)
 await saved({kind:'exerciseRestore',id:catalogue.id,version:archived.version})
 const browser=await app.dispatchFetch(api+'/api/v1/workouts/'+strength.id,{headers:{cookie,'x-clock':String(now)}})
 assert.equal(browser.status,200);assert.equal((await browser.json()).sets[0].exerciseId,catalogue.id)
 const other=await app.dispatchFetch(api+'/api/v1/workouts/'+strength.id,{headers:{cookie:'__Host-ph_session='+otherSession,'x-clock':String(now)}})
 assert.equal(other.status,404)
 const revokeKey=crypto.randomUUID(),revokeAction={kind:'activityTrash',id:strength.id,version:restored.version},revoke=await result(await mutate(revokeAction,revokeKey),202)
 await run('UPDATE ai_grants SET revoked_at=?,updated_at=?,version=version+1 WHERE id=?',now,now,id)
 assert.equal((await mutate(revokeAction,revokeKey,revoke.confirmationToken)).status,401)
 console.log('PASS #70 activity migration, owner, aliases, grouping, progress, unknowns, CAS, preview, restore and revoke')
}finally{await app.dispose()}
