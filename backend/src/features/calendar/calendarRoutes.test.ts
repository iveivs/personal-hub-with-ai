import {describe,it,expect} from 'vitest';
import {fixture,b} from '../../test/fixture';
import {occurrences,type Series,type EventDraft} from '../../../../shared/calendar/model';
const draft:EventDraft={title:'Test event',notes:'',allDay:false,start:'2026-03-22T09:00',end:'2026-03-22T10:00',timezone:'Europe/Berlin',recurrence:{frequency:'weekly',until:null,count:4}};
const id='c1817cbc-ccc1-4ec1-a434-b1d71f9c8149',path='/calendar/'+id;
describe('calendar API',()=>{
 it('authorizes reads and writes, validates payload and is idempotent on create',async()=>{
  const {request}=fixture();
  expect((await request('/calendar','GET',undefined,null)).status).toBe(401);
  expect((await request('/calendar','POST',{id,data:draft},undefined,'https://evil.example')).status).toBe(403);
  expect((await request('/calendar','POST',{id,data:{...draft,timezone:'bad'}})).status).toBe(400);
  expect((await request('/calendar','POST',{id,data:draft,userId:'b'})).status).toBe(400);
  expect((await request('/calendar','POST',{id,data:draft})).status).toBe(201);
  expect((await request('/calendar','POST',{id,data:draft})).status).toBe(200);
  expect((await request(path,'GET',undefined,b)).status).toBe(404);
  expect(await (await request('/calendar','GET',undefined,b)).json()).toEqual({items:[],nextCursor:null});
  const rows=await (await request('/calendar')).json() as {items:Series[]};expect(rows.items).toHaveLength(1);
  expect((await request(path+'/change','POST',{kind:'trash',scope:'series',ordinal:0,version:rows.items[0].version},b)).status).toBe(404);
 });
 it('atomically splits future, rejects stale writes and restores deletion',async()=>{
  const {request,sql}=fixture();
  const created=await (await request('/calendar','POST',{id,data:draft})).json() as Series;
  const split={kind:'edit',scope:'future',ordinal:2,version:created.version,draft:{...draft,title:'Future',start:'2026-04-05T09:00',end:'2026-04-05T10:00',recurrence:{...draft.recurrence,count:2}}};
  const response=await request(path+'/change','POST',split);
  expect(response.status).toBe(200);
  const {current,next}=await response.json() as {current:Series;next:Series};
  expect(occurrences(current,'2026-03-01','2026-05-01','UTC')).toHaveLength(2);
  expect(occurrences(next,'2026-03-01','2026-05-01','UTC')).toHaveLength(2);
  expect((await request(path+'/change','POST',split)).status).toBe(409);
  expect(sql.prepare('SELECT count(*) AS n FROM calendar_series').get()?.n).toBe(2);
  const deleted=await (await request('/calendar/'+next.id+'/change','POST',{kind:'trash',scope:'series',ordinal:0,version:next.version})).json() as {current:Series};
  expect(deleted.current.deletedAt).not.toBeNull();
  const restored=await (await request('/calendar/'+next.id+'/change','POST',{kind:'restore',scope:'series',ordinal:0,version:deleted.current.version})).json() as {current:Series};
  expect(restored.current.deletedAt).toBeNull();
 });
 it('rolls back both rows if a split insert fails',async()=>{
  const {request,sql}=fixture();
  const created=await (await request('/calendar','POST',{id,data:draft})).json() as Series;
  sql.exec("CREATE TRIGGER no_split BEFORE INSERT ON calendar_series BEGIN SELECT RAISE(ABORT,'synthetic_split_failure'); END;");
  const response=await request(path+'/change','POST',{kind:'edit',scope:'future',ordinal:2,version:created.version,draft});
  expect(response.status).toBe(500);
  expect(await (await request(path)).json()).toEqual(created);
  expect(sql.prepare('SELECT count(*) AS n FROM calendar_series').get()?.n).toBe(1);
 });

});
