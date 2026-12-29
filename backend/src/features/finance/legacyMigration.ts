import {emptyLedger,type Ledger} from '../../../../shared/finance/model';
import {financeState,flatten} from './ledgerStore';
import {ledgerSchema} from './ledgerSchema';
export type LegacyFinanceRow={id:string;date:string;direction:'income'|'expense';amount_minor:number;category:string;title:string;notes:string;created_at:number;updated_at:number;deleted_at:number|null};
/** Pure conversion only; operator cutover must separately verify source and target before deleting shared rows. */
export function convertLegacy(rows:LegacyFinanceRow[]):Ledger{
 const l=emptyLedger();
 if(!rows.length)return l;
 l.accounts.push({id:'legacy-unallocated',name:'Исторические операции — счёт неизвестен',kind:'other',openingDay:rows.map(r=>r.date).sort()[0],openingMinor:null});
 const categories=new Map<string,string>();
 for(const r of rows){
  const key=r.direction+'\u0000'+r.category;
  let categoryId=categories.get(key);
  if(!categoryId){categoryId='legacy-category-'+categories.size;categories.set(key,categoryId);l.categories.push({id:categoryId,name:r.category,direction:r.direction});}
  l.entries.push({id:r.id,kind:r.direction,day:r.date,time:null,timezone:'Europe/Moscow',amountMinor:r.amount_minor,accountId:'legacy-unallocated',categoryId,title:r.title,notes:r.notes,source:'legacy',deleted:r.deleted_at!==null,legacyCreatedAt:r.created_at,legacyUpdatedAt:r.updated_at,legacyDeletedAt:r.deleted_at});
 }
 if(new Set(l.entries.map(e=>e.id)).size!==rows.length)throw Error('duplicate_legacy_id');
 return ledgerSchema.parse(l);
}

/** Trusted maintenance only. Never exposed by application or PH26. Re-run
 * after any interruption; source is fenced, no external payload export. */
export async function cutoverFinance(db:D1Database,f:D1Database,u:string,clock=Date.now){
 // Fail closed on accidental aliasing of bindings.
 if(await f.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='finance_entries'").bind().first())throw Error('aliased_binding');
 await db.prepare("INSERT INTO finance_control(user_id,generation,status) VALUES (?,?,'migrating') ON CONFLICT(user_id) DO NOTHING").bind(u,crypto.randomUUID()).run();
 const gate=await db.prepare('SELECT generation,status FROM finance_control WHERE user_id=?').bind(u).first<{generation:string;status:string}>();
 if(!gate)throw Error('missing_gate');
 if(gate.status==='active'){
  const target=await financeState(f,u);
  if(target?.generation!==gate.generation||target.purge_operation!==null||await db.prepare('SELECT 1 FROM finance_entries WHERE user_id=? LIMIT 1').bind(u).first())throw Error('inconsistent_active');
  return {status:'active',replayed:true};
 }
 if(gate.status!=='migrating')throw Error('invalid_gate');
 const g=gate.generation;
 const rows=(await db.prepare('SELECT id,date,direction,amount_minor,category,title,notes,created_at,updated_at,deleted_at FROM finance_entries WHERE user_id=? ORDER BY id').bind(u).all<LegacyFinanceRow>()).results;
 const expected=flatten(convertLegacy(rows));
 await f.prepare('INSERT INTO finance_state(user_id,generation,revision) VALUES (?,?,0) ON CONFLICT(user_id) DO NOTHING').bind(u,g).run();
 const s=await financeState(f,u);if(s?.generation!==g||s.revision!==0||s.purge_operation!==null)throw Error('target_mismatch');
 // Deterministic id and payload, safe to retry each bounded chunk after failure.
 for(let i=0;i<expected.length;i+=20){
  const chunk=expected.slice(i,i+20);
  await f.prepare("INSERT INTO finance_items(user_id,kind,id,payload) SELECT ?,json_extract(value,'$.kind'),json_extract(value,'$.id'),json_extract(value,'$.payload') FROM json_each(?) WHERE EXISTS(SELECT 1 FROM finance_state WHERE user_id=? AND generation=? AND revision=0 AND purge_operation IS NULL) ON CONFLICT(user_id,kind,id) DO NOTHING").bind(u,JSON.stringify(chunk),u,g).run();
 }
 const actual=(await f.prepare('SELECT kind,id,payload FROM finance_items WHERE user_id=? ORDER BY kind,id').bind(u).all<{kind:string;id:string;payload:string}>()).results;
 const canonical=(a:typeof expected)=>JSON.stringify(a.map(v=>[v.kind,v.id,JSON.parse(v.payload)]).sort((a,b)=>String(a[0]).localeCompare(String(b[0]))||String(a[1]).localeCompare(String(b[1]))));
 if(canonical(actual)!==canonical(expected))throw Error('verification_failed');
 // Only this transaction removes the old live/trash rows and opens the gate.
 // A crash cannot leave an empty legacy source with an unverified target.
 const done=await db.batch([
  db.prepare("DELETE FROM finance_entries WHERE user_id=? AND EXISTS(SELECT 1 FROM finance_control WHERE user_id=? AND generation=? AND status='migrating')").bind(u,u,g),
  db.prepare("UPDATE finance_control SET status='active',retention_until=? WHERE user_id=? AND generation=? AND status='migrating' AND NOT EXISTS(SELECT 1 FROM finance_entries WHERE user_id=?)").bind(rows.length?clock()+7*86400000:null,u,g,u)
 ]);
 if(!done[1].meta.changes)throw Error('gate_not_active');
 return {status:'active',replayed:false};
}
