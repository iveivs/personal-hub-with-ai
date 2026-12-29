import {describe,it,expect,vi} from 'vitest';
import {createApiClient} from '../shared/api/client';
import {createDiaryApi,decodeRecord,diaryData} from '../shared/api/diary';
import {mealContract} from '../features/nutrition/data/remoteMeals';
import {sleepContract} from '../features/sleep/data/remoteSleep';
import {workoutContract} from '../features/sport/data/remoteWorkouts';
import {decodeMetric} from '../features/metrics/data/remoteMetrics';
const meal={id:'m',title:'Test',date:'2026-01-01',time:null,meal:'lunch',source:'manual',notes:'',grams:null,kcal:300,protein:null,fat:0,carbs:null,createdAt:1,version:2,deletedAt:null};
const response=(v:unknown)=>new Response(JSON.stringify(v),{status:200});
describe('remote diary contracts',()=>{
 it('decodes meal metadata, preserves nulls and uses expected version for writes',async()=>{
  const mock=vi.fn<typeof fetch>().mockResolvedValueOnce(response({items:[meal],nextCursor:null})).mockResolvedValueOnce(response({items:[],nextCursor:null})).mockResolvedValueOnce(response({...meal,kcal:350,version:3}));
  const api=createDiaryApi(mealContract,createApiClient(mock));
  const data=await api.load();
  expect(diaryData(data).entries[0]).toMatchObject({kcal:300,protein:null,fat:0});
  expect(diaryData(data).entries[0]).not.toHaveProperty('version');
  await api.save({...data.entries[0].entry,kcal:350},data.entries[0]);
  expect(JSON.parse(String(mock.mock.calls.at(-1)?.[1]?.body))).toMatchObject({version:2,data:{kcal:350,protein:null}});
  expect(()=>decodeRecord(mealContract,{...meal,version:'2'})).toThrow('invalid_response');
 });
 it('keeps stored sleep instants and timezone when editing notes',()=>{
  const startMs=Date.parse('2026-01-10T20:00:00Z'),endMs=startMs+8*3600000;
  const s=decodeRecord(sleepContract,{id:'s',day:'2026-01-11',start:'2026-01-10T23:00',end:'2026-01-11T07:00',startMs,endMs,timezone:'Europe/Moscow',type:'night',quality:null,notes:'',createdAt:1,version:2,deletedAt:null}).entry;
  expect(sleepContract.encodeDraft({...s,notes:'Changed'},s)).toEqual({startMs,endMs,day:'2026-01-11',timezone:'Europe/Moscow',type:'night',quality:null,notes:'Changed',durationMinutes:null,awakeMinutes:null,approximate:false});
 });
 it('maps sport type codes and validates daily metric data',()=>{
  const w=decodeRecord(workoutContract,{id:'w',date:'2026-01-01',type:'strength',title:'Test',minutes:60,kcal:null,bpm:null,notes:'',sets:[{id:'a',name:'Test',kg:60,reps:10,minutes:null}],source:'manual',externalId:null,createdAt:1,version:2,deletedAt:null}).entry;
  expect(w.type).toBe('Силовая');expect(workoutContract.encodeDraft(w)).toMatchObject({type:'strength',sets:w.sets});
  expect(decodeMetric({day:'2026-01-01',energy:null,wellbeing:'',summary:'',version:null},'2026-01-01').version).toBeNull();
  expect(()=>decodeMetric({day:'2026-01-01',energy:6,wellbeing:'',summary:'',version:1},'2026-01-01')).toThrow('invalid_response');
 });
});
