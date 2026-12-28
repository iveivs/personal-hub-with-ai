import { Hono } from 'hono';
import { z } from 'zod';
import type { Context } from 'hono';
import type { Env } from '../../types';
import { readJson } from '../../shared/http';
import { CatalogueRepository,type CatalogueKind } from './catalogueRepository';
export const catalogueName=z.string().transform(s=>s.trim().replace(/\s+/gu,' ').normalize('NFC')).pipe(z.string().min(1).max(40));
const version=z.number().int().nonnegative();
const create=z.object({name:catalogueName}).strict();
const rename=z.object({name:catalogueName,version}).strict();
const remove=z.object({version}).strict();
export const catalogueKey=(s:string)=>s.toLocaleLowerCase('ru-RU');
export const protectedContext=(kind:CatalogueKind,s:string)=>kind==='contexts'&&catalogueKey(s)==='@везде';
export function cleanCatalogueName(kind:CatalogueKind,value:string){
 const s=kind==='contexts'?'@'+value.replace(/^@+/,'').trim():value;
 return s.length<=40&&s.length>(kind==='contexts'?1:0)?s:null;
}
export function catalogueRoutes(kind:CatalogueKind,clock=Date.now){
 const app=new Hono<Env>(),repo=(c:Context<Env>)=>new CatalogueRepository(c.env.DB,c.get('session').userId,kind);
 app.get('/',async c=>{
  const items=await repo(c).list();if(items.length>1000)return c.json({error:'catalogue_limit'},409);
  return c.json({items});
 });
 app.post('/',async c=>{
  const p=create.safeParse(await readJson(c));if(!p.success)return c.json({error:'invalid_name'},400);
  const s=cleanCatalogueName(kind,p.data.name);if(!s)return c.json({error:'invalid_name'},400);
  const r=repo(c);if((await r.list()).length>=1000)return c.json({error:'catalogue_limit'},409);
  const item=await r.create(crypto.randomUUID(),s,catalogueKey(s),clock());
  return item?c.json(item,201):c.json({error:'conflict'},409);
 });
 app.patch('/:id',async c=>{
  const p=rename.safeParse(await readJson(c));if(!p.success)return c.json({error:'invalid_name'},400);
  const s=cleanCatalogueName(kind,p.data.name);if(!s)return c.json({error:'invalid_name'},400);
  const r=repo(c),item=await r.get(c.req.param('id'));if(!item)return c.json({error:'not_found'},404);
  if(protectedContext(kind,item.name)||protectedContext(kind,s)||item.version!==p.data.version)return c.json({error:'conflict'},409);
  const saved=await r.rename(item,s,catalogueKey(s),clock());return saved?c.json(saved):c.json({error:'conflict'},409);
 });
 app.post('/:id/remove',async c=>{
  const p=remove.safeParse(await readJson(c));if(!p.success)return c.json({error:'invalid_request'},400);
  const r=repo(c),item=await r.get(c.req.param('id'));if(!item)return c.json({error:'not_found'},404);
  if(protectedContext(kind,item.name)||item.version!==p.data.version)return c.json({error:'conflict'},409);
  return await r.remove(item)?c.json({removed:true}):c.json({error:'conflict'},409);
 });
 return app;
}
