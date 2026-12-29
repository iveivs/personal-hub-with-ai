import {Hono,type Context} from 'hono';
import {z} from 'zod';
import type {Env} from '../../types';
import {readJson} from '../../shared/http';
import {diaryQuerySchema,idSchema,versionSchema,daySchema} from '../../shared/validation';
import {sleepSchema,sleepAction,statsSleep,type SleepAction,type SleepFields} from './sleepSchema';
import {SleepRepository,mapSleep} from './sleepRepository';
import {planSleep,sleepConflict} from './sleepPlan';
const asInput=(f:SleepFields)=>({...f,start:undefined,end:undefined});
export function sleepRoutes(clock=Date.now){
 const app=new Hono<Env>(),repo=(c:Context<Env>)=>new SleepRepository(c.env.DB,c.get('session').userId);
 const fail=(c:Context<Env>,status:400|404|409|503,error:string)=>c.json({error},status);
 const execute=async(c:Context<Env>,action:SleepAction,status:200|201=200)=>{
  const r=repo(c);
  try{
   const plan=await planSleep(r,action,clock());
   if(typeof plan==='number')return fail(c,plan,plan===400?'invalid_entry':plan===404?'not_found':'conflict');
   const isPeriod=action.kind.startsWith('period');
   const all=await r.db.batch([...plan.writes,...(isPeriod?[r.getStatement(plan.id)]:[])]),saved=all[0];
   if(!saved.results.length)return fail(c,409,'conflict');
   if(action.kind==='goalSet')return c.json({minutes:action.minutes,version:plan.version},status);
   if(action.kind==='ratingSet')return c.json({day:action.day,rating:action.rating,version:plan.version},status);
   const item=all.at(-1)?.results[0] as Parameters<typeof mapSleep>[0]|undefined;return item?c.json(mapSleep(item),status):fail(c,503,'unavailable');
  }catch(e){const conflict=sleepConflict(e);if(conflict)return fail(c,409,conflict);throw e;}
 };
 app.get('/',async c=>{
  const q=diaryQuerySchema.safeParse(c.req.query());if(!q.success)return fail(c,400,'invalid_query');
  const r=await repo(c).read({kind:'periods',...q.data});
  if(!('items' in r))return fail(c,503,'unavailable');return c.json({items:r.items,nextCursor:r.nextCursor});
 });
 app.get('/ratings',async c=>{
  const q=diaryQuerySchema.safeParse(c.req.query());if(!q.success||q.data.view!=='live'||q.data.after!==undefined&&!daySchema.safeParse(q.data.after).success)return fail(c,400,'invalid_query');
  const r=await repo(c).read({kind:'ratings',from:q.data.from,to:q.data.to,after:q.data.after,limit:q.data.limit});
  if(!('items' in r))return fail(c,503,'unavailable');return c.json({items:r.items,nextCursor:r.nextCursor});
 });
 app.get('/goal',async c=>c.json(await repo(c).getGoal()));
 app.post('/stats',async c=>{
  const q=statsSleep.safeParse(await readJson(c));if(!q.success)return fail(c,400,'invalid_query');
  const r=repo(c),a=q.data,rows=await r.db.batch(r.statsStatements(a.period,a.anchor));
  const result=r.decodeStats(a.period,a.anchor,a.after,a.limit,rows.map(x=>x.results));
  return result?c.json(result):fail(c,503,'statistics_limit');
 });
 app.put('/ratings/:day',async c=>{
  const data=await readJson(c),p=sleepAction.safeParse({kind:'ratingSet',day:c.req.param('day'),...(data&&typeof data==='object'?data:{})});
  if(!p.success||p.data.kind!=='ratingSet'||p.data.day!==c.req.param('day'))return fail(c,400,'invalid_entry');
  return execute(c,p.data);
 });
 app.put('/goal',async c=>{
  const data=await readJson(c),p=sleepAction.safeParse({kind:'goalSet',...(data&&typeof data==='object'?data:{})});
  if(!p.success||p.data.kind!=='goalSet')return fail(c,400,'invalid_entry');return execute(c,p.data);
 });
 app.get('/:id',async c=>{
  const id=idSchema.safeParse(c.req.param('id'));if(!id.success)return fail(c,404,'not_found');
  const item=await repo(c).get(id.data);return item?c.json(item):fail(c,404,'not_found');
 });
 app.post('/',async c=>{
  const p=sleepSchema.safeParse(await readJson(c));if(!p.success)return fail(c,400,'invalid_entry');
  return execute(c,{kind:'periodCreate',data:asInput(p.data)},201);
 });
 app.put('/:id',async c=>{
  const p=z.object({version:z.number().int().nonnegative(),data:sleepSchema}).strict().safeParse(await readJson(c)),id=idSchema.safeParse(c.req.param('id'));
  if(!p.success||!id.success)return fail(c,400,'invalid_entry');
  return execute(c,{kind:'periodEdit',id:id.data,version:p.data.version,data:asInput(p.data.data)});
 });
 for(const [path,kind] of [['/:id/trash','periodTrash'],['/:id/restore','periodRestore']] as const){
  app.post(path,async c=>{
   const p=versionSchema.safeParse(await readJson(c)),id=idSchema.safeParse(c.req.param('id'));
   if(!p.success||!id.success)return fail(c,400,'invalid_request');
   return execute(c,{kind,id:id.data,version:p.data.version});
  });
 }
 return app;
}
