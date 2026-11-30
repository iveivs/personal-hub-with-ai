import {Hono} from 'hono';
import {z} from 'zod';
import type {Context} from 'hono';
import type {Env} from '../../types';
import {readJson} from '../../shared/http';
import {versionSchema} from '../../shared/validation';
import {ReviewRepository,STEPS} from './reviewRepository';
const stepSchema=z.object({version:z.number().int().nonnegative().nullable(),step:z.enum(STEPS),checked:z.boolean()}).strict();
const resetSchema=z.object({version:z.number().int().nonnegative().nullable()}).strict();
export function reviewRoutes(clock=Date.now){
 const app=new Hono<Env>(),repo=(c:Context<Env>)=>new ReviewRepository(c.env.DB,c.get('session').userId);
 app.get('/',async c=>c.json(await repo(c).state()));
 app.patch('/',async c=>{
  const p=stepSchema.safeParse(await readJson(c));if(!p.success)return c.json({error:'invalid_review'},400);
  const r=repo(c),{version,step,checked}=p.data;
  return await r.save(version,checks=>({...checks,[step]:checked}),clock())?c.json(await r.state()):c.json({error:'conflict'},409);
 });
 app.post('/reset',async c=>{
  const p=resetSchema.safeParse(await readJson(c));if(!p.success)return c.json({error:'invalid_review'},400);
  const r=repo(c);return await r.save(p.data.version,()=>({}),clock())?c.json(await r.state()):c.json({error:'conflict'},409);
 });
 app.post('/finish',async c=>{
  const p=versionSchema.safeParse(await readJson(c));if(!p.success)return c.json({error:'invalid_review'},400);
  const r=repo(c);return await r.finish(p.data.version,clock())?c.json(await r.state()):c.json({error:'conflict'},409);
 });
 return app;
}
