import {Hono,type Context} from 'hono';
import type {Env} from '../../types';
import {readJson} from '../../shared/http';
import {actor} from './access';
import {listNotes,changeNote,noteQuery,noteCommand} from './notes';
import {readBrief,briefQuery} from './brief';
export function gtdStageCRoutes(clock=Date.now,ai=false){
 const app=new Hono<Env>();
 const send=(c:Context<Env>,r:{status:200|202|400|401|403|404|409|429|503;data?:unknown;error?:string})=>r.data!==undefined?c.json(r.data,r.status):c.json({error:r.error??(r.status===429?'rate_limited':r.status===401?'unauthorized':'unavailable')},r.status);
 app.post('/notes/read',async c=>{
  const a=await actor(c,ai);if(!a)return c.json({error:'forbidden'},403);
  const q=noteQuery.safeParse(await readJson(c,4096));if(!q.success||new URL(c.req.url).search)return c.json({error:'invalid_request'},400);
  return send(c,await listNotes(c.env.DB,a,q.data,clock()));
 });
 app.post('/notes/change',async c=>{
  const a=await actor(c,ai);if(!a)return c.json({error:'forbidden'},403);
  const q=noteCommand.safeParse(await readJson(c,128000));if(!q.success||new URL(c.req.url).search)return c.json({error:'invalid_request'},400);
  return send(c,await changeNote(c.env.DB,a,q.data,clock));
 });
 app.post('/brief',async c=>{
  const a=await actor(c,ai);if(!a)return c.json({error:'forbidden'},403);
  const q=briefQuery.safeParse(await readJson(c,4096));if(!q.success||new URL(c.req.url).search)return c.json({error:'invalid_request'},400);
  return send(c,await readBrief(c.env,a,q.data,clock()));
 });
 return app;
}
