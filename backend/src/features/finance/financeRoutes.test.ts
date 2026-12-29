import {describe,it,expect} from 'vitest';
import {fixture,b} from '../../test/fixture';
const entry={id:'entry',kind:'expense',day:'2026-01-11',time:null,timezone:'Europe/Moscow',amountMinor:12345,accountId:'card',categoryId:'food',title:'Synthetic expense',notes:'',source:'manual',deleted:false};
const actions=[{kind:'account',data:{id:'card',name:'Synthetic card',kind:'card',openingMinor:null,openingDay:'2026-01-01'}},{kind:'category',data:{id:'food',name:'Synthetic food',direction:'expense'}},{kind:'entry',data:entry}];
describe('isolated finance ledger',()=>{
 it('isolates owners, atomically writes, rejects stale revision and replays keys',async()=>{
  const {request,generation,sql}=fixture();
  const change={generation,revision:0,key:crypto.randomUUID(),actions};
  expect((await request('/finance/ledger','GET',undefined,null)).status).toBe(401);
  expect((await request('/finance/change','POST',change)).status).toBe(200);
  expect(await (await request('/finance/change','POST',change)).json()).toMatchObject({replayed:true});
  expect((await request('/finance/change','POST',{...change,key:crypto.randomUUID()})).status).toBe(409);
  expect(await (await request('/finance/ledger','GET',undefined,b)).json()).toMatchObject({ledger:{entries:[]}});
  expect(await (await request('/finance/stats','POST',{period:'month',anchor:'2026-01-11'})).json()).toMatchObject({income:0,expense:12345,net:-12345,balances:[{balanceMinor:null}]});
  expect(sql.prepare('SELECT count(*) AS n FROM finance_entries').get()).toMatchObject({n:0});
 });
 it('requires separate challenge, clears trash and receipts, rejects replay and old generation',async()=>{
  const {request,generation,fs}=fixture();
  expect((await request('/finance/change','POST',{generation,revision:0,key:crypto.randomUUID(),actions})).status).toBe(200);
  expect((await request('/finance/change','POST',{generation,revision:1,key:crypto.randomUUID(),actions:[{kind:'trash',id:'entry'}]})).status).toBe(200);
  const prepared=await request('/finance/purge','POST',{phase:'prepare'});expect(prepared.status).toBe(202);
  const {operation,token}=await prepared.json() as {operation:string;token:string};
  expect((await request('/finance/purge','POST',{phase:'confirm',operation,token},b)).status).toBe(409);
  expect((await request('/finance/purge','POST',{phase:'confirm',operation,token:crypto.randomUUID()})).status).toBe(409);
  expect((await request('/finance/purge','POST',{phase:'confirm',operation,token})).status).toBe(200);
  expect((await request('/finance/ledger')).status).toBe(409);
  expect((await request('/finance/purge','POST',{phase:'confirm',operation,token})).status).toBe(409);
  expect(JSON.parse((fs.prepare("SELECT payload FROM finance_state WHERE user_id='a'").get() as {payload:string}).payload)).toEqual({accounts:[],categories:[],entries:[],obligations:[],estimates:[],defaultAccountId:null,receipts:{}});
  expect((await request('/finance/purge','POST',{phase:'startNew',operation})).status).toBe(200);
  expect((await request('/finance/change','POST',{generation,revision:0,key:crypto.randomUUID(),actions})).status).toBe(409);
 });
});
import {convertLegacy} from './legacyMigration';
import {stats,minimum} from '../../../../shared/finance/model';
it('converts live and trash without inventing account balances or time',()=>{
 const legacy={id:'legacy-a',direction:'income' as const,date:'2026-01-11',amount_minor:321,category:'Synthetic',title:'Synthetic',notes:'',created_at:1,updated_at:2,deleted_at:null};
 const l=convertLegacy([legacy,{...legacy,id:'legacy-b',deleted_at:3}]);
 expect(l.entries.map(e=>[e.id,e.deleted,e.time,e.legacyDeletedAt])).toEqual([['legacy-a',false,null,null],['legacy-b',true,null,3]]);
 expect(stats(l,'month','2026-01-11')).toMatchObject({income:321,balances:[{balanceMinor:null}]});
 expect(minimum(l,'2026-01-11')).toMatchObject({required:null,shortfall:null});
});
