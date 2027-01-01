import {describe,it,expect} from 'vitest';
import {fixture,b} from '../../test/fixture';
import {executeInterval,webActor} from './service';
import {hashToken} from '../../auth/sessionRepository';
import {a} from '../../test/fixture';
import type {Series} from '../../../../shared/calendar/model';
const path='/calendar/task-interval',interval={startMs:Date.parse('2027-01-05T10:00Z'),endMs:Date.parse('2027-01-05T11:00Z'),timezone:'Europe/Moscow'};
describe('task interval confirmation',()=>{
 it('reserves, replays, rejects conflict, releases without changing task',async()=>{
  const {request,sql}=fixture();
  const task=await (await request('/tasks','POST',{title:'Synthetic task'})).json() as {id:string;version:number};
  const cmd={taskId:task.id,taskVersion:task.version,blockVersion:null,operationId:crypto.randomUUID(),interval};
  expect((await request(path,'POST',cmd,b)).status).toBe(404);
  expect((await request(path,'POST',cmd,undefined,'https://evil.example')).status).toBe(403);
  const proposed=await request(path,'POST',cmd);expect(proposed.status).toBe(202);
  const {confirmationToken}=await proposed.json() as {confirmationToken:string};
  expect(sql.prepare('SELECT count(*) n FROM task_intervals').get()?.n).toBe(0);
  const confirmed=await request(path,'POST',{...cmd,confirmationToken});expect(confirmed.status).toBe(200);
  const committed=await confirmed.json() as {block:{id:string;version:number}};
  expect(await (await request(path,'POST',{...cmd,confirmationToken})).json()).toEqual(committed);
  const {items}=await (await request('/calendar')).json() as {items:Series[]};expect(items).toHaveLength(1);expect(items[0].taskLink?.taskId).toBe(task.id);
  const other=await (await request('/tasks','POST',{title:'Other'})).json() as {id:string;version:number};
  expect((await request(path,'POST',{...cmd,operationId:crypto.randomUUID(),taskId:other.id,taskVersion:other.version})).status).toBe(409);
  const remove={...cmd,operationId:crypto.randomUUID(),blockVersion:committed.block.version,interval:null};
  const p=await (await request(path,'POST',remove)).json() as {confirmationToken:string};
  expect((await request(path,'POST',{...remove,confirmationToken:p.confirmationToken})).status).toBe(200);
  expect(await (await request('/calendar')).json()).toEqual({items:[],nextCursor:null});
  expect(await (await request('/tasks/'+task.id)).json()).toMatchObject({title:'Synthetic task',status:'inbox',version:task.version});
 });
 it('fails closed for missing Tyuttori coverage and new event after preview',async()=>{
  const {request,db}=fixture();const t=await (await request('/tasks','POST',{title:'Synthetic'})).json() as {id:string;version:number};
  const cmd={taskId:t.id,taskVersion:t.version,blockVersion:null,operationId:crypto.randomUUID(),interval};
  const result=await executeInterval({DB:db,TYUTTORI_OWNER:'a'} as Parameters<typeof executeInterval>[0],webActor('a',await hashToken(a)),cmd,()=>1000);
  expect(result).toMatchObject({status:503,error:'schedule_unconfirmed'});
  const p=await (await request(path,'POST',cmd)).json() as {confirmationToken:string};
  expect((await request('/calendar','POST',{id:crypto.randomUUID(),data:{title:'Busy',notes:'',allDay:false,start:'2027-01-05T10:30',end:'2027-01-05T11:30',timezone:'UTC',recurrence:{frequency:'none',count:null,until:null}}})).status).toBe(201);
  expect((await request(path,'POST',{...cmd,confirmationToken:p.confirmationToken})).status).toBe(409);
 });
});
