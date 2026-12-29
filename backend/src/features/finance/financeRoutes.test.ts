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
  const trash={generation,revision:1,key:crypto.randomUUID(),actions:[{kind:'trash',id:'entry'}]};
  const preview=await request('/finance/change','POST',trash);expect(preview.status).toBe(202);const {confirmationToken}=await preview.json() as {confirmationToken:string};
  expect((await request('/finance/change','POST',{...trash,confirmationToken})).status).toBe(200);
  const prepared=await request('/finance/purge','POST',{phase:'prepare'});expect(prepared.status).toBe(202);
  const {operation,token}=await prepared.json() as {operation:string;token:string};
  expect((await request('/finance/purge','POST',{phase:'confirm',operation,token},b)).status).toBe(409);
  expect((await request('/finance/purge','POST',{phase:'confirm',operation,token:crypto.randomUUID()})).status).toBe(409);
  expect((await request('/finance/purge','POST',{phase:'confirm',operation,token})).status).toBe(200);
  expect((await request('/finance/ledger')).status).toBe(409);
  expect((await request('/finance/purge','POST',{phase:'confirm',operation,token})).status).toBe(409);
  expect(fs.prepare("SELECT count(*) AS n FROM finance_items WHERE user_id='a'").get()).toMatchObject({n:0});
  expect(fs.prepare("SELECT count(*) AS n FROM finance_confirmations WHERE user_id='a'").get()).toMatchObject({n:0});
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
import {cutoverFinance} from './legacyMigration';
import {snapshot,commit,erase} from './ledgerStore';
import {applyMutation} from './ledgerPlan';
it('cutover freezes legacy, preserves live/trash, retries without changing data',async()=>{
 const {sql,fs,db,financeDb}=fixture();
 sql.exec("INSERT INTO users VALUES ('c','UTC',1,1)");
 const put=sql.prepare('INSERT INTO finance_entries(user_id,id,date,direction,amount_minor,category,title,notes,created_at,updated_at,deleted_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)');
 put.run('c','legacy-a','2026-01-11','income',321,'Synthetic','Title','notes',1,2,null);
 put.run('c','legacy-b','2026-01-11','expense',50,'Synthetic','Title2','notes2',1,3,4);
 // Simulate process failure after fence but before copy.
 sql.prepare("INSERT INTO finance_control(user_id,generation,status) VALUES ('c',?,'migrating')").run(crypto.randomUUID());
 expect(()=>put.run('c','late','2026-01-11','income',1,'x','y','',1,2,null)).toThrow();
 expect(()=>sql.exec("UPDATE finance_entries SET title='late' WHERE user_id='c'")).toThrow();
 expect(await cutoverFinance(db,financeDb,'c',()=>1000)).toEqual({status:'active',replayed:false});
 const first=await snapshot(financeDb,'c');expect(first?.l.entries.map(e=>[e.id,e.deleted,e.notes,e.legacyDeletedAt])).toEqual([['legacy-a',false,'notes',null],['legacy-b',true,'notes2',4]]);
 expect(await cutoverFinance(db,financeDb,'c',()=>1000)).toEqual({status:'active',replayed:true});
 expect(fs.prepare("SELECT count(*) AS n FROM finance_items WHERE user_id='c'").get()).toMatchObject({n:6});
 expect(sql.prepare("SELECT count(*) AS n FROM finance_entries WHERE user_id='c'").get()).toMatchObject({n:0});
});
it('fences a delayed writer and resumes purge/startNew across an interruption',async()=>{
 const {request,generation,sql,fs,financeDb}=fixture();
 await request('/finance/change','POST',{generation,revision:0,key:crypto.randomUUID(),actions});
 const old=await snapshot(financeDb,'a');const op=crypto.randomUUID();
 sql.prepare("UPDATE finance_control SET status='purging',operation_id=?,admission=2 WHERE user_id='a'").run(op);
 expect((await request('/finance/ledger')).status).toBe(409);
 expect(await erase(financeDb,'a',generation,op,2)).toBe(true);
 const delayed=applyMutation(old!.l,{generation,revision:1,key:crypto.randomUUID(),actions:[{kind:'entry',data:{...entry,amountMinor:99}}] as never,allowPossibleDuplicate:false});
 expect(await commit(financeDb,'a',old!.s,1,old!.l,delayed,crypto.randomUUID(),'digest')).toBe(false);
 expect((await request('/finance/purge','POST',{phase:'retry',operation:op})).status).toBe(200);
 const next=crypto.randomUUID();
 sql.prepare("UPDATE finance_control SET status='starting',next_generation=? WHERE user_id='a'").run(next);
 fs.prepare("UPDATE finance_state SET generation=?,revision=0,purge_operation=NULL WHERE user_id='a'").run(next);
 expect((await request('/finance/purge','POST',{phase:'startNew',operation:op})).status).toBe(200);
 expect(await (await request('/finance/ledger')).json()).toMatchObject({generation:next,ledger:{entries:[]}});
});
it('stable pagination, duplicate override confirmation and revoked session',async()=>{
 const {request,generation,sql}=fixture();
 await request('/finance/change','POST',{generation,revision:0,key:crypto.randomUUID(),actions});
 const first=await (await request('/finance/read','POST',{limit:1})).json() as {nextCursor:string;revision:number};
 expect(first.nextCursor).toBe('accounts:card');
 const second=await request('/finance/read','POST',{limit:1,after:first.nextCursor,generation,revision:first.revision});expect(second.status).toBe(200);
 const dupe={generation,revision:1,key:crypto.randomUUID(),actions:[{kind:'entry',data:{...entry,id:'dupe'}}]};
 expect(await (await request('/finance/change','POST',dupe)).json()).toMatchObject({error:'possible_duplicate'});
 const prep=await request('/finance/change','POST',{...dupe,allowPossibleDuplicate:true});expect(prep.status).toBe(202);
 const {confirmationToken}=await prep.json() as {confirmationToken:string};
 expect((await request('/finance/change','POST',{...dupe,allowPossibleDuplicate:true,confirmationToken})).status).toBe(200);
 expect((await request('/finance/read','POST',{limit:1,after:first.nextCursor,generation,revision:first.revision})).status).toBe(409);
 sql.prepare("UPDATE web_sessions SET revoked_at=1000 WHERE user_id='a'").run();
 expect((await request('/finance/ledger')).status).toBe(401);
});
it('financial scenarios: transfer, refund, correction, recurring dates, unknown minimum and payment linkage',()=>{
 const l=convertLegacy([]);
 l.accounts=[{id:'a',name:'Card',kind:'card',openingMinor:100000,openingDay:'2026-01-01'},{id:'b',name:'Cash',kind:'cash',openingMinor:0,openingDay:'2026-01-01'}];
 l.categories=[{id:'food',name:'Food',direction:'expense'},{id:'work',name:'Work',direction:'income'}];
 l.obligations=[{id:'rent',name:'Rent',amountMinor:1000000,nextDay:'2026-01-31',endDay:null,interval:'month',mandatory:true,active:true}];
 l.estimates=[{id:'estimate',name:'Other',month:'2026-01',amountMinor:500000}];
 const base={...entry,kind:'expense' as const,accountId:'a',amountMinor:100000,day:'2026-01-11',source:'manual' as const};
 l.entries=[{...base,kind:'expense'},{...base,id:'refund',kind:'refund',amountMinor:30000,relatedId:'entry'},{...base,id:'transfer',kind:'transfer',amountMinor:10000,toAccountId:'b',commissionMinor:100,commissionCategoryId:'food'},{...base,id:'correction',kind:'correction',amountMinor:-1000},{...base,id:'income',kind:'income',amountMinor:800000,categoryId:'work',pupil:'Synthetic'}];
 expect(stats(l,'month','2026-01-11')).toMatchObject({income:800000,expense:70100,net:729900,balances:[{balanceMinor:818900},{balanceMinor:10000}]});
 expect(minimum(l,'2026-01-11')).toMatchObject({required:1500000,received:800000,shortfall:700000});
 l.estimates.push({id:'unknown',name:'Unknown',month:'2026-01',amountMinor:null});
 expect(minimum(l,'2026-01-11')).toMatchObject({required:null,shortfall:null,unknownCount:1});
});
it('stores and pages beyond the previous aggregate ceiling',async()=>{
 const {request,generation,fs}=fixture();
 await request('/finance/change','POST',{generation,revision:0,key:crypto.randomUUID(),actions});
 const insert=fs.prepare("INSERT INTO finance_items(user_id,kind,id,payload) VALUES ('a','entries',?,?)");
 for(let i=0;i<170;i++){const id='large-'+String(i).padStart(3,'0');insert.run(id,JSON.stringify({...entry,id,title:id,notes:'x'.repeat(10000)}));}
 expect((fs.prepare("SELECT sum(length(payload)) AS n FROM finance_items WHERE user_id='a'").get() as {n:number}).n).toBeGreaterThan(1500000);
 let count=0,after:string|undefined;
 do{const res=await request('/finance/read','POST',{limit:50,...(after?{after,generation,revision:1}:{})});expect(res.status).toBe(200);const p=await res.json() as {ledger:{entries:unknown[]};nextCursor:string|null};count+=p.ledger.entries.length;after=p.nextCursor??undefined;}while(after);
 expect(count).toBe(171);
 expect((await request('/finance/change','POST',{generation,revision:1,key:crypto.randomUUID(),actions:[{kind:'entry',data:{...entry,id:'new',title:'new'}}]})).status).toBe(200);
});
