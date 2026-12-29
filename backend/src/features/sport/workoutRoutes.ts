import {Hono,type Context} from 'hono';
import {z} from 'zod';
import type {Env} from '../../types';
import {readJson} from '../../shared/http';
import {diaryQuerySchema,idSchema,versionSchema} from '../../shared/validation';
import {workoutSchema,activityAction,readActivity,statsActivity,type ActivityAction} from './workoutSchema';
import {WorkoutRepository,mapWorkout} from './workoutRepository';
import {planActivity,activityConflict} from './activityPlan';
export function workoutRoutes(clock=Date.now){
 const app=new Hono<Env>(),repo=(c:Context<Env>)=>new WorkoutRepository(c.env.DB,c.get('session').userId);
 const fail=(c:Context<Env>,status:400|404|409|503,error:string)=>c.json({error},status);
 const execute=async(c:Context<Env>,action:ActivityAction,status:200|201=200)=>{
  const r=repo(c);
  try{
   const p=await planActivity(r,action,clock());
   if(typeof p==='number')return fail(c,p,p===400?'invalid_workout':p===404?'not_found':'conflict');
   const all=await r.db.batch([...p.writes,...(p.table==='workouts'?[r.getStatement(p.id)]:[])]);
   if(!all[0].results.length)return fail(c,409,'conflict');
   if(p.table==='workouts'){const row=all.at(-1)?.results[0] as Parameters<typeof mapWorkout>[0]|undefined;return row?c.json(mapWorkout(row),status):fail(c,503,'unavailable');}
   return c.json({action:action.kind,id:p.id,version:p.version},status);
  }catch(e){if(activityConflict(e))return fail(c,409,'conflict');throw e;}
 };
 app.get('/',async c=>{const p=diaryQuerySchema.safeParse(c.req.query());if(!p.success)return fail(c,400,'invalid_query');const r=await repo(c).read({kind:'activities',...p.data});return c.json({items:r.items,nextCursor:r.nextCursor});});
 app.post('/read',async c=>{const q=readActivity.safeParse(await readJson(c));return q.success?c.json(await repo(c).read(q.data)):fail(c,400,'invalid_query');});
 app.post('/stats',async c=>{const q=statsActivity.safeParse(await readJson(c));if(!q.success)return fail(c,400,'invalid_query');const r=repo(c),a=q.data,rows=await r.db.batch(r.statsStatements(a.period,a.anchor));const result=r.decodeStats(a.period,a.anchor,a.after,a.limit,rows.map(x=>x.results));return result?c.json(result):fail(c,503,'statistics_limit');});
 app.post('/change',async c=>{const p=activityAction.safeParse(await readJson(c));return p.success&&p.data.kind.startsWith('exercise')?execute(c,p.data):fail(c,400,'invalid_workout');});
 app.get('/:id',async c=>{const id=idSchema.safeParse(c.req.param('id'));if(!id.success)return fail(c,404,'not_found');const row=await repo(c).get(id.data);return row?c.json(row):fail(c,404,'not_found');});
 app.post('/',async c=>{const p=workoutSchema.safeParse(await readJson(c));return p.success?execute(c,{kind:'activityCreate',data:p.data},201):fail(c,400,'invalid_workout');});
 app.put('/:id',async c=>{const id=idSchema.safeParse(c.req.param('id')),p=z.object({version:z.number().int().nonnegative(),data:workoutSchema}).strict().safeParse(await readJson(c));return id.success&&p.success?execute(c,{kind:'activityEdit',id:id.data,version:p.data.version,data:p.data.data}):fail(c,400,'invalid_workout');});
 for(const [path,kind] of [['/:id/trash','activityTrash'],['/:id/restore','activityRestore']] as const)app.post(path,async c=>{const id=idSchema.safeParse(c.req.param('id')),p=versionSchema.safeParse(await readJson(c));return id.success&&p.success?execute(c,{kind,id:id.data,version:p.data.version}):fail(c,400,'invalid_request');});
 return app;
}
