import { describe,it,expect,afterEach } from 'vitest';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { readFileSync,readdirSync } from 'node:fs';
import { createApp } from '../../app';

const origin='https://test.example';
const a='A'.repeat(43),b='B'.repeat(43);
let database:DatabaseSync|undefined;
afterEach(()=>{database?.close();database=undefined;});
function fixture(){
 const sql=new DatabaseSync(':memory:');database=sql;sql.exec('PRAGMA foreign_keys=ON');
 const folder=new URL('../../../migrations/',import.meta.url);
 for(const name of readdirSync(folder).filter(n=>n.endsWith('.sql')).sort())sql.exec(readFileSync(new URL(name,folder),'utf8'));
 sql.exec("INSERT INTO users VALUES ('a','UTC',1,1),('b','UTC',1,1); INSERT INTO contexts(user_id,id,name,created_at,updated_at) VALUES ('b','private-context','Test',1,1);");
 // SQLite adapter for actual repository SQL; Wrangler local D1 migration test is separate.
 const db={prepare:(query:string)=>({bind:(...args:SQLInputValue[])=>({
  first:async()=>sql.prepare(query).get(...args)??null,
  all:async()=>({results:sql.prepare(query).all(...args)}),
  run:async()=>({meta:{changes:Number(sql.prepare(query).run(...args).changes)}}),
 })})} as unknown as D1Database;
 const app=createApp({clock:()=>1000,verify:async(_db,token)=>token===a?{userId:'a',expiresAt:2000}:token===b?{userId:'b',expiresAt:2000}:null});
 const request=(path:string,method='GET',body?:unknown,token:string|null=a,source=origin)=>app.request(origin+'/api/v1/tasks'+path,{
  method,headers:{...(token?{Cookie:'__Host-ph_session='+token}:{}),Origin:source,...(body===undefined?{}:{'Content-Type':'application/json'})},...(body===undefined?{}:{body:JSON.stringify(body)})
 },{DB:db,APP_ORIGIN:origin});
 return {request,sql};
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
