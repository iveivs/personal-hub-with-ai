import { Hono } from 'hono';
import { z } from 'zod';
import type { Context } from 'hono';
import type { Env } from '../../types';
import { readJson } from '../../shared/http';
import { diaryQuerySchema,idSchema,versionSchema } from '../../shared/validation';
import { DiaryRepository,type DiaryDefinition,type Entry } from './diaryRepository';

export function diaryRoutes<T extends object>(definition:DiaryDefinition<T>,schema:z.ZodType<T>,clock=Date.now,normalizeUpdate:(previous:Entry<T>,next:T)=>T=(_previous,next)=>next){
 const app=new Hono<Env>();
 const repo=(c:Context<Env>)=>new DiaryRepository(c.env.DB,c.get('session').userId,definition);
 const updateSchema=z.object({version:z.number().int().nonnegative(),data:schema}).strict();
 app.get('/',async c=>{
  const parsed=diaryQuerySchema.safeParse(c.req.query());
  if(!parsed.success)return c.json({error:'invalid_query'},400);
  return c.json(await repo(c).list(parsed.data));
 });
 app.get('/:id',async c=>{
  const id=idSchema.safeParse(c.req.param('id'));
  if(!id.success)return c.json({error:'not_found'},404);
  const entry=await repo(c).get(id.data);
  return entry?c.json(entry):c.json({error:'not_found'},404);
 });
 app.post('/',async c=>{
  const parsed=schema.safeParse(await readJson(c));
  if(!parsed.success)return c.json({error:'invalid_entry'},400);
  try{
   const saved=await repo(c).create(crypto.randomUUID(),parsed.data,clock());
   return saved?c.json(saved,201):c.json({error:'unavailable'},503);
  }catch(error){if(String(error).includes('sleep_overlap'))return c.json({error:'sleep_overlap'},409);throw error;}
 });
 app.put('/:id',async c=>{
  const parsed=updateSchema.safeParse(await readJson(c)),id=idSchema.safeParse(c.req.param('id'));
  if(!parsed.success||!id.success)return c.json({error:'invalid_entry'},400);
  const r=repo(c),entry=await r.get(id.data);
  if(!entry||entry.deletedAt!==null)return c.json({error:'not_found'},404);
  if(entry.version!==parsed.data.version)return c.json({error:'conflict'},409);
  try{
   const saved=await r.update(entry,normalizeUpdate(entry,parsed.data.data),clock());
   return saved?c.json(saved):c.json({error:'conflict'},409);
  }catch(error){if(String(error).includes('sleep_overlap'))return c.json({error:'sleep_overlap'},409);throw error;}
 });
 for(const [path,deleted] of [['/:id/trash',true],['/:id/restore',false]] as const){
  app.post(path,async c=>{
   const parsed=versionSchema.safeParse(await readJson(c)),id=idSchema.safeParse(c.req.param('id'));
   if(!parsed.success||!id.success)return c.json({error:'invalid_request'},400);
   const r=repo(c),entry=await r.get(id.data);
   if(!entry)return c.json({error:'not_found'},404);
   if(entry.version!==parsed.data.version||(entry.deletedAt!==null)===deleted)return c.json({error:'conflict'},409);
   try{
    const saved=await r.setTrash(entry,deleted,clock());
    return saved?c.json(saved):c.json({error:'conflict'},409);
   }catch(error){if(String(error).includes('sleep_overlap'))return c.json({error:'sleep_overlap'},409);throw error;}
  });
 }
 return app;
}
