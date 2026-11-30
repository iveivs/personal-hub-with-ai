import {describe,it,expect} from 'vitest';
import {fixture,b} from '../../test/fixture';
type Task={id:string;version:number;title:string;notes:string;tagIds:string[];projectId:string|null;status:string};
type Context={id:string;name:string;version:number};
describe('GTD project operations',()=>{
 it('converts an inbox item atomically, retaining identity and notes',async()=>{
  const {request,sql}=fixture();
  const t=await (await request('/tasks','POST',{title:'Original',notes:'Keep notes'})).json() as Task;
  const tag=await (await request('/tags','POST',{name:'Test'})).json() as {id:string};
  const linked=await (await request('/tasks/'+t.id+'/tags/'+tag.id+'/link','POST',{version:t.version})).json() as Task;
  const body={taskId:t.id,version:linked.version,title:'Project',outcome:'Outcome',first:'First action'};
  expect((await request('/projects/from-inbox','POST',body,b)).status).toBe(404);
  expect((await request('/projects/from-inbox','POST',{...body,version:t.version})).status).toBe(409);
  expect(sql.prepare("SELECT COUNT(*) AS n FROM projects").get()).toMatchObject({n:0});
  const response=await request('/projects/from-inbox','POST',body);expect(response.status).toBe(201);
  const saved=await response.json() as {project:{id:string;version:number};task:Task};
  expect(saved.task).toMatchObject({id:t.id,title:'First action',notes:'Keep notes',tagIds:[tag.id],status:'next',projectId:saved.project.id});
  expect((await request('/projects/from-inbox','POST',body)).status).toBe(409);
  expect(sql.prepare("SELECT COUNT(*) AS n FROM projects").get()).toMatchObject({n:1});
  expect((await request('/projects/'+saved.project.id+'/steps','POST',{title:'Second'},b)).status).toBe(404);
  const next=await request('/projects/'+saved.project.id+'/steps','POST',{title:'Second'});
  expect(next.status).toBe(201);expect(await next.json()).toMatchObject({status:'next',projectId:saved.project.id,title:'Second'});
 });
 it('rolls back project creation when task update fails',async()=>{
  const {request,sql}=fixture();
  const t=await (await request('/tasks','POST',{title:'Original'})).json() as Task;
  sql.exec("CREATE TRIGGER test_fail_conversion BEFORE UPDATE OF project_id ON tasks BEGIN SELECT RAISE(ABORT,'synthetic failure'); END;");
  expect((await request('/projects/from-inbox','POST',{taskId:t.id,version:t.version,title:'Project',outcome:'',first:'First'})).status).toBe(500);
  expect(sql.prepare("SELECT COUNT(*) AS n FROM projects").get()).toMatchObject({n:0});
  expect(await (await request('/tasks/'+t.id)).json()).toMatchObject({status:'inbox',title:'Original',version:t.version});
 });
 it('initializes contexts once and never recreates a removed default',async()=>{
  const {request}=fixture();
  const first=await request('/contexts/initialize','POST');expect(first.status).toBe(200);
  const {items}=await first.json() as {items:Context[]};
  expect(items).toHaveLength(5);expect(items.map(c=>c.name)).toContain('@везде');
  const removed=items.find(c=>c.name==='@дом')!;
  expect((await request('/contexts/'+removed.id+'/remove','POST',{version:removed.version})).status).toBe(200);
  const second=await request('/contexts/initialize','POST');
  expect((await second.json() as {items:Context[]}).items.map(c=>c.name)).not.toContain('@дом');
  expect(await (await request('/contexts','GET',undefined,b)).json()).toMatchObject({items:[{id:'private-context'}]});
 });
});
