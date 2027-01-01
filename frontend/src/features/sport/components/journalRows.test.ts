import {describe,expect,it} from 'vitest';
import {journalRows,knownRange,rangeLabel} from './journalRows';
import type {ExerciseSet,Exercise} from '../model/workouts';
const set=(id:string,name:string,exerciseId:string|null,reps:number|null,kg:number|null):ExerciseSet=>({id,name,exerciseId,reps,kg,minutes:null});
const exercise=(id:string,groups:string[]):Exercise=>({id,name:'Жим',groups,aliases:[],version:1,deletedAt:null});
describe('compact journal presentation',()=>{
 it('groups nonadjacent sets by identity and keeps first names/order and catalogue groups',()=>{
  const sets=[set('1','Жим A','a',8,7.5),set('2','Жим A','b',12,0),set('3','Жим переименован','a',12,null),set('4',' Тяга  блока ',null,10,20),set('5','тяга блока',null,null,20)];
  const before=JSON.stringify(sets);
  const rows=journalRows(sets,[exercise('a',['Грудь']),exercise('b',['Спина'])]);
  expect(rows.map(r=>[r.key,r.name,r.groups,r.sets])).toEqual([['id:a','Жим A',['Грудь'],2],['id:b','Жим A',['Спина'],1],['legacy:тяга блока',' Тяга  блока ',[],2]]);
  expect(rows[0].reps).toEqual({min:8,max:12,known:2,total:2});
  expect(rows[0].kg).toEqual({min:7.5,max:7.5,known:1,total:2});
  expect(rows[2].reps.known).toBe(1);
  expect(JSON.stringify(sets)).toBe(before);
 });
 it('formats independent partial ranges, unknowns, zero and exact decimals',()=>{
  expect(rangeLabel(knownRange([8,12,10,null]))).toEqual({visual:'8–12*',spoken:'от 8 до 12, известно 3 из 4',partial:true});
  expect(rangeLabel(knownRange([7.125,null]),' кг').visual).toBe('7,125 кг*');
  expect(rangeLabel(knownRange([0,0]),' кг').visual).toBe('0 кг');
  expect(rangeLabel(knownRange([null,null]),' кг')).toEqual({visual:'—',spoken:'нет данных',partial:false});
  expect(journalRows([],[])).toEqual([]);
 });
});
