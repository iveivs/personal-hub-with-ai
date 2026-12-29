import {Hono,type Context} from 'hono';
import type {Env} from '../../types';
import {hashToken} from '../../auth/sessionRepository';
import {readSessionCookie} from '../../auth/browserSession';
import {readJson} from '../../shared/http';
import {hasScope} from '../ai/security';
import {stats,minimum,upcoming,planned} from '../../../../shared/finance/model';
import {mutation,purgeInput,statInput,readInput} from './ledgerSchema';
import {applyMutation,needsConfirmation} from './ledgerPlan';
import {financeState,snapshot,receipt,commit,erase,inflate,type Item} from './ledgerStore';
type Control={generation:string;status:'migrating'|'active'|'purging'|'purged'|'starting';operation_id:string|null;subject:string|null;challenge_hash:string|null;challenge_expires:number|null;challenge_revision:number|null;retention_until:number|null;next_generation:string|null;admission:number};
const seven=7*86400000;
export function ledgerRoutes(clock=Date.now,personal=false){
 const app=new Hono<Env>();
 const user=(c:Context<Env>)=>personal?c.get('integration').userId:c.get('session').userId;
 const subject=async(c:Context<Env>)=>personal?'grant:'+c.get('integration').grantId+':'+c.get('integration').version:'session:'+await hashToken(readSessionCookie(c)!);
 const control=(c:Context<Env>)=>c.env.DB.prepare('SELECT * FROM finance_control WHERE user_id=?').bind(user(c)).first<Control>();
 const state=(c:Context<Env>)=>financeState(c.env.FINANCE_DB!,user(c));
 // Authorization is checked in the same SQL statement as admission or gate transition.
 async function predicate(c:Context<Env>){
  const now=clock(),u=user(c);
  if(personal){const p=c.get('integration');return {sql:"EXISTS(SELECT 1 FROM ai_grants WHERE id=? AND user_id=? AND version=? AND environment='personal' AND revoked_at IS NULL AND expires_at>? AND created_at<=? AND EXISTS(SELECT 1 FROM json_each(scopes) WHERE value='calendar.read') AND EXISTS(SELECT 1 FROM json_each(scopes) WHERE value='calendar.create'))",args:[p.grantId,u,p.version,now,now]};}
  return {sql:'EXISTS(SELECT 1 FROM web_sessions WHERE token_hash=? AND user_id=? AND revoked_at IS NULL AND expires_at>?)',args:[await hashToken(readSessionCookie(c)!),u,now]};
 }
 async function authorized(c:Context<Env>){const p=await predicate(c);return !!await c.env.DB.prepare('SELECT 1 WHERE '+p.sql).bind(...p.args).first();}
 async function transition(c:Context<Env>,set:string,where:string,args:unknown[]){
  const p=await predicate(c);
  return c.env.DB.prepare('UPDATE finance_control SET '+set+' WHERE '+where+' AND '+p.sql+' RETURNING *').bind(...args,...p.args).first<Control>();
 }
 app.use('*',async(c,next)=>{
  if(!c.env.FINANCE_DB)return c.json({error:'finance_unavailable'},503);
  if(personal){const p=c.get('integration');if(p.userId!==c.env.PH26_OWNER||!hasScope(p,'calendar.read')||!hasScope(p,'calendar.create'))return c.json({error:'forbidden'},403);}
  if(new URL(c.req.url).search)return c.json({error:'invalid_request'},400);
  if(!await authorized(c))return c.json({error:'unauthorized'},401);
  if(await c.env.DB.prepare('SELECT 1 FROM finance_entries WHERE user_id=? LIMIT 1').bind(user(c)).first())return c.json({error:'cutover_required'},503);
  if(personal){const window=Math.floor(clock()/60000),rate=await transition(c,'rate_count=CASE WHEN rate_window=? THEN rate_count+1 ELSE 1 END,rate_window=?','user_id=? AND (rate_window<>? OR rate_count<20)',[window,window,user(c),window]);if(!rate)return c.json({error:'rate_limited'},429);}
  await next();
 });
 async function load(c:Context<Env>){
  const g=await control(c);if(!g||g.status!=='active')return null;
  const x=await snapshot(c.env.FINANCE_DB!,user(c));
  if(!x||x.s.generation!==g.generation||x.s.purge_operation!==null)return null;
  return {g,...x};
 }
 async function stillActive(c:Context<Env>,generation:string){
  const g=await control(c);return g?.status==='active'&&g.generation===generation&&await authorized(c);
 }
 app.get('/status',async c=>{const g=await control(c);return g?c.json({status:g.status,generation:g.generation,operation:g.operation_id,retentionUntil:g.retention_until}):c.json({error:'cutover_required'},503);});
 const read=async(c:Context<Env>)=>{
  const x=await load(c);if(!x||!await stillActive(c,x.g.generation))return c.json({error:'finance_locked'},409);
  const {receipts:_,...ledger}=x.l;return c.json({generation:x.g.generation,revision:x.s.revision,ledger});
 };
 app.get('/ledger',read);
 app.post('/read',async c=>{
  const p=readInput.safeParse(await readJson(c));if(!p.success)return c.json({error:'invalid_request'},400);
  const v=p.data,g=await control(c),u=user(c),f=c.env.FINANCE_DB!;if(g?.status!=='active')return c.json({error:'finance_locked'},409);
  const [kind,id]=v.after?.split(':')??['',''];
  const [head,page,setting]=await f.batch([
   f.prepare('SELECT * FROM finance_state WHERE user_id=?').bind(u),
   f.prepare("SELECT kind,id,payload FROM finance_items WHERE user_id=? AND kind NOT IN ('receipts','settings') AND (kind,id)>(?,?) ORDER BY kind,id LIMIT ?").bind(u,kind,id,v.limit+1),
   f.prepare("SELECT kind,id,payload FROM finance_items WHERE user_id=? AND kind='settings' AND id='default'").bind(u)
  ]);
  const s=head.results[0] as unknown as Awaited<ReturnType<typeof state>>;
  if(!s||s.generation!==g.generation||s.purge_operation!==null||v.after&&(v.generation!==s.generation||v.revision!==s.revision))return c.json({error:'conflict'},409);
  const items=page.results as unknown as Item[],part=items.slice(0,v.limit),last=part.at(-1),{receipts:_,...ledger}=inflate([...part,...setting.results as unknown as Item[]]);
  if(!await stillActive(c,g.generation))return c.json({error:'finance_locked'},409);
  return c.json({generation:s.generation,revision:s.revision,ledger,nextCursor:items.length>v.limit&&last?last.kind+':'+last.id:null});
 });
 app.post('/stats',async c=>{
  const p=statInput.safeParse(await readJson(c));if(!p.success)return c.json({error:'invalid_request'},400);
  const x=await load(c);if(!x)return c.json({error:'finance_locked'},409);
  const out={...stats(x.l,p.data.period,p.data.anchor,p.data.accountId),minimum:minimum(x.l,p.data.anchor),upcoming:upcoming(x.l,p.data.anchor),planned:planned(x.l,p.data.period,p.data.anchor)};
  return await stillActive(c,x.g.generation)?c.json(out):c.json({error:'finance_locked'},409);
 });
 app.post('/change',async c=>{
  const p=mutation.safeParse(await readJson(c));if(!p.success)return c.json({error:'invalid_request'},400);
  const x=await load(c),v=p.data,u=user(c),f=c.env.FINANCE_DB!,sub=await subject(c);if(!x||x.g.generation!==v.generation)return c.json({error:'finance_locked'},409);
  const {confirmationToken,...body}=v,digest=await hashToken(JSON.stringify(body)),key=v.key.toLowerCase(),old=await receipt(f,u,key);
  if(old)return old===digest&&await stillActive(c,x.g.generation)?c.json({revision:x.s.revision,replayed:true}):c.json({error:'conflict'},409);
  if(x.s.revision!==v.revision)return c.json({error:'conflict'},409);
  let ledger;try{ledger=applyMutation(x.l,v);}catch(e){return c.json({error:e instanceof Error&&e.message==='possible_duplicate'?'possible_duplicate':'invalid_reference'},409);}
  const protectedAction=needsConfirmation(x.l,v);
  if(protectedAction){
   if(!confirmationToken){
    const token=crypto.randomUUID(),expires=clock()+300000;
    // Challenge insert is gated by target generation/revision; purge clears all challenges.
    const r=await f.prepare("INSERT INTO finance_confirmations(user_id,operation_key,generation,revision,subject,digest,token_hash,expires) SELECT ?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM finance_state WHERE user_id=? AND generation=? AND revision=? AND purge_operation IS NULL) ON CONFLICT(user_id,operation_key) DO UPDATE SET token_hash=excluded.token_hash,expires=excluded.expires WHERE finance_confirmations.digest=excluded.digest AND finance_confirmations.subject=excluded.subject").bind(u,key,v.generation,v.revision,sub,digest,await hashToken(token),expires,u,v.generation,v.revision).run();
    return r.meta.changes&&await stillActive(c,x.g.generation)?c.json({confirmationToken:token,expiresAt:expires,confirmationRequired:true},202):c.json({error:'conflict'},409);
   }
   const confirmed=await f.prepare('SELECT 1 FROM finance_confirmations WHERE user_id=? AND operation_key=? AND generation=? AND revision=? AND subject=? AND digest=? AND token_hash=? AND expires>?').bind(u,key,v.generation,v.revision,sub,digest,await hashToken(confirmationToken),clock()).first();
   if(!confirmed)return c.json({error:'conflict'},409);
  }else if(confirmationToken)return c.json({error:'conflict'},409);
  // Shared admission is the authorization linearization point. The target CAS
  // and monotone fence prevent a delayed admission from overwriting newer work.
  const admission=await transition(c,'admission=admission+1',"user_id=? AND generation=? AND status='active'",[u,x.g.generation]);
  if(!admission)return c.json({error:'finance_locked'},409);
  const written=await commit(f,u,x.s,admission.admission,x.l,ledger,key,digest,protectedAction?{subject:sub,hash:await hashToken(confirmationToken!),at:clock()}:undefined);
  if(!written||!await stillActive(c,x.g.generation))return c.json({error:'conflict'},409);
  return c.json({revision:x.s.revision+1,replayed:false});
 });
 app.post('/purge',async c=>{
  const p=purgeInput.safeParse(await readJson(c));if(!p.success)return c.json({error:'invalid_request'},400);
  const v=p.data,g=await control(c),u=user(c),sub=await subject(c),db=c.env.DB,f=c.env.FINANCE_DB!,now=clock();
  if(!g||!await authorized(c))return c.json({error:'finance_unavailable'},503);
  if(v.phase==='prepare'){
   const [head,counts]=await f.batch([f.prepare('SELECT * FROM finance_state WHERE user_id=?').bind(u),f.prepare("SELECT kind,COUNT(*) AS count,SUM(CASE WHEN kind='entries' AND json_extract(payload,'$.deleted')=1 THEN 1 ELSE 0 END) AS trash FROM finance_items WHERE user_id=? GROUP BY kind").bind(u)]);
   const s=head.results[0] as unknown as Awaited<ReturnType<typeof state>>;if(g.status!=='active'||!s||s.generation!==g.generation||s.purge_operation)return c.json({error:'finance_locked'},409);
   const op=crypto.randomUUID(),token=crypto.randomUUID(),expiry=Math.min(now+300000,personal?c.get('integration').expiresAt:c.get('session').expiresAt);
   const r=await transition(c,'operation_id=?,subject=?,challenge_hash=?,challenge_expires=?,challenge_revision=?',"user_id=? AND generation=? AND status='active'",[op,sub,await hashToken(token),expiry,s.revision,u,g.generation]);
   return r?c.json({operation:op,token,expiresAt:expiry,scope:counts.results,warning:'All finance records, including trash, will be deleted. D1 Time Travel may remain for seven days.'},202):c.json({error:'conflict'},409);
  }
  if(v.phase==='startNew'){
   if(!['purged','starting'].includes(g.status)||g.operation_id!==v.operation)return c.json({error:'conflict'},409);
   // Persist target generation before touching the secondary database: retries
   // use the same target, even after response loss or a new authenticated session.
   const start=g.status==='starting'?g:await transition(c,"status='starting',next_generation=?","user_id=? AND generation=? AND status='purged' AND operation_id=?",[crypto.randomUUID(),u,g.generation,v.operation]);
   if(!start?.next_generation)return c.json({error:'conflict'},409);
   const next=start.next_generation;
   const before=await state(c);
   if(before?.generation===g.generation&&before.purge_operation===v.operation){
    const n=await f.prepare('SELECT (SELECT count(*) FROM finance_items WHERE user_id=?)+(SELECT count(*) FROM finance_confirmations WHERE user_id=?) AS n').bind(u,u).first<{n:number}>();
    if(n?.n!==0)return c.json({error:'finance_locked'},409);
    await f.prepare('UPDATE finance_state SET generation=?,revision=0,purge_operation=NULL,fence=?,write_marker=NULL WHERE user_id=? AND generation=? AND purge_operation=?').bind(next,start.admission,u,g.generation,v.operation).run();
   }
   const after=await state(c);if(after?.generation!==next||after.purge_operation!==null||after.revision!==0)return c.json({error:'finance_locked'},409);
   const done=await transition(c,"generation=?,status='active',operation_id=NULL,subject=NULL,next_generation=NULL","user_id=? AND generation=? AND status='starting' AND operation_id=? AND next_generation=?",[next,u,g.generation,v.operation,next]);
   return done?c.json({status:'active'}):c.json({error:'finance_locked'},409);
  }
  if(g.operation_id!==v.operation)return c.json({error:'conflict'},409);
  if(v.phase==='confirm'){
   const s=await state(c);
   if(g.subject!==sub||g.status!=='active'||!s||s.generation!==g.generation||s.revision!==g.challenge_revision||!g.challenge_expires||g.challenge_expires<=now||g.challenge_hash!==await hashToken(v.token))return c.json({error:'conflict'},409);
   const locked=await transition(c,"status='purging',challenge_hash=NULL,challenge_expires=NULL,challenge_revision=NULL,admission=admission+1","user_id=? AND generation=? AND status='active' AND operation_id=? AND subject=? AND challenge_hash=? AND challenge_expires>? AND admission=?",[u,g.generation,v.operation,sub,g.challenge_hash,now,g.admission]);
   if(!locked)return c.json({error:'conflict'},409);
  }else if(g.status==='purged')return c.json({status:'purged',retentionUntil:g.retention_until,removed:false});
  else if(g.status!=='purging')return c.json({error:'conflict'},409);
  const locked=await control(c);
  if(!locked||locked.status!=='purging'||locked.operation_id!==v.operation)return c.json({error:'conflict'},409);
  if(!await erase(f,u,g.generation,v.operation,locked.admission))return c.json({error:'finance_locked'},503);
  const retentionUntil=Math.max(g.retention_until??0,clock()+seven);
  // Once admitted, purge itself is irrevocable; completion records only metadata.
  const done=await db.prepare("UPDATE finance_control SET status='purged',retention_until=? WHERE user_id=? AND generation=? AND status='purging' AND operation_id=?").bind(retentionUntil,u,g.generation,v.operation).run();
  if(!done.meta.changes)return c.json({error:'conflict'},409);
  return c.json({status:'purged',retentionUntil,removed:true});
 });
 return app;
}
