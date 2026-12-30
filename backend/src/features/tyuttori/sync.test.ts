import {describe,it,expect} from 'vitest';
import {fixture,b} from '../../test/fixture';
import type {Bindings} from '../../types';
import {synchronize,status,aiScheduleReady} from './sync';
import {externalSeries,validateSnapshot,type Range} from './contract';
import {CalendarRepository} from '../calendar/calendarRepository';
import {freeIntervals} from '../ai/availabilityModel';
import {occurrences} from '../../../../shared/calendar/model';
const start=Date.parse('2026-12-31T00:00:00.000Z'),range:Range={from:start,to:start+86400000};
const lesson=(id:string,extra:Record<string,unknown>={})=>({id,sourceLessonId:'row-'+id,studentId:'student-'+id,studentName:'Synthetic '+id,
 startsAt:'2026-12-31T09:00:00.123Z',endsAt:'2026-12-31T10:00:00.456Z',updatedAt:'2026-12-30T20:00:00.000Z',timezone:'Europe/Moscow',lessonType:'regular',status:'scheduled',
 location:null,seriesId:null,groupSessionId:null,doubleLessonId:null,...extra});
const snap=(now:number,lessons:unknown[],r=range,extra:Record<string,unknown>={})=>({schemaVersion:1,workspaceId:'w',teacherId:'t',snapshotId:String(now),snapshotAt:new Date(now).toISOString(),range:{from:new Date(r.from).toISOString(),to:new Date(r.to).toISOString()},complete:true,lessons,...extra});
const cfg=(db:D1Database):Bindings=>({DB:db,TYUTTORI_OWNER:'a',TYUTTORI_WORKSPACE_ID:'w',TYUTTORI_TEACHER_ID:'t',TYUTTORI_TOKEN:'synthetic-never-real'});
const transport=(data:unknown,code=200,headers:Record<string,string>={})=>async(url:RequestInfo|URL,init?:RequestInit)=>{
 const u=new URL(String(url));expect(u.origin).toBe('https://tyuttori.ru');expect(u.pathname).toBe('/api/app-data');expect(u.searchParams.get('view')).toBe('schedule');
 expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer synthetic-never-real');expect(init?.redirect).toBe('manual');
 return Response.json(data,{status:code,headers});
};
describe('Tyuttori authoritative cache',()=>{
 it('validates range, owner identity, unique instances and completeness; projects exact milliseconds',async()=>{
  const x=snap(start,[lesson('1')]);const s=validateSnapshot(x,range,'w','t',start);
  const row=await externalSeries('w',s.lessons[0]);
  const [hit]=occurrences(row,'2026-12-31','2026-12-31','Europe/Moscow');
  expect(hit.startMs).toBe(Date.parse('2026-12-31T09:00:00.123Z'));expect(hit.endMs).toBe(Date.parse('2026-12-31T10:00:00.456Z'));
  for(const bad of [{...x,complete:false},{...x,workspaceId:'other'},{...x,teacherId:'other'},{...x,lessons:[lesson('1'),lesson('1')]},{...x,lessons:[lesson('1',{endsAt:'2026-12-31T08:00:00.000Z'})]},{...x,range:{...x.range,to:'2027-01-02T00:00:00.000Z'}}])expect(()=>validateSnapshot(bad,range,'w','t',start)).toThrow('invalid_snapshot');
 });
 it('reconciles moves, cancellation, complete empty range and preserves unrelated/manual records',async()=>{
  const {db,sql,request}=fixture(),env=cfg(db);let now=start;
  const run=(data:unknown,r=range)=>synchronize(env,'a',r,'manual',()=>now,transport(data));
  const manual='c1817cbc-ccc1-4ec1-a434-b1d71f9c8149';
  expect((await request('/calendar','POST',{id:manual,data:{title:'Manual',notes:'',allDay:false,start:'2026-12-31T11:00',end:'2026-12-31T12:00',timezone:'UTC',recurrence:{frequency:'none',count:null,until:null}}})).status).toBe(201);
  expect((await run(snap(now,[lesson('1'),lesson('2',{groupSessionId:'g'}),lesson('3',{groupSessionId:'g'})]))).fresh).toBe(true);
  const repo=new CalendarRepository(db,'a');let rows=(await repo.list(null,20)).items;expect(rows).toHaveLength(4);
  const id=rows.find(s=>s.source?.id==='1')!.id;
  expect((await request('/calendar/'+id+'/change','POST',{kind:'trash',scope:'series',ordinal:0,version:1})).status).toBe(403);
  expect((await request('/calendar/'+id,'GET',undefined,b)).status).toBe(404);
  expect(freeIntervals(rows,Date.parse('2026-12-31T08:00Z'),Date.parse('2026-12-31T11:00Z'),'UTC')).toEqual([{start:Date.parse('2026-12-31T08:00Z'),end:Date.parse('2026-12-31T09:00:00.123Z')},{start:Date.parse('2026-12-31T10:00:00.456Z'),end:Date.parse('2026-12-31T11:00Z')}]);
  now+=60000;
  const moved=lesson('1',{sourceLessonId:'changed',startsAt:'2026-12-31T12:00:00.000Z',endsAt:'2026-12-31T13:00:00.000Z'});
  expect((await run(snap(now,[moved,lesson('2',{status:'cancelled'})]))).fresh).toBe(true);
  rows=(await repo.list(null,20)).items;expect(rows.map(s=>s.id).sort()).toEqual([id,manual].sort());
  expect(rows.find(s=>s.source)?.source?.sourceLessonId).toBe('changed');
  const next={from:range.to,to:range.to+86400000};now+=60000;
  expect((await run(snap(now,[lesson('other',{startsAt:'2027-01-01T09:00:00.000Z',endsAt:'2027-01-01T10:00:00.000Z'})],next),next)).fresh).toBe(true);
  now+=60000;expect((await run(snap(now,[]))).fresh).toBe(true);
  expect((await repo.list(null,20)).items.map(s=>s.source?.id??s.id).sort()).toEqual([manual,'other'].sort());
  expect(sql.prepare('SELECT count(*) AS n FROM calendar_series').get()?.n).toBe(1);
 });
 it('preserves prior data on upstream failure, malformed/older snapshots, concurrent lease and rollback',async()=>{
  const {db,sql}=fixture(),env=cfg(db);let now=start;
  const run=(data:unknown,code=200,headers:Record<string,string>={})=>synchronize(env,'a',range,'manual',()=>now,transport(data,code,headers));
  expect((await run(snap(now,[lesson('1')]))).fresh).toBe(true);
  const count=()=>sql.prepare('SELECT count(*) AS n FROM tyuttori_lessons').get()?.n;
  now+=60000;expect((await run({error:'rate_limited'},429,{'Retry-After':'120'})).status).toBe('rate_limited');expect(count()).toBe(1);
  expect((await run(snap(now,[]))).status).toBe('rate_limited');expect(count()).toBe(1);
  now+=120000;expect((await run(snap(now,[],range,{complete:false}))).status).toBe('invalid_snapshot');expect(count()).toBe(1);
  now+=60000;expect((await run(snap(start-1,[]))).status).toBe('older_snapshot');expect(count()).toBe(1);
  now+=60000;sql.prepare("UPDATE tyuttori_sync SET lease='synthetic',lease_until=? WHERE user_id='a'").run(now+10000);
  expect((await run(snap(now,[]))).status).toBe('syncing');expect(count()).toBe(1);
  now+=60000;sql.exec("CREATE TRIGGER fail_import BEFORE INSERT ON tyuttori_lessons BEGIN SELECT RAISE(ABORT,'synthetic'); END;");
  expect((await run(snap(now,[lesson('2')]))).status).toBe('unavailable');expect(count()).toBe(1);
  expect((await status(env,'b',range,now)).configured).toBe(false);
  expect(await aiScheduleReady({DB:db},'a',range,()=>now)).toBe(false);
 });
 it('keeps group participants and double parts without summing overlap',async()=>{
  const {db}=fixture(),env=cfg(db);
  const input=[lesson('g1',{groupSessionId:'g'}),lesson('g2',{groupSessionId:'g'}),lesson('d1',{doubleLessonId:'d'}),lesson('d2',{doubleLessonId:'d',startsAt:'2026-12-31T10:00:00.456Z',endsAt:'2026-12-31T11:00:00.000Z'})];
  expect((await synchronize(env,'a',range,'manual',()=>start,transport(snap(start,input)))).fresh).toBe(true);
  const rows=(await new CalendarRepository(db,'a').list(null,20)).items;expect(rows).toHaveLength(4);
  expect(freeIntervals(rows,range.from,range.to,'UTC')).toEqual([{start:range.from,end:Date.parse('2026-12-31T09:00:00.123Z')},{start:Date.parse('2026-12-31T11:00:00.000Z'),end:range.to}]);
 });
});
