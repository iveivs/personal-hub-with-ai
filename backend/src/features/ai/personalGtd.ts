import type {Hono} from 'hono';
import {z} from 'zod';
import type {Env} from '../../types';
import {readJson} from '../../shared/http';
import {hashToken} from '../../auth/sessionRepository';
import {hasScope,type IntegrationPrincipal} from './security';
import {mapTask,taskColumns,type TaskRow} from '../tasks/taskRepository';
import {readGtd,changeGtd,type GtdRead} from './personalGtdSchema';
import {planGtd} from './personalGtdPlan';

const active=`g.id=? AND g.user_id=? AND g.version=? AND g.environment='personal'
 AND g.revoked_at IS NULL AND g.created_at<=? AND g.expires_at>?
 AND EXISTS(SELECT 1 FROM json_each(g.scopes) WHERE value='calendar.read')
 AND EXISTS(SELECT 1 FROM json_each(g.scopes) WHERE value='calendar.create')`;
const args=(p:IntegrationPrincipal,now:number)=>[p.grantId,p.userId,p.version,now,now];
const allowed=(p:IntegrationPrincipal,owner:string|undefined)=>p.environment==='personal'&&p.userId===owner&&hasScope(p,'calendar.read')&&hasScope(p,'calendar.create');
const stable=(v:unknown):string=>JSON.stringify(v,(_key,val)=>val&&typeof val==='object'&&!Array.isArray(val)?Object.fromEntries(Object.keys(val).sort().map(k=>[k,val[k]])):val);
type Receipt={digest:string;entity:string;item_id:string;version:number|null;related_id:string|null;related_version:number|null;action:string};
function selectGtd(db:D1Database,user:string,q:GtdRead,request:string){
 const table=q.entity,columns=table==='tasks'?taskColumns:table==='projects'?'id,title,outcome,status,created_at AS createdAt,updated_at AS version':'id,name,updated_at AS version';
 const conditions=['user_id=?','(? IS NULL OR id>?)','EXISTS(SELECT 1 FROM ph26_gtd_reads WHERE request_id=?)'];
 const values:(string|number|null)[]=[user,q.after??null,q.after??null,request];
 const add=(sql:string,...params:(string|number|null)[])=>{conditions.push(sql);values.push(...params);};
 if(table==='tasks'){
  add(q.view==='trash'?'deleted_at IS NOT NULL':'deleted_at IS NULL');
  if(q.status!==undefined)add('status=?',q.status);
  if(q.projectId!==undefined)add('project_id IS ?',q.projectId);
  if(q.contextId!==undefined)add('context_id IS ?',q.contextId);
  if(q.tagId!==undefined)add('EXISTS(SELECT 1 FROM task_tags WHERE task_tags.user_id=tasks.user_id AND task_tags.task_id=tasks.id AND tag_id=?)',q.tagId);
  if(q.urgent!==undefined)add('urgent=?',q.urgent?1:0);
  if(q.dateField){if(q.from)add(q.dateField+'>=?',q.from);if(q.to)add(q.dateField+'<=?',q.to);}
  if(q.text)add('(instr(title,?)>0 OR instr(notes,?)>0)',q.text,q.text);
 }else{
  if(table==='projects'&&q.projectStatus)add('status=?',q.projectStatus);
  if(q.text)add(table==='projects'?'(instr(title,?)>0 OR instr(outcome,?)>0)':'instr(name,?)>0',...(table==='projects'?[q.text,q.text]:[q.text]));
 }
 return db.prepare('SELECT '+columns+' FROM '+table+' WHERE '+conditions.join(' AND ')+' ORDER BY id LIMIT ?').bind(...values,q.limit+1);
}
export function gtdRoutes(app:Hono<Env>,clock:()=>number){
 app.use('/gtd/*',async(c,next)=>{
  if(!allowed(c.get('integration'),c.env.PH26_OWNER))return c.body(null,403);
  if(new URL(c.req.url).search)return c.body(null,400);
  await next();
 });
 app.post('/gtd/read',async c=>{
  const parsed=readGtd.safeParse(await readJson(c));
  if(!parsed.success)return c.body(null,400);
  const p=c.get('integration'),db=c.env.DB,q=parsed.data,now=clock(),request=crypto.randomUUID();
  const [audit,auth,rows]=await db.batch([
   db.prepare(`INSERT INTO ph26_gtd_reads(request_id,grant_id,user_id,at,entity)
    SELECT ?,g.id,g.user_id,?,? FROM ai_grants g WHERE ${active}
    AND (SELECT count(*) FROM ph26_gtd_reads WHERE user_id=g.user_id AND at>?)<20
    AND (SELECT count(*) FROM ph26_gtd_reads WHERE user_id=g.user_id AND at>?)<120 RETURNING request_id`)
    .bind(request,now,q.entity,...args(p,now),now-60000,now-3600000),
   db.prepare('SELECT 1 FROM ai_grants g WHERE '+active).bind(...args(p,now)),
   selectGtd(db,p.userId,q,request)
  ]);
  if(!audit.results.length)return c.body(null,auth.results.length?429:401);
  const raw=rows.results.slice(0,q.limit),items=q.entity==='tasks'?raw.map(r=>mapTask(r as unknown as TaskRow)):raw;
  const nextCursor=rows.results.length>q.limit?(raw.at(-1) as {id:string}).id:null;
  return c.json({entity:q.entity,items,nextCursor});
 });
 app.post('/gtd/change',async c=>{
  const p=c.get('integration'),db=c.env.DB,k=z.uuid().safeParse(c.req.header('Idempotency-Key')),parsed=changeGtd.safeParse(await readJson(c));
  if(!parsed.success||!k.success)return c.body(null,400);
  const key=k.data.toLowerCase(),{action,confirmationToken}=parsed.data,request=crypto.randomUUID();
  const tokenHash=confirmationToken?await hashToken(confirmationToken):null;
  const digest=await hashToken(stable([action,tokenHash]));
  const auth=(now:number)=>db.prepare('SELECT 1 FROM ai_grants g WHERE '+active).bind(...args(p,now));
  const receipt=(now:number)=>db.prepare(`SELECT digest,entity,item_id,version,related_id,related_version,action FROM ph26_gtd_changes
    WHERE grant_id=? AND user_id=? AND operation_key=? AND EXISTS(SELECT 1 FROM ai_grants g WHERE ${active})`)
    .bind(p.grantId,p.userId,key,...args(p,now));
  const output=(r:Receipt)=>r.digest===digest?c.json({action:r.action,entity:r.entity,id:r.item_id,version:r.version,relatedId:r.related_id,relatedVersion:r.related_version}):c.body(null,409);
  const now=clock(),[a,old]=await db.batch([auth(now),receipt(now)]);
  if(!a.results.length)return c.body(null,401);
  if(old.results.length)return output(old.results[0] as unknown as Receipt);
  const plan=await planGtd(db,p.userId,action,now,request);
  if(typeof plan==='number')return c.body(null,plan);
  const actionDigest=await hashToken(stable([action,plan.snapshot]));
  const confirmGuard=`EXISTS(SELECT 1 FROM ph26_gtd_confirmations WHERE grant_id=g.id AND user_id=g.user_id AND grant_version=g.version
   AND operation_key=? AND digest=? AND token_hash=? AND expires_at>?)`;
  const at=clock();
  if(plan.protected&&!tokenHash){
   const confirmationToken=crypto.randomUUID(),expiresAt=Math.min(at+300000,p.expiresAt);
   const [,saved,authorized]=await db.batch([
    db.prepare('DELETE FROM ph26_gtd_confirmations WHERE grant_id=? AND expires_at<=?').bind(p.grantId,at),
    db.prepare(`INSERT INTO ph26_gtd_confirmations(grant_id,user_id,grant_version,operation_key,digest,token_hash,expires_at)
     SELECT g.id,g.user_id,g.version,?,?,?,? FROM ai_grants g WHERE ${active} AND ${plan.condition}
     AND NOT EXISTS(SELECT 1 FROM ph26_gtd_changes WHERE grant_id=g.id AND operation_key=?)
     AND (SELECT count(*) FROM ph26_gtd_confirmations WHERE grant_id=g.id)<30
     ON CONFLICT(grant_id,operation_key) DO UPDATE SET token_hash=excluded.token_hash,expires_at=excluded.expires_at
     WHERE ph26_gtd_confirmations.digest=excluded.digest AND ph26_gtd_confirmations.grant_version=excluded.grant_version RETURNING operation_key`)
     .bind(key,actionDigest,await hashToken(confirmationToken),expiresAt,...args(p,at),...plan.args,key),
    auth(at)
   ]);
   if(!authorized.results.length)return c.body(null,401);
   return saved.results.length?c.json({confirmationToken,expiresAt,preview:plan.preview},202):c.body(null,409);
  }
  if(!plan.protected&&tokenHash)return c.body(null,409);
  const admission=db.prepare(`INSERT INTO ph26_gtd_changes(grant_id,user_id,operation_key,digest,request_id,at,action,entity,item_id,version,related_id,related_version)
   SELECT g.id,g.user_id,?,?,?,?,?,?,?,?,?,? FROM ai_grants g WHERE ${active} AND ${plan.condition}
   AND ((?=0 AND NOT EXISTS(SELECT 1 FROM ph26_gtd_confirmations WHERE grant_id=g.id AND operation_key=?)) OR ${confirmGuard})
   AND (SELECT count(*) FROM ph26_gtd_changes WHERE user_id=g.user_id AND at>?)<10
   AND (SELECT count(*) FROM ph26_gtd_changes WHERE user_id=g.user_id AND at>?)<30
   ON CONFLICT(grant_id,operation_key) DO NOTHING RETURNING request_id`)
   .bind(key,digest,request,at,action.kind,plan.entity,plan.id,-1,plan.relatedId,plan.relatedId===null?null:-1,...args(p,at),...plan.args,plan.protected?1:0,key,key,actionDigest,tokenHash,at,at-60000,at-3600000);
  // Actual post-trigger version (including tag changes) and affected task version.
  // A missing expected target fails a CHECK and rolls back the entire D1 batch.
  const version=plan.removed?'CASE WHEN EXISTS(SELECT 1 FROM '+plan.entity+' WHERE user_id=? AND id=?) THEN -2 ELSE NULL END':
   'COALESCE((SELECT updated_at FROM '+plan.entity+' WHERE user_id=? AND id=?),-2)';
  const finalize=db.prepare('UPDATE ph26_gtd_changes SET version='+version+',related_version=CASE WHEN related_id IS NULL THEN NULL ELSE (SELECT updated_at FROM tasks WHERE user_id=? AND id=related_id) END WHERE request_id=?')
   .bind(p.userId,plan.id,p.userId,request);
  const removePending=db.prepare('DELETE FROM ph26_gtd_confirmations WHERE grant_id=? AND operation_key=? AND EXISTS(SELECT 1 FROM ph26_gtd_changes WHERE request_id=?)').bind(p.grantId,key,request);
  const all=await db.batch([admission,...plan.writes,finalize,removePending,auth(at),receipt(at)]);
  if(!all.at(-2)!.results.length)return c.body(null,401);
  const saved=all.at(-1)!.results[0] as unknown as Receipt|undefined;
  if(saved)return output(saved);
  // No admission: CAS, parameters, references, confirmation or quota failed.
  const quota=await db.prepare('SELECT (SELECT count(*) FROM ph26_gtd_changes WHERE user_id=? AND at>?)>=10 OR (SELECT count(*) FROM ph26_gtd_changes WHERE user_id=? AND at>?)>=30 AS limited')
   .bind(p.userId,at-60000,p.userId,at-3600000).first<{limited:number}>();
  return c.body(null,quota?.limited?429:409);
 });
}
