import assert from 'node:assert/strict'
import {readFileSync,readdirSync} from 'node:fs'
import {createRequire} from 'node:module'
import {buildSync} from 'esbuild'
import {randomSecret} from '../integration/ph26/vault.mjs'
const require=createRequire(import.meta.url),{Miniflare,convertV4MiniflareOptions:convert=x=>x}=require('miniflare'),{unstable_splitSqlQuery:split}=require('wrangler');
const t=Date.UTC(2027,0,1),owner='fixture',api='https://owner.invalid',hash=async s=>Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))).toString('hex');
const script=buildSync({stdin:{contents:`import {createApp} from './src/app';import {cutoverFinance} from './src/features/finance/legacyMigration';export default {fetch(req,env){if(new URL(req.url).pathname==='/synthetic-cutover')return cutoverFinance(env.DB,env.FINANCE_DB,'fixture',()=>Number(req.headers.get('x-clock'))).then(Response.json);return createApp({clock:()=>Number(req.headers.get('x-clock'))}).fetch(req,env)}}`,resolveDir:process.cwd()},bundle:true,format:'esm',platform:'browser',write:false}).outputFiles[0].text;
const app=new Miniflare(convert({host:'127.0.0.1',modules:true,compatibilityDate:'2026-11-30',script,d1Databases:['DB','FINANCE_DB'],bindings:{PH26_OWNER:owner,APP_ORIGIN:api,PH26_ENABLED:'true'},outboundService:()=>new Response(null,{status:403})}));
let now=t;
try{
 const db=await app.getD1Database('DB'),fin=await app.getD1Database('FINANCE_DB');
 const migrate=async(d,p)=>d.batch(split(readFileSync(p,'utf8')).map(s=>d.prepare(s)));
 for(const f of readdirSync('migrations').filter(x=>x.endsWith('.sql')).sort())await migrate(db,'migrations/'+f);
 for(const f of ['0012_personal.sql','0013_year.sql'])await migrate(db,'migrations-ph26/'+f);
 await migrate(fin,'migrations-finance/0001_finance.sql');
 await db.prepare('INSERT INTO users VALUES(?,?,?,?)').bind(owner,'UTC',t,t).run();
 await db.prepare("INSERT INTO finance_entries(user_id,id,date,direction,amount_minor,category,title,notes,created_at,updated_at,deleted_at) VALUES (?,?,'2026-12-30','expense',100,'Synthetic','Synthetic','',1,2,?)").bind(owner,'legacy',3).run();
 const id=crypto.randomUUID(),secret=randomSecret(),auth='Bearer phai_owner.'+id+'.'+secret;
 await db.prepare("INSERT INTO ai_grants VALUES(?,?,'personal',?,'PH26',?,?,?,NULL,0,?,?)").bind(id,owner,await hash(secret),JSON.stringify(['calendar.read','calendar.create']),t,t+365*86400000,t,crypto.randomUUID()).run();
 const grantBefore=await db.prepare('SELECT * FROM ai_grants').all();
 const cutover=await app.dispatchFetch(api+'/synthetic-cutover',{headers:{'x-clock':String(now)}});assert.equal(cutover.status,200);assert.equal((await cutover.json()).status,'active');
 const call=(path,body,authorization=auth)=>app.dispatchFetch(api+'/api/v1/ph26/finance/'+path,{method:body===undefined?'GET':'POST',headers:{Authorization:authorization,'Content-Type':'application/json','x-clock':String(now)},body:body===undefined?undefined:JSON.stringify(body)});
 assert.equal((await call('read',{},'Bearer invalid')).status,401);
 let res=await call('read',{});assert.equal(res.status,200);const snap=await res.json();assert.equal(snap.ledger.entries[0].deleted,true);
 const v={generation:snap.generation,revision:snap.revision,key:crypto.randomUUID(),actions:[{kind:'restore',id:'legacy'}]};
 res=await call('change',v);assert.equal(res.status,200);assert.equal((await res.json()).revision,1);
 const stat=await call('stats',{period:'month',anchor:'2026-12-30'});assert.equal(stat.status,200);assert.equal((await stat.json()).expense,100);
 const prep=await call('purge',{phase:'prepare'});assert.equal(prep.status,202);const {operation,token}=await prep.json();
 assert.equal((await call('purge',{phase:'confirm',operation,token:crypto.randomUUID()})).status,409);
 assert.equal((await call('purge',{phase:'confirm',operation,token})).status,200);
 assert.equal((await call('read',{})).status,409);
 assert.equal((await fin.prepare('SELECT count(*) AS n FROM finance_items').first()).n,0);
 assert.equal((await db.prepare('SELECT count(*) AS n FROM finance_entries').first()).n,0);
 assert.deepEqual((await db.prepare('SELECT * FROM ai_grants').all()).results,grantBefore.results);
 assert.equal((await call('purge',{phase:'startNew',operation})).status,200);
 assert.equal((await call('change',v)).status,409);
 await db.prepare('UPDATE ai_grants SET revoked_at=? WHERE id=?').bind(t,id).run();
 assert.equal((await call('read',{})).status,401);
 console.log('PASS #83 real local Workerd + two D1 bindings, legacy, PH26 and purge');
}finally{await app.dispose()}
