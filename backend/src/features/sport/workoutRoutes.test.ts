import {describe,it,expect} from 'vitest';
import {fixture,b} from '../../test/fixture';
const draft={date:'2026-11-30',title:'Synthetic workout',type:'strength',minutes:60,kcal:null,bpm:null,notes:'',sets:[{id:'one',name:'Test',kg:60,reps:10,minutes:null},{id:'two',name:'Test',kg:65,reps:8,minutes:null}]};
type Entry={id:string;version:number;deletedAt:number|null;sets:typeof draft.sets};
async function entry(r:Response,status=200):Promise<Entry>{expect(r.status).toBe(status);return r.json() as Promise<Entry>;}
describe('owner-scoped workout API',()=>{
 it('creates ordered sets and edits with optimistic version, preserving data on conflict',async()=>{
  const {request}=fixture();
  const first=await entry(await request('/workouts','POST',draft),201);
  expect(first).toMatchObject({sets:draft.sets,source:'manual',externalId:null});
  const path='/workouts/'+first.id;
  expect(await entry(await request(path))).toMatchObject({sets:draft.sets});
  expect((await request(path,'GET',undefined,b)).status).toBe(404);
  expect((await request(path,'PUT',{version:first.version,data:draft},b)).status).toBe(404);
  const next=await entry(await request(path,'PUT',{version:first.version,data:{...draft,sets:[draft.sets[1]]}}));
  expect(next.sets).toEqual([draft.sets[1]]);
  expect((await request(path,'PUT',{version:first.version,data:draft})).status).toBe(409);
  expect((await entry(await request(path))).sets).toEqual([draft.sets[1]]);
  expect((await request(path,'PUT',{version:next.version,data:{...draft,sets:[draft.sets[0],draft.sets[0]]}})).status).toBe(400);
  expect((await entry(await request(path))).sets).toEqual([draft.sets[1]]);
 });
 it('filters months and restores workout sets from trash',async()=>{
  const {request}=fixture();
  const first=await entry(await request('/workouts','POST',draft),201);
  const path='/workouts/'+first.id;
  expect(await (await request('/workouts?from=2026-12-01')).json()).toEqual({items:[],nextCursor:null});
  expect(await (await request('/workouts','GET',undefined,b)).json()).toEqual({items:[],nextCursor:null});
  const trashed=await entry(await request(path+'/trash','POST',{version:first.version}));
  expect(await (await request('/workouts')).json()).toEqual({items:[],nextCursor:null});
  expect(await (await request('/workouts?view=trash')).json()).toMatchObject({items:[{id:first.id,sets:draft.sets}]});
  expect((await request(path+'/restore','POST',{version:trashed.version},b)).status).toBe(404);
  expect(await entry(await request(path+'/restore','POST',{version:trashed.version}))).toMatchObject({deletedAt:null,sets:draft.sets});
 });
 it('rolls back the entire batch if a child insert fails',async()=>{
  const {request,sql}=fixture();
  const first=await entry(await request('/workouts','POST',draft),201);
  sql.exec("CREATE TRIGGER test_fail_set BEFORE INSERT ON workout_sets WHEN NEW.exercise_name='Rejected' BEGIN SELECT RAISE(ABORT,'test failure'); END;");
  const path='/workouts/'+first.id;
  expect((await request(path,'PUT',{version:first.version,data:{...draft,title:'Changed',sets:[{...draft.sets[0],name:'Rejected'}]}})).status).toBe(500);
  expect(await entry(await request(path))).toMatchObject({title:draft.title,version:first.version,sets:draft.sets});
 });
});
