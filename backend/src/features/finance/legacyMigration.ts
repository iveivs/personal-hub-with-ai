import {emptyLedger,type Ledger} from '../../../../shared/finance/model';
import {ledgerSchema} from './ledgerSchema';
export type LegacyFinanceRow={id:string;date:string;direction:'income'|'expense';amount_minor:number;category:string;title:string;notes:string;created_at:number;updated_at:number;deleted_at:number|null};
/** Pure conversion only; operator cutover must separately verify source and target before deleting shared rows. */
export function convertLegacy(rows:LegacyFinanceRow[]):Ledger{
 const l=emptyLedger();
 if(!rows.length)return l;
 l.accounts.push({id:'legacy-unallocated',name:'Исторические операции — счёт неизвестен',kind:'other',openingDay:rows.map(r=>r.date).sort()[0],openingMinor:null});
 const categories=new Map<string,string>();
 for(const r of rows){
  const key=r.direction+'\u0000'+r.category.trim().normalize('NFC').toLowerCase();
  let categoryId=categories.get(key);
  if(!categoryId){categoryId=crypto.randomUUID();categories.set(key,categoryId);l.categories.push({id:categoryId,name:r.category.trim(),direction:r.direction});}
  l.entries.push({id:r.id,kind:r.direction,day:r.date,time:null,timezone:'Europe/Moscow',amountMinor:r.amount_minor,accountId:'legacy-unallocated',categoryId,title:r.title,notes:r.notes,source:'legacy',deleted:r.deleted_at!==null,legacyCreatedAt:r.created_at,legacyUpdatedAt:r.updated_at,legacyDeletedAt:r.deleted_at});
 }
 if(new Set(l.entries.map(e=>e.id)).size!==rows.length)throw Error('duplicate_legacy_id');
 return ledgerSchema.parse(l);
}
