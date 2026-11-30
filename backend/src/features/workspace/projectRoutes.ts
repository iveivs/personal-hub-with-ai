import { Hono } from 'hono';
import { z } from 'zod';
import type { Context } from 'hono';
import type { Env } from '../../types';
import { readJson } from '../../shared/http';
import { ProjectRepository } from './projectRepository';
const create=z.object({title:z.string().trim().min(1).max(500),outcome:z.string().trim().max(10000).default('')}).strict();
const patch=z.object({title:z.string().trim().min(1).max(500).optional(),outcome:z.string().trim().max(10000).optional(),status:z.enum(['active','done']).optional(),version:z.number().int().nonnegative()}).strict();
export function projectRoutes(clock=Date.now){
 const app=new Hono<Env>(),repo=(c:Context<Env>)=>new ProjectRepository(c.env.DB,c.get('session').userId);
 app.get('/',async c=>{const items=await repo(c).list();return items.length>1000?c.json({error:'project_limit'},409):c.json({items});});
 app.post('/',async c=>{
  const p=create.safeParse(await readJson(c));if(!p.success)return c.json({error:'invalid_project'},400);
  const r=repo(c);if((await r.list()).length>=1000)return c.json({error:'project_limit'},409);
  return c.json(await r.create(crypto.randomUUID(),p.data.title,p.data.outcome,clock()),201);
 });
 app.patch('/:id',async c=>{
  const p=patch.safeParse(await readJson(c));if(!p.success)return c.json({error:'invalid_project'},400);
  const r=repo(c),item=await r.get(c.req.param('id'));if(!item)return c.json({error:'not_found'},404);
  const {version,...fields}=p.data;if(version!==item.version)return c.json({error:'conflict'},409);
  const saved=await r.update(item,{...item,...fields},clock());return saved?c.json(saved):c.json({error:'conflict'},409);
 });
 return app;
}
