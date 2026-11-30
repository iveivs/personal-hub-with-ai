import { Hono } from 'hono';
import { z } from 'zod';
import type { Context } from 'hono';
import type { Env } from '../../types';
import { readJson } from '../../shared/http';
import { daySchema } from '../../shared/validation';
import { MetricsRepository,type MetricFields } from './metricsRepository';
const fields=z.object({energy:z.number().int().min(1).max(5).nullable(),wellbeing:z.string().max(20000),summary:z.string().max(20000)}).strict();
const patch=fields.partial().extend({version:z.number().int().nonnegative().nullable()}).strict();
const query=z.object({from:daySchema.optional(),to:daySchema.optional(),after:daySchema.optional(),limit:z.coerce.number().int().min(1).max(100).default(50)}).strict().refine(v=>!v.from||!v.to||v.from<=v.to);
const empty:MetricFields={energy:null,wellbeing:'',summary:''};
export function metricsRoutes(clock=Date.now){
 const app=new Hono<Env>(),repo=(c:Context<Env>)=>new MetricsRepository(c.env.DB,c.get('session').userId);
 app.get('/',async c=>{
  const p=query.safeParse(c.req.query());if(!p.success)return c.json({error:'invalid_query'},400);
  const {from,to,after,limit}=p.data;return c.json(await repo(c).list(from,to,after,limit));
 });
 app.get('/:day',async c=>{
  const p=daySchema.safeParse(c.req.param('day'));if(!p.success)return c.json({error:'invalid_date'},400);
  return c.json(await repo(c).get(p.data)??{day:p.data,...empty,version:null});
 });
 app.patch('/:day',async c=>{
  const day=daySchema.safeParse(c.req.param('day')),p=patch.safeParse(await readJson(c));
  if(!day.success||!p.success)return c.json({error:'invalid_metric'},400);
  const {version,...changes}=p.data;
  if(Object.keys(changes).length===0)return c.json({error:'invalid_metric'},400);
  const r=repo(c),previous=await r.get(day.data);
  if(version!==(previous?.version??null))return c.json({error:'conflict'},409);
  const next={...(previous??empty),...changes};
  const saved=previous?await r.update(previous,next,clock()):await r.create(day.data,next,clock());
  return saved?c.json(saved):c.json({error:'conflict'},409);
 });
 return app;
}
