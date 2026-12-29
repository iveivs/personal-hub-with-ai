import type {Ledger,Entry} from '../../../../shared/finance/model';
import type {Mutation} from './ledgerSchema';
const upsert=<T extends {id:string}>(xs:T[],item:T)=>[...xs.filter(x=>x.id!==item.id),item];
const ensure=(value:unknown):void=>{if(!value)throw Error('invalid_reference');};
export function applyMutation(original:Ledger,change:Mutation):Ledger{
 const l=structuredClone(original);
 for(const a of change.actions){
  switch(a.kind){
   case 'account':l.accounts=upsert(l.accounts,a.data);break;
   case 'category':l.categories=upsert(l.categories,a.data);break;
   case 'obligation':l.obligations=upsert(l.obligations,a.data);break;
   case 'estimate':l.estimates=upsert(l.estimates,a.data);break;
   case 'defaultAccount':l.defaultAccountId=a.id;break;
   case 'entry':{
    ensure(!a.data.deleted);
    const old=l.entries.find(e=>e.id===a.data.id);ensure(!old?.deleted);
    const e=a.data;
    const duplicate=l.entries.find(x=>!x.deleted&&x.id!==e.id&&x.kind===e.kind&&x.accountId===e.accountId&&x.amountMinor===e.amountMinor&&x.day===e.day&&x.title.toLowerCase()===e.title.toLowerCase()&&(!x.time||!e.time||x.time===e.time));
    if(duplicate&&!change.allowPossibleDuplicate)throw Error('possible_duplicate');
    l.entries=upsert(l.entries,e);break;
   }
   case 'trash':case 'restore':{const e=l.entries.find(x=>x.id===a.id);ensure(e&&e.deleted===(a.kind==='restore'));if(e)l.entries=upsert(l.entries,{...e,deleted:a.kind==='trash'});break;}
   case 'removeAccount':l.accounts=l.accounts.filter(x=>x.id!==a.id);break;
   case 'removeCategory':l.categories=l.categories.filter(x=>x.id!==a.id);break;
   case 'removeEstimate':l.estimates=l.estimates.filter(x=>x.id!==a.id);break;
  }
 }
 ensure(!l.defaultAccountId||l.accounts.some(a=>a.id===l.defaultAccountId));
 for(const estimate of l.estimates)ensure(!estimate.obligationId||l.obligations.some(o=>o.id===estimate.obligationId));
 const refunds=new Map<string,number>(),payments=new Set<string>();
 for(const e of l.entries){
  ensure(l.accounts.some(a=>a.id===e.accountId));
  ensure(e.kind==='correction'?e.amountMinor!==0:e.amountMinor>0);
  if(e.kind==='income'||e.kind==='expense')ensure(l.categories.some(c=>c.id===e.categoryId&&c.direction===e.kind));
  if(e.kind==='transfer'){
   ensure(e.toAccountId!==e.accountId&&l.accounts.some(a=>a.id===e.toAccountId));
   ensure(!e.commissionMinor||l.categories.some(c=>c.id===e.commissionCategoryId&&c.direction==='expense'));
  }else ensure(!e.toAccountId&&!e.commissionMinor&&!e.commissionCategoryId);
  if(e.kind==='refund'){
   const original=l.entries.find(x=>x.id===e.relatedId);
   ensure(original&&(original.kind==='income'||original.kind==='expense')&&original.accountId===e.accountId&&original.day<=e.day);
   if(!e.deleted&&original){ensure(!original.deleted);refunds.set(original.id,(refunds.get(original.id)??0)+e.amountMinor);ensure(refunds.get(original.id)!<=original.amountMinor);}
  }else ensure(!e.relatedId);
  if(e.obligationId){
   ensure(e.kind==='expense'&&l.obligations.some(o=>o.id===e.obligationId));
   if(!e.deleted){const key=e.obligationId+':'+e.day.slice(0,7);ensure(!payments.has(key));payments.add(key);}
  }
 }
 return l;
}
