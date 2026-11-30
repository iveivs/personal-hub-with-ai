import {describe,it,expect} from 'vitest';
import {fixture,b} from '../../test/fixture';
type Task={id:string;version:number;tagIds:string[]};
describe('atomic task and tag writes',()=>{
 it('creates and edits with tags, rejects foreign tags without partial updates',async()=>{
  const {request,sql}=fixture();
  const tag=await (await request('/tags','POST',{name:'One'})).json() as {id:string};
  const other=await (await request('/tags','POST',{name:'Other'},b)).json() as {id:string};
  expect((await request('/tasks','POST',{title:'Invalid',tagIds:[other.id]})).status).toBe(400);
  expect(sql.prepare("SELECT COUNT(*) AS n FROM tasks").get()).toMatchObject({n:0});
  const response=await request('/tasks','POST',{title:'Test',tagIds:[tag.id]});
  expect(response.status).toBe(201);
  const t=await response.json() as Task;
  expect(t.tagIds).toEqual([tag.id]);
  expect((await request('/tasks/'+t.id,'PATCH',{version:t.version,title:'Invalid',tagIds:[other.id]})).status).toBe(409);
  expect(await (await request('/tasks/'+t.id)).json()).toMatchObject({title:'Test',version:t.version,tagIds:[tag.id]});
  const saved=await request('/tasks/'+t.id,'PATCH',{version:t.version,title:'Updated',tagIds:[]});
  expect(saved.status).toBe(200);expect(await saved.json()).toMatchObject({title:'Updated',tagIds:[]});
  expect((await request('/tasks/'+t.id,'PATCH',{version:t.version,tagIds:[tag.id]})).status).toBe(409);
  expect(await (await request('/tasks/'+t.id)).json()).toMatchObject({tagIds:[]});
 });
 it('rolls back metadata when tag insertion fails',async()=>{
  const {request,sql}=fixture();
  const t=await (await request('/tasks','POST',{title:'Original'})).json() as Task;
  const tag=await (await request('/tags','POST',{name:'One'})).json() as {id:string};
  sql.exec("CREATE TRIGGER test_fail_tag BEFORE INSERT ON task_tags BEGIN SELECT RAISE(ABORT,'test failure'); END;");
  expect((await request('/tasks/'+t.id,'PATCH',{version:t.version,title:'Changed',tagIds:[tag.id]})).status).toBe(500);
  expect(await (await request('/tasks/'+t.id)).json()).toMatchObject({title:'Original',version:t.version,tagIds:[]});
 });
});
