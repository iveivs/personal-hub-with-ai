import {describe,it,expect} from 'vitest';
import {fixture,b} from '../../test/fixture';
const draft={date:'2026-01-11',direction:'expense',amountMinor:12345,category:'  Test   category ',title:'Test entry',notes:''};
type Entry={id:string;version:number;amountMinor:number};
describe('finance API',()=>{
 it('stores exact minor units, validates input and isolates owner records',async()=>{
  const {request}=fixture();
  expect((await request('/finance','GET',undefined,null)).status).toBe(401);
  for(const amountMinor of [0,-1,1.25,10000000001])expect((await request('/finance','POST',{...draft,amountMinor})).status).toBe(400);
  expect((await request('/finance','POST',{...draft,userId:'b'})).status).toBe(400);
  const created=await request('/finance','POST',draft);expect(created.status).toBe(201);
  const row=await created.json() as Entry;
  expect(row).toMatchObject({amountMinor:12345,category:'Test category',direction:'expense'});
  expect((await request('/finance/'+row.id,'GET',undefined,b)).status).toBe(404);
  expect(await (await request('/finance','GET',undefined,b)).json()).toEqual({items:[],nextCursor:null});
  expect(await (await request('/finance?from=2026-02-01')).json()).toEqual({items:[],nextCursor:null});
  const edit=await request('/finance/'+row.id,'PUT',{version:row.version,data:{...draft,amountMinor:12346}});
  expect(edit.status).toBe(200);
  expect(await edit.json()).toMatchObject({amountMinor:12346});
  expect((await request('/finance/'+row.id,'PUT',{version:row.version,data:draft})).status).toBe(409);
 });
 it('supports reversible trash and does not include trash in active records',async()=>{
  const {request}=fixture();
  const row=await (await request('/finance','POST',draft)).json() as Entry;
  const path='/finance/'+row.id;
  const trashed=await request(path+'/trash','POST',{version:row.version});expect(trashed.status).toBe(200);
  const deleted=await trashed.json() as Entry;
  expect(await (await request('/finance')).json()).toEqual({items:[],nextCursor:null});
  expect(await (await request('/finance?view=trash')).json()).toMatchObject({items:[{id:row.id,amountMinor:12345}]});
  expect((await request(path+'/restore','POST',{version:deleted.version},b)).status).toBe(404);
  expect((await request(path+'/restore','POST',{version:deleted.version})).status).toBe(200);
  expect(await (await request('/finance')).json()).toMatchObject({items:[{id:row.id,amountMinor:12345}]});
 });
});
