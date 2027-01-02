import {describe,it,expect} from 'vitest';
import {advance,defaultGtd,occurrence,planMeta,type Repeat} from '../../../../../shared/gtd/model';
describe('GTD 0.8.1 occurrence semantics',()=>{
 const r:Repeat={unit:'month',every:1,start:'2027-01-31',index:0,seriesId:'series'};
 it('keeps the original month anchor, including February',()=>{
  expect([0,1,2].map(n=>occurrence(r,n))).toEqual(['2027-01-31','2027-02-28','2027-03-31']);
  expect(advance(r,'2027-04-02',1).missed).toMatchObject({first:'2027-01-31',last:'2027-02-28',count:2,anchor:r.start});
 });
 it('records skipped and actual completion and resets the checklist',()=>{
  const plan=planMeta({...defaultGtd(),repeat:r,seriesId:r.seriesId,checklist:[{id:'one',title:'Step',done:true}],deferUntil:'2027-04-01'},undefined,true,Date.parse('2027-04-02T12:00Z'),'unused');
  expect(plan.history.map(x=>[x.entry.outcome,x.entry.count])).toEqual([['skipped',2],['done',1]]);
  expect(plan.next).toMatchObject({repeat:{index:3},deferUntil:null,checklist:[{done:false}]});
  expect(plan.meta.repeat).toBeNull();
 });
});
