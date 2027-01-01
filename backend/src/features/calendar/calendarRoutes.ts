import {Hono,type Context} from 'hono';
import {z} from 'zod';
import {isDraft,makeSeries,changeSeries,type EventDraft} from '../../../../shared/calendar/model';
import type {Env} from '../../types';
import {readJson} from '../../shared/http';
import {idSchema} from '../../shared/validation';
import {reservedTaskBlock} from '../../../../shared/calendar/taskInterval';
import {reserved} from '../tyuttori/contract';
import {CalendarRepository} from './calendarRepository';

const draft=z.custom<EventDraft>(isDraft);
const create=z.object({id:z.uuid(),data:draft}).strict();
const scope=z.enum(['one','future','series']);
const base={version:z.number().int().nonnegative(),ordinal:z.number().int().nonnegative().max(3660000),scope};
const command=z.discriminatedUnion('kind',[
 z.object({...base,kind:z.literal('edit'),draft}).strict(),
 z.object({...base,kind:z.literal('trash')}).strict(),
 z.object({...base,kind:z.literal('restore')}).strict(),
]);
const list=z.object({after:idSchema.optional(),limit:z.coerce.number().int().min(1).max(50).default(20)}).strict();
export function calendarRoutes(clock=Date.now){
 const app=new Hono<Env>();
 const repo=(c:Context<Env>)=>new CalendarRepository(c.env.DB,c.get('session').userId);
 app.get('/',async c=>{
  const q=list.safeParse(c.req.query());if(!q.success)return c.json({error:'invalid_query'},400);
  return c.json(await repo(c).list(q.data.after??null,q.data.limit));
 });
 app.get('/:id',async c=>{
  const id=idSchema.safeParse(c.req.param('id'));if(!id.success)return c.json({error:'not_found'},404);
  const row=await repo(c).get(id.data);return row?c.json(row):c.json({error:'not_found'},404);
 });
 app.post('/',async c=>{
  const p=create.safeParse(await readJson(c));if(!p.success)return c.json({error:'invalid_event'},400);
  if(reserved(p.data.id)||reservedTaskBlock(p.data.id))return c.json({error:'read_only'},403);
  const r=repo(c),row=makeSeries(p.data.id,p.data.data,clock());
  if(await r.create(row))return c.json(row,201);
  const saved=await r.get(row.id);
  if(saved&&saved.deletedAt===null&&JSON.stringify(saved.draft)===JSON.stringify(row.draft))return c.json(saved);
  return c.json({error:'conflict'},409);
 });
 app.post('/:id/change',async c=>{
  const p=command.safeParse(await readJson(c)),id=idSchema.safeParse(c.req.param('id'));
  if(!p.success||!id.success)return c.json({error:'invalid_event'},400);
  if(reserved(id.data)||reservedTaskBlock(id.data))return c.json({error:'read_only'},403);
  const r=repo(c),previous=await r.get(id.data);
  if(!previous)return c.json({error:'not_found'},404);
  if(previous.source)return c.json({error:'read_only'},403);
  if(previous.version!==p.data.version)return c.json({error:'conflict'},409);
  const {version:_,...change}=p.data;
  try{
   const result=changeSeries(previous,change,clock(),crypto.randomUUID());
   if(!await r.change(previous,result.current,result.next))return c.json({error:'conflict'},409);
   return c.json(result);
  }catch(e){
   if(e instanceof Error&&e.message==='not_found')return c.json({error:'not_found'},404);
   if(e instanceof Error&&['invalid_event','series_limit'].includes(e.message))return c.json({error:e.message},400);
   throw e;
  }
 });
 return app;
}
