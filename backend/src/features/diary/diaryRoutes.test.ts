import {describe,it,expect} from 'vitest';
import {fixture,b} from '../../test/fixture';
const meal={title:'Synthetic meal',date:'2026-11-30',time:'13:00',meal:'lunch',grams:200,kcal:300,protein:null,fat:0,carbs:null,source:'photo',notes:''};
const night={type:'night',startMs:Date.parse('2026-11-29T20:30:00Z'),endMs:Date.parse('2026-11-30T04:30:00Z'),timezone:'Europe/Moscow',quality:4,notes:''};
type Entry={id:string;version:number;deletedAt:number|null};
async function entry(response:Response,status=200):Promise<Entry>{expect(response.status).toBe(status);return response.json() as Promise<Entry>;}
describe('owner-scoped diary API with migrated SQLite',()=>{
 it('preserves unknown nutrient values, filters dates and refuses stale or cross-owner edits',async()=>{
  const {request}=fixture();
  expect((await request('/meals','POST',{...meal,kcal:-1})).status).toBe(400);
  expect((await request('/meals','POST',{...meal,userId:'b'})).status).toBe(400);
  const m=await entry(await request('/meals','POST',meal),201);
  expect(m).toMatchObject({protein:null,fat:0,kcal:300,source:'photo'});
  expect((await request('/meals/'+m.id,'GET',undefined,b)).status).toBe(404);
  expect(await (await request('/meals?from=2026-12-01')).json()).toEqual({items:[],nextCursor:null});
  const saved=await entry(await request('/meals/'+m.id,'PUT',{version:m.version,data:{...meal,kcal:350}}));
  expect(saved).toMatchObject({id:m.id,kcal:350,source:'manual'});
  expect((await request('/meals/'+m.id,'PUT',{version:m.version,data:meal})).status).toBe(409);
  const trashed=await entry(await request('/meals/'+m.id+'/trash','POST',{version:saved.version}));
  expect(await (await request('/meals')).json()).toEqual({items:[],nextCursor:null});
  expect((await request('/meals/'+m.id+'/restore','POST',{version:trashed.version},b)).status).toBe(404);
  expect(await entry(await request('/meals/'+m.id+'/restore','POST',{version:trashed.version}))).toMatchObject({deletedAt:null,kcal:350});
 });
 it('derives wake date and rejects overlap including restore, without affecting another owner',async()=>{
  const {request}=fixture();
  const s=await entry(await request('/sleep','POST',night),201);
  expect(s).toMatchObject({day:'2026-11-30',start:'2026-11-29T23:30',end:'2026-11-30T07:30'});
  expect((await request('/sleep','POST',night)).status).toBe(409);
  expect((await request('/sleep','POST',night,b)).status).toBe(201);
  expect((await request('/sleep','POST',{...night,timezone:'Not/AZone'})).status).toBe(400);
  expect((await request('/sleep','POST',{...night,endMs:night.startMs})).status).toBe(400);
  const trashed=await entry(await request('/sleep/'+s.id+'/trash','POST',{version:s.version}));
  await entry(await request('/sleep','POST',night),201);
  expect((await request('/sleep/'+s.id+'/restore','POST',{version:trashed.version})).status).toBe(409);
  expect((await request('/sleep','POST',{...night,type:'nap',startMs:night.endMs,endMs:night.endMs+3600000})).status).toBe(201);
 });
 it('updates independent daily fields without erasing others and uses null version for creation',async()=>{
  const {request}=fixture(),path='/metrics/2026-11-30';
  expect(await (await request(path)).json()).toEqual({day:'2026-11-30',energy:null,wellbeing:'',summary:'',version:null});
  const created=await (await request(path,'PATCH',{version:null,energy:4})).json() as {version:number};
  const updated=await request(path,'PATCH',{version:created.version,wellbeing:'Synthetic note'});
  expect(updated.status).toBe(200);expect(await updated.json()).toMatchObject({energy:4,wellbeing:'Synthetic note',summary:''});
  expect((await request(path,'PATCH',{version:created.version,summary:'Stale'})).status).toBe(409);
  expect(await (await request(path,'GET',undefined,b)).json()).toMatchObject({version:null,energy:null});
  expect((await request(path,'PATCH',{version:null,energy:6},b)).status).toBe(400);
 });
});
