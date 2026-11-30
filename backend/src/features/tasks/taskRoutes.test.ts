import { describe,it,expect } from 'vitest';
import {fixture as makeFixture,a,b} from '../../test/fixture';
function fixture(){
 const {request,...rest}=makeFixture();
 return {...rest,request:(path:string,...args:Parameters<typeof request> extends [string,...infer Tail]?Tail:never)=>request('/tasks'+path,...args)};
}
describe('owner-scoped tasks API on migrated SQLite schema',()=>{
 it('creates, lists and edits only the authenticated owner records',async()=>{
  const {request}=fixture();
  expect((await request('','GET',undefined,null)).status).toBe(401);
  expect((await request('','POST',{title:'Test'},a,'https://other.example')).status).toBe(403);
  expect((await request('','POST',{title:'Test',userId:'b'})).status).toBe(400);
  const created=await request('','POST',{title:'  Test  '});expect(created.status).toBe(201);
  const task=await created.json() as {id:string;title:string;version:number;status:string};
  expect(task).toMatchObject({title:'Test',status:'inbox',version:1000});
  expect((await request('/'+task.id,'GET',undefined,b)).status).toBe(404);
  expect(await (await request('','GET',undefined,b)).json()).toEqual({items:[],nextCursor:null});
  expect((await request('/'+task.id,'PATCH',{version:task.version,title:'Other'},b)).status).toBe(404);
  expect((await request('/'+task.id,'PATCH',{version:task.version,contextId:'private-context'})).status).toBe(400);
  expect((await request('/'+task.id,'PATCH',{version:task.version,status:'calendar'})).status).toBe(400);
  const changed=await request('/'+task.id,'PATCH',{version:task.version,status:'calendar',due:'2026-12-01'});
  expect(changed.status).toBe(200);expect(await changed.json()).toMatchObject({status:'calendar',due:'2026-12-01',version:1001});
  expect((await request('/'+task.id,'PATCH',{version:task.version,title:'Stale'})).status).toBe(409);
 });
 it('paginates, moves to trash, restores and preserves identity',async()=>{
  const {request}=fixture();
  const first=await (await request('','POST',{title:'One'})).json() as {id:string;version:number};
  await request('','POST',{title:'Two'});
  const page=await (await request('?limit=1')).json() as {items:{id:string}[];nextCursor:string};
  expect(page.items).toHaveLength(1);expect(page.nextCursor).toBe(page.items[0].id);
  expect((await (await request('?limit=1&after='+page.nextCursor)).json() as {items:{id:string}[]}).items[0].id).not.toBe(page.items[0].id);
  const trashed=await request('/'+first.id+'/trash','POST',{version:first.version});
  expect(trashed.status).toBe(200);
  expect(await trashed.json()).toMatchObject({id:first.id,deletedAt:1000,version:1001});
  expect((await (await request('?view=trash')).json() as {items:{id:string}[]}).items.map(t=>t.id)).toEqual([first.id]);
  expect((await request('/'+first.id+'/restore','POST',{version:1001},b)).status).toBe(404);
  expect((await request('/'+first.id+'/restore','POST',{version:1001})).status).toBe(200);
  expect(await (await request('?view=trash')).json()).toEqual({items:[],nextCursor:null});
 });
});
