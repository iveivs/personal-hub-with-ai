import type {Hono} from 'hono';
import {z} from 'zod';
import type {Env} from '../../types';
import {readJson} from '../../shared/http';
import {hashToken} from '../../auth/sessionRepository';
import {hasScope,type IntegrationPrincipal} from './security';
import {readNutrition,statsNutrition,nutritionChange} from '../nutrition/nutritionSchema';
import {NutritionRepository} from '../nutrition/nutritionRepository';
import {planNutrition,nutritionConflict} from '../nutrition/nutritionPlan';
const active=`g.id=? AND g.user_id=? AND g.version=? AND g.environment='personal'
 AND g.revoked_at IS NULL AND g.created_at<=? AND g.expires_at>?
 AND EXISTS(SELECT 1 FROM json_each(g.scopes) WHERE value='calendar.read')
 AND EXISTS(SELECT 1 FROM json_each(g.scopes) WHERE value='calendar.create')`;
const args=(p:IntegrationPrincipal,now:number)=>[p.grantId,p.userId,p.version,now,now];
const stable=(v:unknown):string=>JSON.stringify(v,(_key,val)=>val&&typeof val==='object'&&!Array.isArray(val)?Object.fromEntries(Object.keys(val).sort().map(k=>[k,val[k]])):val);
type Receipt={digest:string;action:string;item_id:string;version:number};
export function personalNutritionRoutes(app:Hono<Env>,clock:()=>number){
 app.use('/nutrition/*',async(c,next)=>{
  const p=c.get('integration');
  if(p.environment!=='personal'||p.userId!==c.env.PH26_OWNER||!hasScope(p,'calendar.read')||!hasScope(p,'calendar.create'))return c.body(null,403);
  if(new URL(c.req.url).search)return c.body(null,400);await next();
 });
 for(const kind of ['read','stats'] as const)app.post('/nutrition/'+kind,async c=>{
  const raw=await readJson(c),p=c.get('integration'),db=c.env.DB,r=new NutritionRepository(db,p.userId),now=clock(),request=crypto.randomUUID();
  const read=kind==='read'?readNutrition.safeParse(raw):null,stats=kind==='stats'?statsNutrition.safeParse(raw):null;
  if(!read?.success&&!stats?.success)return c.body(null,400);
  const statements=read?.success?[r.readStatement(read.data,request)]:stats?.success?r.statsStatements(stats.data.period,stats.data.anchor,request):[];
  const [audit,auth,...data]=await db.batch([
   db.prepare(`INSERT INTO ph26_nutrition_reads(request_id,grant_id,user_id,at,action) SELECT ?,g.id,g.user_id,?,? FROM ai_grants g WHERE ${active}
    AND (SELECT count(*) FROM ph26_nutrition_reads WHERE user_id=g.user_id AND at>?)<20 AND (SELECT count(*) FROM ph26_nutrition_reads WHERE user_id=g.user_id AND at>?)<120 RETURNING request_id`)
    .bind(request,now,kind,...args(p,now),now-60000,now-3600000),
   db.prepare('SELECT 1 FROM ai_grants g WHERE '+active).bind(...args(p,now)),...statements
  ]);
  if(!audit.results.length)return c.body(null,auth.results.length?429:401);
  if(read?.success)return c.json(r.decodeRead(read.data,data[0].results));
  if(!stats?.success)return c.body(null,400);
  const a=stats.data,out=r.decodeStats(a.period,a.anchor,a.after,a.limit,data.map(x=>x.results));
  return out?c.json(out):c.body(null,503);
 });
 app.post('/nutrition/change',async c=>{
  const p=c.get('integration'),db=c.env.DB,keyParsed=z.uuid().safeParse(c.req.header('Idempotency-Key')),parsed=nutritionChange.safeParse(await readJson(c));
  if(!keyParsed.success||!parsed.success)return c.body(null,400);
  const key=keyParsed.data.toLowerCase(),{action,confirmationToken}=parsed.data,request=crypto.randomUUID(),r=new NutritionRepository(db,p.userId);
  const tokenHash=confirmationToken?await hashToken(confirmationToken):null,actionDigest=await hashToken(stable(action)),digest=await hashToken(stable([actionDigest,tokenHash]));
  const auth=(now:number)=>db.prepare('SELECT 1 FROM ai_grants g WHERE '+active).bind(...args(p,now));
  const receipt=(now:number)=>db.prepare(`SELECT digest,action,item_id,version FROM ph26_nutrition_changes WHERE grant_id=? AND user_id=? AND operation_key=?
   AND EXISTS(SELECT 1 FROM ai_grants g WHERE ${active})`).bind(p.grantId,p.userId,key,...args(p,now));
  const output=(row:Receipt)=>row.digest===digest?c.json({action:row.action,id:row.item_id,version:row.version}):c.body(null,409);
  const now=clock(),[a,old]=await db.batch([auth(now),receipt(now)]);
  if(!a.results.length)return c.body(null,401);
  if(old.results.length)return output(old.results[0] as unknown as Receipt);
  if(action.kind==='positionCreate'&&action.data.source!=='manual'&&!action.data.details)return c.body(null,400);
  const plan=await planNutrition(r,action,now,request);
  if(typeof plan==='number')return c.body(null,plan);
  const at=clock();
  const confirmGuard=`EXISTS(SELECT 1 FROM ph26_nutrition_confirmations WHERE grant_id=g.id AND user_id=g.user_id AND grant_version=g.version
   AND operation_key=? AND digest=? AND token_hash=? AND expires_at>?)`;
  if(plan.protected&&!tokenHash){
   const confirmationToken=crypto.randomUUID(),expiresAt=Math.min(at+300000,p.expiresAt);
   const [,saved,authorized]=await db.batch([
    db.prepare('DELETE FROM ph26_nutrition_confirmations WHERE grant_id=? AND expires_at<=?').bind(p.grantId,at),
    db.prepare(`INSERT INTO ph26_nutrition_confirmations(grant_id,user_id,grant_version,operation_key,digest,token_hash,expires_at)
     SELECT g.id,g.user_id,g.version,?,?,?,? FROM ai_grants g WHERE ${active} AND ${plan.condition}
     AND NOT EXISTS(SELECT 1 FROM ph26_nutrition_changes WHERE grant_id=g.id AND operation_key=?)
     AND (SELECT count(*) FROM ph26_nutrition_confirmations WHERE grant_id=g.id)<30
     ON CONFLICT(grant_id,operation_key) DO UPDATE SET token_hash=excluded.token_hash,expires_at=excluded.expires_at
     WHERE ph26_nutrition_confirmations.digest=excluded.digest AND ph26_nutrition_confirmations.grant_version=excluded.grant_version RETURNING operation_key`)
     .bind(key,actionDigest,await hashToken(confirmationToken),expiresAt,...args(p,at),...plan.args,key),auth(at)
   ]);
   if(!authorized.results.length)return c.body(null,401);
   return saved.results.length?c.json({confirmationToken,expiresAt,preview:plan.preview},202):c.body(null,409);
  }
  if(!plan.protected&&tokenHash)return c.body(null,409);
  const admission=db.prepare(`INSERT INTO ph26_nutrition_changes(grant_id,user_id,operation_key,digest,request_id,at,action,item_id,version)
   SELECT g.id,g.user_id,?,?,?,?,?,?,? FROM ai_grants g WHERE ${active} AND ${plan.condition}
   AND ((?=0 AND NOT EXISTS(SELECT 1 FROM ph26_nutrition_confirmations WHERE grant_id=g.id AND operation_key=?)) OR ${confirmGuard})
   AND (SELECT count(*) FROM ph26_nutrition_changes WHERE user_id=g.user_id AND at>?)<10 AND (SELECT count(*) FROM ph26_nutrition_changes WHERE user_id=g.user_id AND at>?)<30
   ON CONFLICT(grant_id,operation_key) DO NOTHING RETURNING request_id`)
   .bind(key,digest,request,at,action.kind,plan.id,plan.version,...args(p,at),...plan.args,plan.protected?1:0,key,key,actionDigest,tokenHash,at,at-60000,at-3600000);
  const check=plan.table==='meals'?'SELECT updated_at FROM meals WHERE user_id=? AND updated_at=? AND id=?':'SELECT updated_at FROM nutrition_meta WHERE user_id=? AND updated_at=? AND id=? AND kind=?';
  const finalize=db.prepare('UPDATE ph26_nutrition_changes SET version=COALESCE(('+check+'),-1) WHERE request_id=?')
   .bind(p.userId,plan.version,plan.id,...(plan.metaKind?[plan.metaKind]:[]),request);
  const remove=db.prepare('DELETE FROM ph26_nutrition_confirmations WHERE grant_id=? AND operation_key=? AND EXISTS(SELECT 1 FROM ph26_nutrition_changes WHERE request_id=?)').bind(p.grantId,key,request);
  try{
   const all=await db.batch([admission,...plan.writes,finalize,remove,auth(at),receipt(at)]);
   if(!all.at(-2)!.results.length)return c.body(null,401);
   const saved=all.at(-1)!.results[0] as unknown as Receipt|undefined;
   if(saved)return output(saved);
   const quota=await db.prepare('SELECT (SELECT count(*) FROM ph26_nutrition_changes WHERE user_id=? AND at>?)>=10 OR (SELECT count(*) FROM ph26_nutrition_changes WHERE user_id=? AND at>?)>=30 AS limited')
    .bind(p.userId,at-60000,p.userId,at-3600000).first<{limited:number}>();
   return c.body(null,quota?.limited?429:409);
  }catch(e){if(nutritionConflict(e))return c.body(null,409);throw e;}
 });
}
