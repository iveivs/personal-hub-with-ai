import {describe,it,expect} from 'vitest';
import {makeSeries,occurrences,changeSeries,remainingDraft,dateOf,instant,wallAt,isDraft,type EventDraft} from '../../../../shared/calendar/model';
const base:EventDraft={title:'Lesson',notes:'',allDay:false,start:'2026-03-22T09:00',end:'2026-03-22T10:00',timezone:'Europe/Berlin',recurrence:{frequency:'weekly',until:null,count:4}};
const list=(s:ReturnType<typeof makeSeries>,from='2026-03-01',to='2026-06-01',zone='UTC')=>occurrences(s,from,to,zone);
describe('calendar domain',()=>{
 it('keeps wall time through DST, converts to display zone, resolves gap and overlap',()=>{
  const rows=list(makeSeries('x',base,1));
  expect(rows.map(r=>wallAt(r.startMs!,'UTC'))).toEqual(['2026-03-22T08:00','2026-03-29T07:00','2026-04-05T07:00','2026-04-12T07:00']);
  expect(wallAt(instant('2026-03-29T02:30','Europe/Berlin'),'Europe/Berlin')).toBe('2026-03-29T03:30');
  expect(wallAt(instant('2026-10-25T02:30','Europe/Berlin'),'UTC')).toBe('2026-10-25T00:30');
 });
 it('counts valid dates, skips nonexistent monthly/yearly dates, supports inclusive until',()=>{
  const d={...base,allDay:true,start:'2024-01-31',end:'2024-01-31',recurrence:{frequency:'monthly' as const,until:null,count:3}};
  expect([0,1,2,3].map(i=>dateOf(d,i))).toEqual(['2024-01-31','2024-03-31','2024-05-31',null]);
  const leap={...d,start:'2024-02-29',end:'2024-02-29',recurrence:{frequency:'yearly' as const,until:'2028-02-29',count:null}};
  expect([0,1,2].map(i=>dateOf(leap,i))).toEqual(['2024-02-29','2028-02-29',null]);
  expect(list(makeSeries('x',d,1),'2024-05-01','2024-06-01').map(e=>e.ordinal)).toEqual([2]);
 });
 it('projects all-day without zone shift and overnight events into both days',()=>{
  const all={...base,allDay:true,start:'2026-03-22',end:'2026-03-23',recurrence:{frequency:'none' as const,until:null,count:null}};
  expect(list(makeSeries('x',all,1),'2026-03-23','2026-03-23','Pacific/Honolulu')).toHaveLength(1);
  const overnight={...base,start:'2026-03-22T23:30',end:'2026-03-23T01:00'};
  expect(list(makeSeries('x',overnight,1),'2026-03-23','2026-03-23','Europe/Berlin')).toHaveLength(1);
 });
 it('moves an exception outside its original range without duplication',()=>{
  const series=makeSeries('x',base,1),draft={...base,start:'2026-05-01T10:00',end:'2026-05-01T11:00',title:'Moved'};
  const {current}=changeSeries(series,{kind:'edit',scope:'one',ordinal:1,draft},2,'y');
  expect(list(current,'2026-03-29','2026-03-29')).toEqual([]);
  expect(list(current,'2026-05-01','2026-05-01').map(e=>e.fields.title)).toEqual(['Moved']);
  expect(list(current)).toHaveLength(4);
 });
 it('splits future and keeps independent exceptions and count',()=>{
  let series=makeSeries('x',base,1);
  series=changeSeries(series,{kind:'trash',scope:'one',ordinal:3},2,'y').current;
  const draft={...remainingDraft(series,2),title:'Future'};
  const result=changeSeries(series,{kind:'edit',scope:'future',ordinal:2,draft},3,'y');
  expect(list(result.current).map(e=>e.ordinal)).toEqual([0,1]);
  expect(result.next?.draft.recurrence.count).toBe(2);
  expect(list(result.next!).map(e=>e.fields.title)).toEqual(['Future']);
  const restored=changeSeries(result.next!,{kind:'restore',scope:'one',ordinal:1},4,'z').current;
  expect(list(restored)).toHaveLength(2);
 });
 it('restores nested tail deletions without restoring previously deleted occurrences',()=>{
  let s=makeSeries('x',base,1);
  s=changeSeries(s,{kind:'trash',scope:'future',ordinal:3},2,'y').current;
  s=changeSeries(s,{kind:'trash',scope:'future',ordinal:1},3,'y').current;
  s=changeSeries(s,{kind:'restore',scope:'future',ordinal:1},4,'y').current;
  expect(list(s).map(e=>e.ordinal)).toEqual([0,1,2]);
  s=changeSeries(s,{kind:'trash',scope:'series',ordinal:0},5,'y').current;
  expect(list(s)).toEqual([]);
  s=changeSeries(s,{kind:'restore',scope:'series',ordinal:0},6,'y').current;
  expect(list(s)).toHaveLength(3);
 });
 it('rejects invalid fields and invalid recurrence ends',()=>{
  expect(isDraft({...base,timezone:'Not/AZone'})).toBe(false);
  expect(isDraft({...base,end:base.start})).toBe(false);
  expect(isDraft({...base,recurrence:{...base.recurrence,until:'2026-04-01'}})).toBe(false);
  expect(isDraft({...base,userId:'a'})).toBe(false);
 });
});
