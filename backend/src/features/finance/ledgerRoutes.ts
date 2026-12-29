import {Hono,type Context} from 'hono';
import type {Env} from '../../types';
import {hashToken} from '../../auth/sessionRepository';
import {readSessionCookie} from '../../auth/browserSession';
import {readJson} from '../../shared/http';
import {hasScope} from '../ai/security';
import {emptyLedger,stats,minimum} from '../../../../shared/finance/model';
import {ledgerSchema,mutation,purgeInput,statInput} from './ledgerSchema';
import {applyMutation} from './ledgerPlan';
type Control={generation:string;status:'active'|'purging'|'purged';operation_id:string|null;subject:string|null;challenge_hash:string|null;challenge_expires:number|null;challenge_revision:number|null;retention_until:number|null};
type State={generation:string;revision:number;payload:string;purge_operation:string|null};
const seven=7*86400000;
export function ledgerRoutes(clock=Date.now,personal=false){
 const app=new Hono<Env>();
 const user=(c:Context<Env>)=>personal?c.get('integration').userId:c.get('session').userId;
 const subject=async(c:Context<Env>)=>personal?'grant:'+c.get('integration').grantId+':'+c.get('integration').version:'session:'+await hashToken(readSessionCookie(c)!);
 const control=(c:Context<Env>)=>c.env.DB.prepare('SELECT * FROM finance_control WHERE user_id=?').bind(user(c)).first<Control>();
 const state=(c:Context<Env>)=>c.env.FINANCE_DB!.prepare('SELECT * FROM finance_state WHERE user_id=?').bind(user(c)).first<State>();
 const noLegacy=async(c:Context<Env>)=>!(await c.env.DB.prepare('SELECT 1 FROM finance_entries WHERE user_id=? LIMIT 1').bind(user(c)).first());
 const authorized=async(c:Context<Env>)=>{
  if(!personal)return c.get('session').expiresAt>clock();
  const p=c.get('integration'),now=clock();
  return !!(await c.env.DB.prepare("SELECT 1 FROM ai_grants WHERE id=? AND user_id=? AND version=? AND environment='personal' AND revoked_at IS NULL AND expires_at>? AND created_at<=?").bind(p.grantId,p.userId,p.version,now,now).first());
 };
 app.use('*',async(c,next)=>{
  if(!c.env.FINANCE_DB)return c.json({error:'finance_unavailable'},503);
  if(personal){const p=c.get('integration');if(p.userId!==c.env.PH26_OWNER||!hasScope(p,'calendar.read')||!hasScope(p,'calendar.create'))return c.json({error:'forbidden'},403);}
  if(new URL(c.req.url).search)return c.json({error:'invalid_request'},400);
  if(!await noLegacy(c))return c.json({error:'cutover_required'},503);
  await next();
 });
 async function load(c:Context<Env>){
  const g=await control(c);
  if(!g||g.status!=='active')return null;
  const s=await state(c);
  if(!s||s.generation!==g.generation||s.purge_operation!==null)return null;
  return {g,s,l:ledgerSchema.parse(JSON.parse(s.payload))};
 }
 async function stillActive(c:Context<Env>,generation:string){
  const g=await control(c);return g?.status==='active'&&g.generation===generation&&await authorized(c);
 }
 app.get('/status',async c=>{const g=await control(c);return g?c.json({status:g.status,generation:g.generation,operation:g.operation_id,retentionUntil:g.retention_until}):c.json({error:'cutover_required'},503);});
 const read=async(c:Context<Env>)=>{
  const x=await load(c);if(!x||!await stillActive(c,x.g.generation))return c.json({error:'finance_locked'},409);
  const {receipts:_,...ledger}=x.l;return c.json({generation:x.g.generation,revision:x.s.revision,ledger});
 };
 app.get('/ledger',read);app.post('/read',read);
 app.post('/stats',async c=>{
  const p=statInput.safeParse(await readJson(c));if(!p.success)return c.json({error:'invalid_request'},400);
  const x=await load(c);if(!x)return c.json({error:'finance_locked'},409);
  const out={...stats(x.l,p.data.period,p.data.anchor,p.data.accountId),minimum:minimum(x.l,p.data.anchor)};
  return await stillActive(c,x.g.generation)?c.json(out):c.json({error:'finance_locked'},409);
 });
 app.post('/change',async c=>{
  const p=mutation.safeParse(await readJson(c));if(!p.success)return c.json({error:'invalid_request'},400);
  const x=await load(c),v=p.data;if(!x||x.g.generation!==v.generation)return c.json({error:'finance_locked'},409);
  const digest=await hashToken(JSON.stringify(v)),receiptKey=v.key.toLowerCase(),old=x.l.receipts[receiptKey];
  if(old)return old===digest&&await stillActive(c,x.g.generation)?c.json({revision:x.s.revision,replayed:true}):c.json({error:'conflict'},409);
  if(x.s.revision!==v.revision)return c.json({error:'conflict'},409);
  let ledger;try{ledger=applyMutation(x.l,v);}catch(e){return c.json({error:e instanceof Error&&e.message==='possible_duplicate'?'possible_duplicate':'invalid_reference'},409);}
  ledger.receipts[receiptKey]=digest;
  const payload=JSON.stringify(ledger);
  if(new TextEncoder().encode(payload).length>1500000)return c.json({error:'finance_capacity'},409);
  if(!await stillActive(c,x.g.generation))return c.json({error:'finance_locked'},409);
  const written=await c.env.FINANCE_DB!.prepare('UPDATE finance_state SET payload=?,revision=revision+1 WHERE user_id=? AND generation=? AND revision=? AND purge_operation IS NULL').bind(payload,user(c),x.g.generation,x.s.revision).run();
  if(!written.meta.changes||!await stillActive(c,x.g.generation))return c.json({error:'conflict'},409);
  return c.json({revision:x.s.revision+1,replayed:false});
 });
 app.post('/purge',async c=>{
  const p=purgeInput.safeParse(await readJson(c));if(!p.success)return c.json({error:'invalid_request'},400);
  const v=p.data,g=await control(c),u=user(c),sub=await subject(c),db=c.env.DB,f=c.env.FINANCE_DB!,now=clock();
  if(!g||!await authorized(c))return c.json({error:'finance_unavailable'},503);
  if(v.phase==='prepare'){
   const x=await load(c);if(!x)return c.json({error:'finance_locked'},409);
   const op=crypto.randomUUID(),token=crypto.randomUUID(),expiry=Math.min(now+300000,personal?c.get('integration').expiresAt:c.get('session').expiresAt);
   const r=await db.prepare("UPDATE finance_control SET operation_id=?,subject=?,challenge_hash=?,challenge_expires=?,challenge_revision=? WHERE user_id=? AND generation=? AND status='active'").bind(op,sub,await hashToken(token),expiry,x.s.revision,u,g.generation).run();
   return r.meta.changes?c.json({operation:op,token,expiresAt:expiry,warning:'All finance records, including trash, will be deleted. D1 Time Travel may remain for seven days.'},202):c.json({error:'conflict'},409);
  }
  if(v.phase==='startNew'){
   if(g.status!=='purged'||g.operation_id!==v.operation)return c.json({error:'conflict'},409);
   const s=await state(c);if(!s||s.generation!==g.generation||s.purge_operation!==v.operation||s.payload!==JSON.stringify(emptyLedger()))return c.json({error:'finance_locked'},409);
   const next=crypto.randomUUID();
   // A crash between databases remains fail-closed; requires operator reconciliation.
   const r=await f.prepare('UPDATE finance_state SET generation=?,revision=0,purge_operation=NULL WHERE user_id=? AND generation=? AND purge_operation=?').bind(next,u,g.generation,v.operation).run();
   if(!r.meta.changes)return c.json({error:'conflict'},409);
   const done=await db.prepare("UPDATE finance_control SET generation=?,status='active',operation_id=NULL,subject=NULL WHERE user_id=? AND generation=? AND status='purged' AND operation_id=?").bind(next,u,g.generation,v.operation).run();
   return done.meta.changes?c.json({status:'active'}):c.json({error:'finance_locked'},409);
  }
  if(g.operation_id!==v.operation||g.subject!==sub)return c.json({error:'conflict'},409);
  if(v.phase==='confirm'){
   const s=await state(c);
   if(g.status!=='active'||!s||s.generation!==g.generation||s.revision!==g.challenge_revision||!g.challenge_expires||g.challenge_expires<=now||g.challenge_hash!==await hashToken(v.token))return c.json({error:'conflict'},409);
   const locked=await db.prepare("UPDATE finance_control SET status='purging',challenge_hash=NULL,challenge_expires=NULL,challenge_revision=NULL WHERE user_id=? AND generation=? AND status='active' AND operation_id=? AND subject=? AND challenge_hash=? AND challenge_expires>?").bind(u,g.generation,v.operation,sub,g.challenge_hash,now).run();
   if(!locked.meta.changes)return c.json({error:'conflict'},409);
  }else if(g.status!=='purging')return c.json({error:'conflict'},409);
  const result=await f.prepare('UPDATE finance_state SET payload=?,revision=revision+1,purge_operation=? WHERE user_id=? AND generation=? AND purge_operation IS NULL').bind(JSON.stringify(emptyLedger()),v.operation,u,g.generation).run();
  const after=await state(c);
  if(!after||after.generation!==g.generation||after.purge_operation!==v.operation||after.payload!==JSON.stringify(emptyLedger()))return c.json({error:'finance_locked'},503);
  const retentionUntil=clock()+seven;
  const done=await db.prepare("UPDATE finance_control SET status='purged',retention_until=? WHERE user_id=? AND generation=? AND status='purging' AND operation_id=?").bind(retentionUntil,u,g.generation,v.operation).run();
  if(!done.meta.changes)return c.json({error:'conflict'},409);
  return c.json({status:'purged',retentionUntil,removed:!!result.meta.changes});
 });
 return app;
}
