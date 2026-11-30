import { Hono } from 'hono';
import type { Context } from 'hono';
import type { Env } from '../../types';
import { TaskRepository } from './taskRepository';
import { createTaskSchema,updateTaskSchema,versionSchema,taskIdSchema,listSchema,validTask } from './taskSchema';

async function json(c:Context<Env>):Promise<unknown>{
 if(!c.req.header('Content-Type')?.toLowerCase().startsWith('application/json'))return null;
 try{const raw=await c.req.text();return raw.length<=65536?JSON.parse(raw):null;}catch{return null;}
}
export function taskRoutes(clock=Date.now){
 const app=new Hono<Env>();
 const repo=(c:Context<Env>)=>new TaskRepository(c.env.DB,c.get('session').userId);
 app.get('/',async c=>{
  const parsed=listSchema.safeParse(c.req.query());
  if(!parsed.success)return c.json({error:'invalid_query'},400);
  const {view,after,limit}=parsed.data;return c.json(await repo(c).list(view,after,limit));
 });
 app.post('/',async c=>{
  const parsed=createTaskSchema.safeParse(await json(c));
  if(!parsed.success)return c.json({error:'invalid_task'},400);
  return c.json(await repo(c).create(crypto.randomUUID(),parsed.data.title,parsed.data.notes,clock()),201);
 });
 app.get('/:id',async c=>{
  const id=taskIdSchema.safeParse(c.req.param('id'));
  if(!id.success)return c.json({error:'not_found'},404);
  const task=await repo(c).get(id.data);
  return task?c.json(task):c.json({error:'not_found'},404);
 });
 app.patch('/:id',async c=>{
  const parsed=updateTaskSchema.safeParse(await json(c)),id=taskIdSchema.safeParse(c.req.param('id'));
  if(!parsed.success||!id.success)return c.json({error:'invalid_task'},400);
  const r=repo(c),task=await r.get(id.data);
  if(!task||task.deletedAt!==null)return c.json({error:'not_found'},404);
  const {version,...changes}=parsed.data;
  if(version!==task.version)return c.json({error:'conflict'},409);
  const next={...task,...changes};
  if(!validTask(next)||!await r.referencesExist(next))return c.json({error:'invalid_task'},400);
  const saved=await r.update(task,next,clock());
  return saved?c.json(saved):c.json({error:'conflict'},409);
 });
 for(const [path,deleted] of [['/:id/trash',true],['/:id/restore',false]] as const){
  app.post(path,async c=>{
   const parsed=versionSchema.safeParse(await json(c)),id=taskIdSchema.safeParse(c.req.param('id'));
   if(!parsed.success||!id.success)return c.json({error:'invalid_task'},400);
   const r=repo(c),task=await r.get(id.data);
   if(!task)return c.json({error:'not_found'},404);
   if(parsed.data.version!==task.version||(task.deletedAt!==null)===deleted)return c.json({error:'conflict'},409);
   const saved=await r.setTrash(task,deleted,clock());
   return saved?c.json(saved):c.json({error:'conflict'},409);
  });
 }
 return app;
}
