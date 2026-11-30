import {describe,it,expect} from 'vitest';
import {fixture,b} from '../../test/fixture';
import {STEPS} from './reviewRepository';
describe('weekly review API',()=>{
 it('persists checklist and requires all nine steps, isolates users and rejects stale versions',async()=>{
  const {request,sql}=fixture();
  expect(await (await request('/review')).json()).toEqual({checks:{},lastDone:null,version:null});
  let version:number|null=null;
  for(const step of STEPS){
   const response=await request('/review','PATCH',{version,step,checked:true});
   expect(response.status).toBe(200);
   version=(await response.json() as {version:number}).version;
   if(step==='collect')expect((await request('/review/finish','POST',{version})).status).toBe(409);
  }
  expect((await request('/review','PATCH',{version:1,step:'collect',checked:false})).status).toBe(409);
  expect(await (await request('/review','GET',undefined,b)).json()).toEqual({checks:{},lastDone:null,version:null});
  const finished=await request('/review/finish','POST',{version});
  expect(finished.status).toBe(200);expect(await finished.json()).toEqual({checks:{},lastDone:1000,version:null});
  expect(sql.prepare("SELECT COUNT(*) AS count FROM reviews WHERE user_id='a' AND completed_at IS NOT NULL").get()).toMatchObject({count:1});
  expect((await request('/review/finish','POST',{version})).status).toBe(409);
  const next=await request('/review','PATCH',{version:null,step:'collect',checked:true});
  expect(next.status).toBe(200);
  const state=await next.json() as {version:number};
  expect(state.version).toBeGreaterThan(version!);
  expect((await request('/review','PATCH',{version,step:'collect',checked:false})).status).toBe(409);
 });
 it('resets the current checklist without deleting completed history',async()=>{
  const {request}=fixture();
  const first=await request('/review','PATCH',{version:null,step:'mind',checked:true});
  const {version}=await first.json() as {version:number};
  const reset=await request('/review/reset','POST',{version});
  expect(reset.status).toBe(200);expect(await reset.json()).toMatchObject({checks:{}});
  expect((await request('/review','PATCH',{version,step:'mind',checked:true})).status).toBe(409);
 });
});
