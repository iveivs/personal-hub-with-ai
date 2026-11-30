import {describe,it,expect} from 'vitest';
import {monthlyStats,workoutsInMonth} from './monthlyStats';
import {shiftMonth} from '../../../shared/lib/dates';
import type {Workout} from './workouts';
const make=(id:string,date:string,minutes:number|null):Workout=>({id,date,minutes,title:'Test',type:'Силовая',kcal:null,bpm:null,notes:'',sets:[],source:'manual',externalId:null});
describe('monthly sport dashboard',()=>{
 it('uses calendar month boundaries including year changes',()=>{
  const entries=[make('a','2026-11-30',45),make('b','2026-12-01',60),make('c','2026-12-31',null),make('d','2027-01-01',30)];
  expect(workoutsInMonth(entries,'2026-12').map(w=>w.id)).toEqual(['c','b']);
  expect(shiftMonth('2026-12',1)).toBe('2027-01');
  expect(shiftMonth('2026-01',-1)).toBe('2025-12');
  expect(monthlyStats(entries,'2026-12')).toMatchObject({count:2,days:2,minutes:60,timed:1,sets:0,volume:null});
 });
 it('counts workout days and repeated exercises without double counting',()=>{
  const a={...make('a','2026-12-01',30),sets:[{id:'s',name:'Жим',kg:60,reps:10,minutes:null}]};
  const b={...make('b','2026-12-01',20),sets:[{id:'s',name:'жим',kg:65,reps:8,minutes:null}]};
  expect(monthlyStats([a,b],'2026-12')).toMatchObject({count:2,days:1,minutes:50,sets:2,exercises:1,volume:1120});
  expect(monthlyStats([a,b],'2026-11')).toMatchObject({count:0,minutes:null,volume:null});
 });
});
