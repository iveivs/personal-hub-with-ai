// Maintenance entry only. Run locally with explicitly approved bindings and
// secret. Never publish this entry, never return payload or stack traces.
import {cutoverFinance} from './features/finance/legacyMigration';
import {hashToken} from './auth/sessionRepository';
type Env={DB:D1Database;FINANCE_DB:D1Database;CUTOVER_SECRET:string;CUTOVER_OWNER:string};
export default {async fetch(req:Request,env:Env){
 const u=new URL(req.url);
 if(!['127.0.0.1','localhost'].includes(u.hostname)||u.pathname!=='/cutover'||req.method!=='POST'||!env.CUTOVER_OWNER||!env.CUTOVER_SECRET||env.CUTOVER_SECRET.length<32)return new Response(null,{status:404});
 const auth=req.headers.get('Authorization')??'';
 if(await hashToken(auth)!==await hashToken('Bearer '+env.CUTOVER_SECRET))return new Response(null,{status:401});
 try{return Response.json(await cutoverFinance(env.DB,env.FINANCE_DB,env.CUTOVER_OWNER),{headers:{'Cache-Control':'no-store'}});}
 catch{return Response.json({status:'blocked'},{status:503,headers:{'Cache-Control':'no-store'}});}
}};
