import { describe,it,expect } from 'vitest';
import {fixture,b} from '../../test/fixture';
type Item={id:string;version:number;name:string};
type Task={id:string;version:number;tagIds:string[];contextId:string|null;projectId:string|null};
async function item(response:Response):Promise<Item>{expect(response.status).toBe(201);return response.json() as Promise<Item>;}
async function task(response:Response,status=200):Promise<Task>{expect(response.status).toBe(status);return response.json() as Promise<Task>;}
describe('owner-scoped workspace API',()=>{
 it('creates, renames, links and removes tags while preserving tasks',async()=>{
  const {request}=fixture();
  const tag=await item(await request('/tags','POST',{name:' Болгарский   язык '}));
  expect(tag.name).toBe('Болгарский язык');
  expect((await request('/tags','POST',{name:'болгарский язык'})).status).toBe(409);
  const other=await item(await request('/tags','POST',{name:'Болгарский язык'},b));
  let t=await task(await request('/tasks','POST',{title:'Учить слова'}),201);
  expect((await request('/tasks/'+t.id+'/tags/'+other.id+'/link','POST',{version:t.version})).status).toBe(409);
  t=await task(await request('/tasks/'+t.id+'/tags/'+tag.id+'/link','POST',{version:t.version}));
  expect(t.tagIds).toEqual([tag.id]);
  expect((await request('/tags/'+tag.id,'PATCH',{version:tag.version,name:'Чужое'},b)).status).toBe(404);
  const renamed=await (await request('/tags/'+tag.id,'PATCH',{version:tag.version,name:'Язык'})).json() as Item;
  expect(renamed.id).toBe(tag.id);expect(renamed.name).toBe('Язык');
  expect((await request('/tags/'+tag.id+'/remove','POST',{version:tag.version})).status).toBe(409);
  expect((await request('/tags/'+tag.id+'/remove','POST',{version:renamed.version})).status).toBe(200);
  const after=await task(await request('/tasks/'+t.id));expect(after.tagIds).toEqual([]);expect(after.version).toBeGreaterThan(t.version);
  expect(await (await request('/tags','GET',undefined,b)).json()).toMatchObject({items:[{id:other.id}]});
 });
 it('detaches removed contexts, protects the universal context and isolates ownership',async()=>{
  const {request}=fixture();
  const context=await item(await request('/contexts','POST',{name:'Студия'}));
  expect(context.name).toBe('@Студия');
  expect((await request('/contexts','POST',{name:'@студия'})).status).toBe(409);
  const universal=await item(await request('/contexts','POST',{name:'везде'}));
  expect((await request('/contexts/'+universal.id+'/remove','POST',{version:universal.version})).status).toBe(409);
  let t=await task(await request('/tasks','POST',{title:'Практика'}),201);
  t=await task(await request('/tasks/'+t.id,'PATCH',{version:t.version,contextId:context.id}));
  expect((await request('/contexts/'+context.id+'/remove','POST',{version:context.version},b)).status).toBe(404);
  expect((await request('/contexts/'+context.id+'/remove','POST',{version:context.version})).status).toBe(200);
  const after=await task(await request('/tasks/'+t.id));expect(after.contextId).toBeNull();expect(after.version).toBeGreaterThan(t.version);
 });
 it('blocks closing projects with open tasks and reopening actions in closed projects',async()=>{
  const {request}=fixture();
  const p=await item(await request('/projects','POST',{title:'Курс',outcome:'Материалы готовы'}));
  let t=await task(await request('/tasks','POST',{title:'План'}),201);
  t=await task(await request('/tasks/'+t.id,'PATCH',{version:t.version,projectId:p.id}));
  expect((await request('/projects/'+p.id,'PATCH',{version:p.version,status:'done'})).status).toBe(409);
  expect((await request('/projects/'+p.id,'PATCH',{version:p.version,status:'done'},b)).status).toBe(404);
  t=await task(await request('/tasks/'+t.id,'PATCH',{version:t.version,status:'done'}));
  const closed=await request('/projects/'+p.id,'PATCH',{version:p.version,status:'done'});
  expect(closed.status).toBe(200);expect(await closed.json()).toMatchObject({status:'done',outcome:'Материалы готовы'});
  expect((await request('/tasks/'+t.id,'PATCH',{version:t.version,status:'next'})).status).toBe(400);
 });
});
