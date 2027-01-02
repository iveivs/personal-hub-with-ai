import {z} from 'zod';
import {gtdPatch,repeatHistory,validMetaChange} from './gtdMeta';
import { Hono } from 'hono';
import type { Context } from 'hono';
import type { Env } from '../../types';
import { TaskRepository } from './taskRepository';
import { createTaskSchema,updateTaskSchema,versionSchema,taskIdSchema,listSchema,validTask } from './taskSchema';

import { readJson } from '../../shared/http';
export function taskRoutes(clock=Date.now){
 const app=new Hono<Env>();
 const repo=(c:Context<Env>)=>new TaskRepository(c.env.DB,c.get('session').userId);
 app.get('/',async c=>{
  const parsed=listSchema.safeParse(c.req.query());
  if(!parsed.success)return c.json({error:'invalid_query'},400);
  const {view,after,limit}=parsed.data;return c.json(await repo(c).list(view,after,limit));
 });
 app.post('/',async c=>{
  const parsed=createTaskSchema.extend({status:z.enum(['inbox','next','someday','reference']).default('inbox'),operationId:z.uuid().optional()}).safeParse(await readJson(c));
  if(!parsed.success)return c.json({error:'invalid_task'},400);
  const r=repo(c),id=parsed.data.operationId??crypto.randomUUID();
  const replay=(prior:NonNullable<Awaited<ReturnType<typeof r.get>>>)=>prior.title===parsed.data.title&&prior.notes===parsed.data.notes&&prior.status===parsed.data.status&&prior.deletedAt===null&&JSON.stringify([...prior.tagIds].sort())===JSON.stringify([...parsed.data.tagIds].sort())?c.json(prior):c.json({error:'conflict'},409);
  const prior=parsed.data.operationId?await r.get(id):null;
  if(prior)return replay(prior);
  const saved=await r.create(id,parsed.data.title,parsed.data.notes,clock(),parsed.data.tagIds,parsed.data.status);
  if(saved)return c.json(saved,201);
  const concurrent=parsed.data.operationId?await r.get(id):null;
  return concurrent?replay(concurrent):c.json({error:'invalid_tags'},400);
 });
 app.get('/:id/history',async c=>{
  const id=taskIdSchema.safeParse(c.req.param('id')),query=z.object({before:z.uuid().optional()}).strict().safeParse(c.req.query());
  if(!id.success||!query.success)return c.json({error:'invalid_query'},400);
  const history=await repeatHistory(c.env.DB,c.get('session').userId,id.data,query.data.before);
  return history?c.json(history):c.json({error:'not_found'},404);
 });
 app.get('/:id',async c=>{
  const id=taskIdSchema.safeParse(c.req.param('id'));
  if(!id.success)return c.json({error:'not_found'},404);
  const task=await repo(c).get(id.data);
  return task?c.json(task):c.json({error:'not_found'},404);
 });
 app.patch('/:id',async c=>{
  const parsed=updateTaskSchema.extend({gtd:gtdPatch.optional()}).safeParse(await readJson(c)),id=taskIdSchema.safeParse(c.req.param('id'));
  if(!parsed.success||!id.success)return c.json({error:'invalid_task'},400);
  const r=repo(c),task=await r.get(id.data);
  if(!task||task.deletedAt!==null)return c.json({error:'not_found'},404);
  const {version,tagIds,gtd,...changes}=parsed.data;
  if(version!==task.version)return c.json({error:'conflict'},409);
  const next={...task,...changes};
  if(!validTask(next)||!validMetaChange(task,next.status,gtd,clock())||!await r.referencesExist(next))return c.json({error:'invalid_task'},400);
  const saved=await r.update(task,next,clock(),tagIds,gtd);
  return saved?c.json(saved):c.json({error:'conflict'},409);
 });
 for(const [path,deleted] of [['/:id/trash',true],['/:id/restore',false]] as const){
  app.post(path,async c=>{
   const parsed=versionSchema.safeParse(await readJson(c)),id=taskIdSchema.safeParse(c.req.param('id'));
   if(!parsed.success||!id.success)return c.json({error:'invalid_task'},400);
   const r=repo(c),task=await r.get(id.data);
   if(!task)return c.json({error:'not_found'},404);
   if(parsed.data.version!==task.version||(task.deletedAt!==null)===deleted)return c.json({error:'conflict'},409);
   const saved=await r.setTrash(task,deleted,clock());
   return saved?c.json(saved):c.json({error:'conflict'},409);
  });
 }
 for(const [path,linked] of [['/:id/tags/:tagId/link',true],['/:id/tags/:tagId/unlink',false]] as const){
  app.post(path,async c=>{
   const parsed=versionSchema.safeParse(await readJson(c)),id=taskIdSchema.safeParse(c.req.param('id')),tag=taskIdSchema.safeParse(c.req.param('tagId'));
   if(!parsed.success||!id.success||!tag.success)return c.json({error:'invalid_request'},400);
   const r=repo(c),task=await r.get(id.data);
   if(!task||task.deletedAt!==null)return c.json({error:'not_found'},404);
   if(task.version!==parsed.data.version)return c.json({error:'conflict'},409);
   const present=task.tagIds.includes(tag.data);
   if(present===linked)return c.json(task);
   const saved=await r.setTag(task,tag.data,linked);
   return saved?c.json(saved):c.json({error:'conflict'},409);
  });
 }
 return app;
}
