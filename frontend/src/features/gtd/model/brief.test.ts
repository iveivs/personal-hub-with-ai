import {describe,it,expect} from 'vitest';
import {buildBrief,schedules,type BriefTask,type BriefRequest} from '../../../../../shared/gtd/brief';
import {makeSeries} from '../../../../../shared/calendar/model';
const at=Date.parse('2027-01-02T12:00Z');
const task=(id:string,fields:Partial<BriefTask>={}):BriefTask=>({id,title:id,status:'next',due:null,focus:null,urgent:false,importance:'normal',deferUntil:null,waitingReview:null,waitingFor:'',waitingResult:'',timeEstimate:'30',energy:null,context:null,projectId:null,createdAt:at,doneAt:null,deletedAt:null,repeat:null,reserved:false,...fields});
const q:BriefRequest={mode:'morning',anchor:'2027-01-02',from:'2027-01-01',to:'2027-01-03',windowStart:'16:00',windowEnd:'20:00'};
const s=makeSeries('a',{title:'busy',notes:'',allDay:false,start:'2027-01-02T16:00',end:'2027-01-02T17:00',timezone:'Europe/Moscow',recurrence:{frequency:'none',count:null,until:null}},at);
describe('GTD Stage C factual brief',()=>{
 it('excludes deferred, reserved and inactive tasks; avoids overlap and keeps unknown estimates unslotted',()=>{
  const r=buildBrief([task('a',{due:q.anchor}),task('b'),task('unknown',{timeEstimate:'60'}),task('deferred',{deferUntil:'2027-01-03'}),task('reserved',{reserved:true}),task('idea',{status:'someday'})],[],q,at,schedules([s],q.anchor,q.anchor));
  expect(r.proposals.map(p=>p.id)).toEqual(['a','b','unknown']);
  expect(r.proposals[0].slot).toEqual({start:Date.parse('2027-01-02T14:00Z'),end:Date.parse('2027-01-02T14:30Z')});
  expect(r.proposals[1].slot?.start).toBe(r.proposals[0].slot!.end);
  expect(r.proposals[2].slot).toBeNull();
 });
 it('does not imply historical zero or free time when not confirmed',()=>{
  const r=buildBrief([task('done',{status:'done',doneAt:at}),task('open')],[],q,at,schedules([s],q.anchor,q.anchor),false);
  expect(r.counts).toEqual({active:1,overdue:0,waiting:0,completed:1});
  expect(r.trend.map(t=>t.count)).toEqual([null,1,null]);expect(r.historyComplete).toBe(false);
  expect(r.schedule[0].busy.length).toBe(1);expect(r.schedule[0].free).toEqual([]);expect(r.proposals[0].slot).toBeNull();
 });
});
