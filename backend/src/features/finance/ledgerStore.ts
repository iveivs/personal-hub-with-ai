import {emptyLedger,type Ledger} from '../../../../shared/finance/model';
import {ledgerSchema} from './ledgerSchema';
export type State={generation:string;revision:number;purge_operation:string|null;fence:number;write_marker:string|null};
export type Item={kind:string;id:string;payload:string};
const collections=['accounts','categories','entries','obligations','estimates'] as const;
export async function financeState(db:D1Database,u:string){return db.prepare('SELECT * FROM finance_state WHERE user_id=?').bind(u).first<State>();}
export function flatten(l:Ledger):Item[]{
 return [...collections.flatMap(kind=>l[kind].map(v=>({kind,id:v.id,payload:JSON.stringify(v)}))),{kind:'settings',id:'default',payload:JSON.stringify(l.defaultAccountId)},...Object.entries(l.receipts).map(([id,v])=>({kind:'receipts',id,payload:JSON.stringify(v)}))];
}
export function inflate(rows:Item[]):Ledger{
 const l=emptyLedger();
 for(const r of rows){
  const value=JSON.parse(r.payload);
  if(r.kind==='settings')l.defaultAccountId=value;
  else if(r.kind==='receipts')l.receipts[r.id]=value;
  else if(collections.includes(r.kind as typeof collections[number]))(l[r.kind as typeof collections[number]] as unknown[]).push(value);
  else throw Error('unknown_finance_kind');
 }
 return ledgerSchema.parse(l);
}
/** One statement snapshot, with no notes/receipts on the shared database. */
export async function snapshot(db:D1Database,u:string){
 const [head,rows]=await db.batch([db.prepare('SELECT * FROM finance_state WHERE user_id=?').bind(u),db.prepare("SELECT kind,id,payload FROM finance_items WHERE user_id=? AND kind<>'receipts' ORDER BY kind,id").bind(u)]);
 const s=head.results[0] as unknown as State|undefined;
 return s?{s,l:inflate(rows.results as unknown as Item[])}:null;
}
export async function receipt(db:D1Database,u:string,key:string){
 const r=await db.prepare("SELECT payload FROM finance_items WHERE user_id=? AND kind='receipts' AND id=?").bind(u,key).first<{payload:string}>();
 return r?JSON.parse(r.payload) as string:null;
}
export async function commit(db:D1Database,u:string,s:State,fence:number,old:Ledger,next:Ledger,key:string,digest:string,confirmation?:{subject:string;hash:string;at:number}){
 const marker=crypto.randomUUID(),prev=new Map(flatten(old).map(v=>[v.kind+':'+v.id,v])),after=flatten(next);
 const up:Item[]=[];for(const v of after){const k=v.kind+':'+v.id;if(prev.get(k)?.payload!==v.payload)up.push(v);prev.delete(k);}
 up.push({kind:'receipts',id:key,payload:JSON.stringify(digest)});
 const guard='EXISTS(SELECT 1 FROM finance_state WHERE user_id=? AND generation=? AND write_marker=? AND purge_operation IS NULL)';
 const result=await db.batch([
  db.prepare('UPDATE finance_state SET revision=revision+1,fence=?,write_marker=? WHERE user_id=? AND generation=? AND revision=? AND purge_operation IS NULL AND fence<?'+(confirmation?' AND EXISTS(SELECT 1 FROM finance_confirmations WHERE user_id=? AND operation_key=? AND generation=? AND revision=? AND subject=? AND digest=? AND token_hash=? AND expires>?)':'')).bind(fence,marker,u,s.generation,s.revision,fence,...(confirmation?[u,key,s.generation,s.revision,confirmation.subject,digest,confirmation.hash,confirmation.at]:[])),
  db.prepare("DELETE FROM finance_items WHERE user_id=? AND (kind,id) IN (SELECT json_extract(value,'$.kind'),json_extract(value,'$.id') FROM json_each(?)) AND "+guard).bind(u,JSON.stringify([...prev.values()].map(({kind,id})=>({kind,id}))),u,s.generation,marker),
  db.prepare("INSERT INTO finance_items(user_id,kind,id,payload) SELECT ?,json_extract(value,'$.kind'),json_extract(value,'$.id'),json_extract(value,'$.payload') FROM json_each(?) WHERE "+guard+" ON CONFLICT(user_id,kind,id) DO UPDATE SET payload=excluded.payload").bind(u,JSON.stringify(up),u,s.generation,marker),
  db.prepare('DELETE FROM finance_confirmations WHERE user_id=? AND operation_key=? AND '+guard).bind(u,key,u,s.generation,marker)
 ]);
 return result[0].meta.changes===1;
}
export async function erase(db:D1Database,u:string,g:string,op:string,fence:number){
 await db.batch([
  db.prepare('UPDATE finance_state SET revision=revision+1,purge_operation=?,fence=?,write_marker=NULL WHERE user_id=? AND generation=? AND purge_operation IS NULL').bind(op,fence,u,g),
  db.prepare('DELETE FROM finance_confirmations WHERE user_id=? AND EXISTS(SELECT 1 FROM finance_state WHERE user_id=? AND generation=? AND purge_operation=?)').bind(u,u,g,op),
  db.prepare('DELETE FROM finance_items WHERE user_id=? AND EXISTS(SELECT 1 FROM finance_state WHERE user_id=? AND generation=? AND purge_operation=?)').bind(u,u,g,op)
 ]);
 const s=await financeState(db,u),r=await db.prepare('SELECT (SELECT COUNT(*) FROM finance_items WHERE user_id=?)+(SELECT COUNT(*) FROM finance_confirmations WHERE user_id=?) AS n').bind(u,u).first<{n:number}>();
 return s?.generation===g&&s.purge_operation===op&&r?.n===0;
}
