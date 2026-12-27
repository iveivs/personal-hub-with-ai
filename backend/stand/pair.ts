import {hashToken,randomToken} from '../src/auth/sessionRepository';
import {makeIntegrationToken,matchesSecret} from '../src/features/ai/security';
import type {Stand} from './worker';

const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function shortCode(){
 const chars=Array.from(crypto.getRandomValues(new Uint8Array(8)),n=>alphabet[n%32]).join('');
 return chars.slice(0,4)+'-'+chars.slice(4);
}
function reply(status:number,data?:object){
 const headers={'Cache-Control':'no-store'};
 return data?Response.json(data,{status,headers}):new Response(null,{status,headers});
}
type Pair={request_hash:string;state:string;expires:number;access_hash:string;token_hash:string;grant_id:string};

export async function pair(req:Request,env:Stand,path:string,deadline:number,now:number){
 const key=req.headers.get('X-PH-Request'),run=env.run;
 if(!key||!/^[-_A-Za-z0-9]{43}$/.test(key)||req.headers.has('Origin')||req.headers.has('Cookie'))return reply(403);
 const ack=path==='/pair/ack';
 if(!ack&&(req.headers.has('Authorization')||req.headers.has('X-PH31-Access')))return reply(403);
 if(req.headers.get('Content-Type')!=='application/json'||!req.body)return reply(400);
 const reader=req.body.getReader(),decoder=new TextDecoder();
 let body='',size=0;
 for(;;){
  const part=await reader.read();
  if(part.done)break;
  if((size+=part.value.length)>256)return reply(400);
  body+=decoder.decode(part.value,{stream:true});
 }
 try{if(JSON.stringify(JSON.parse(body+decoder.decode()))!==JSON.stringify({run}))return reply(403);}
 catch{return reply(400);}
 const sql=(q:string,...args:unknown[])=>env.DB.prepare(q).bind(...args);
 // Keep cancellation available even when the public pairing budget is exhausted.
 if(path!=='/pair/cancel'){
  const minute=Math.floor(now/60000);
  const allowed=await sql(`UPDATE stand_run SET pair_hits=CASE WHEN pair_minute=? THEN pair_hits+1 ELSE 1 END,
   pair_minute=? WHERE id=? AND enabled=2 AND (pair_minute<>? OR pair_hits<24) RETURNING id`,
   minute,minute,run,minute).first();
  if(!allowed)return reply(429);
 }
 const hash=await hashToken(key);
 if(path==='/pair/start'){
  const code=shortCode(),expiresAt=Math.min(now+300000,deadline);
  const created=await sql(`INSERT INTO stand_pair(run,request_hash,code_hash,expires)
   SELECT id,?,?,MIN(?,s.expires_at) FROM stand_run JOIN web_sessions s ON s.user_id=owner
   WHERE id=? AND enabled=2 AND deadline>? AND s.revoked_at IS NULL AND s.expires_at>? AND s.created_at<=?
   ON CONFLICT(run) DO NOTHING RETURNING expires`,hash,await hashToken(run+code),expiresAt,run,now,now,now).first<{expires:number}>();
  return created?reply(201,{code,expiresAt:created.expires}):reply(409);
 }
 const p=await sql('SELECT * FROM stand_pair WHERE run=?',run).first<Pair>();
 if(!p||!await matchesSecret(key,p.request_hash))return reply(403);
 if(path==='/pair/cancel'){
  await sql('UPDATE stand_run SET enabled=0 WHERE id=?',run).run();
  return reply(200,{ok:true});
 }
 if(now>=p.expires)return reply(410);
 const guard=`run=? AND request_hash=? AND expires>MAX(?,unixepoch('subsec')*1000)
  AND EXISTS(SELECT 1 FROM stand_run WHERE id=run AND enabled=2)`;
 if(ack){
  const access=req.headers.get('X-PH31-Access'),auth=req.headers.get('Authorization');
  const prefix='Bearer phai_test.'+p.grant_id+'.';
  if(!access||!auth?.startsWith(prefix)||!await matchesSecret(access,p.access_hash)||
     !await matchesSecret(auth.slice(prefix.length),p.token_hash))return reply(403);
  const done=await sql(`UPDATE stand_pair SET state='acked' WHERE ${guard} AND state='claimed' RETURNING run`,run,hash,now).first();
  return done?reply(200,{ok:true}):reply(409);
 }
 // Only the CAS winner receives the newly generated credentials. No plaintext escrow.
 if(!['pending','approved'].includes(p.state))return reply(409);
 const id=crypto.randomUUID(),access=randomToken(),credential=await makeIntegrationToken(id);
 const result=await sql(`UPDATE stand_pair SET last_poll=?,
   grant_id=CASE WHEN state='approved' THEN ? END,
   access_hash=CASE WHEN state='approved' THEN ? END,
   token_hash=CASE WHEN state='approved' THEN ? END,
   state=CASE WHEN state='approved' THEN 'claimed' ELSE state END
   WHERE ${guard} AND state IN ('pending','approved') AND last_poll<=? RETURNING state`,
   now,id,await hashToken(access),credential.hash,run,hash,now,now-5000).first<{state:string}>();
 if(!result)return reply(429);
 return result.state==='pending'?reply(202,{pending:true}):reply(200,{access,bearer:credential.token});
}
