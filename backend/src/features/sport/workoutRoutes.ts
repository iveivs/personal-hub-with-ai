import {Hono} from 'hono';
import {z} from 'zod';
import type {Context} from 'hono';
import type {Env} from '../../types';
import {readJson} from '../../shared/http';
import {diaryQuerySchema,idSchema,versionSchema} from '../../shared/validation';
import {workoutSchema} from './workoutSchema';
import {WorkoutRepository} from './workoutRepository';
const updateSchema=z.object({version:z.number().int().nonnegative(),data:workoutSchema}).strict();
export function workoutRoutes(clock=Date.now){
 const app=new Hono<Env>(),repo=(c:Context<Env>)=>new WorkoutRepository(c.env.DB,c.get('session').userId);
 app.get('/',async c=>{const p=diaryQuerySchema.safeParse(c.req.query());return p.success?c.json(await repo(c).list(p.data)):c.json({error:'invalid_query'},400);});
 app.get('/:id',async c=>{const id=idSchema.safeParse(c.req.param('id'));if(!id.success)return c.json({error:'not_found'},404);const row=await repo(c).get(id.data);return row?c.json(row):c.json({error:'not_found'},404);});
 app.post('/',async c=>{const p=workoutSchema.safeParse(await readJson(c));if(!p.success)return c.json({error:'invalid_workout'},400);return c.json(await repo(c).create(crypto.randomUUID(),p.data,clock()),201);});
 app.put('/:id',async c=>{
  const id=idSchema.safeParse(c.req.param('id')),p=updateSchema.safeParse(await readJson(c));
  if(!id.success||!p.success)return c.json({error:'invalid_workout'},400);
  const r=repo(c),row=await r.get(id.data);
  if(!row||row.deletedAt!==null)return c.json({error:'not_found'},404);
  if(row.version!==p.data.version)return c.json({error:'conflict'},409);
  const saved=await r.update(row,p.data.data,clock());return saved?c.json(saved):c.json({error:'conflict'},409);
 });
 for(const [path,deleted] of [['/:id/trash',true],['/:id/restore',false]] as const)app.post(path,async c=>{
  const id=idSchema.safeParse(c.req.param('id')),p=versionSchema.safeParse(await readJson(c));
  if(!id.success||!p.success)return c.json({error:'invalid_request'},400);
  const r=repo(c),row=await r.get(id.data);
  if(!row)return c.json({error:'not_found'},404);
  if(row.version!==p.data.version||(row.deletedAt!==null)===deleted)return c.json({error:'conflict'},409);
  const saved=await r.setTrash(row,deleted,clock());return saved?c.json(saved):c.json({error:'conflict'},409);
 });
 return app;
}
