import {Hono} from 'hono';
import {z} from 'zod';
import type {Env} from '../../types';
import {readJson} from '../../shared/http';
import {iso,validRange} from './contract';
import {status,synchronize} from './sync';
const query=z.object({from:iso,to:iso}).strict();
const request=query.extend({manual:z.boolean()}).strict();
export function tyuttoriRoutes(clock=Date.now){
 const app=new Hono<Env>();
 app.get('/',async c=>{
  const q=query.safeParse(c.req.query());if(!q.success)return c.json({error:'invalid_range'},400);
  const range={from:Date.parse(q.data.from),to:Date.parse(q.data.to)};if(!validRange(range))return c.json({error:'invalid_range'},400);
  return c.json(await status(c.env,c.get('session').userId,range,clock()));
 });
 app.post('/sync',async c=>{
  const q=request.safeParse(await readJson(c,1024));if(!q.success)return c.json({error:'invalid_range'},400);
  const range={from:Date.parse(q.data.from),to:Date.parse(q.data.to)};if(!validRange(range))return c.json({error:'invalid_range'},400);
  if(c.env.TYUTTORI_OWNER!==c.get('session').userId)return c.json({error:'forbidden'},403);
  return c.json(await synchronize(c.env,c.get('session').userId,range,q.data.manual?'manual':'auto',clock));
 });
 return app;
}
