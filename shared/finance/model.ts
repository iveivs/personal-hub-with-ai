import {periodRange,type SleepRange} from '../sleep/model';
export type FinancePeriod=SleepRange;
export type Direction='income'|'expense';
export type Account={id:string;name:string;kind:'card'|'cash'|'other';openingMinor:number|null;openingDay:string};
export type Category={id:string;name:string;direction:Direction};
export type Entry={id:string;kind:Direction|'transfer'|'refund'|'correction';day:string;time:string|null;timezone:string;amountMinor:number;accountId:string;toAccountId?:string;categoryId?:string;relatedId?:string;obligationId?:string;pupil?:string;title:string;notes:string;source:'manual'|'chat'|'import'|'legacy';deleted:boolean;commissionMinor?:number;commissionCategoryId?:string;legacyCreatedAt?:number;legacyUpdatedAt?:number;legacyDeletedAt?:number|null};
export type Obligation={id:string;name:string;amountMinor:number;nextDay:string;endDay:string|null;interval:'month'|'year'|'once';mandatory:boolean;active:boolean};
export type Estimate={id:string;name:string;month:string;amountMinor:number;obligationId?:string};
export type Ledger={accounts:Account[];categories:Category[];entries:Entry[];obligations:Obligation[];estimates:Estimate[];defaultAccountId:string|null;receipts:Record<string,string>};
export const emptyLedger=():Ledger=>({accounts:[],categories:[],entries:[],obligations:[],estimates:[],defaultAccountId:null,receipts:{}});
export function cashflow(e:Entry,entries:Entry[],account?:string){
 if(e.deleted)return {income:0,expense:0};
 if(e.kind==='transfer')return {income:0,expense:!account||account===e.accountId?e.commissionMinor??0:0};
 if(account&&account!==e.accountId)return {income:0,expense:0};
 const n=e.amountMinor;
 if(e.kind==='income')return {income:n,expense:0};
 if(e.kind==='expense')return {income:0,expense:n};
 if(e.kind==='refund'){
  const original=entries.find(x=>x.id===e.relatedId);
  return original?.kind==='income'?{income:-n,expense:0}:{income:0,expense:-n};
 }
 return {income:0,expense:0};
}
export function balance(l:Ledger,a:Account,day:string):number|null{
 if(a.openingMinor===null||day<a.openingDay)return null;
 let n=a.openingMinor;
 for(const e of l.entries.filter(e=>!e.deleted&&e.day>=a.openingDay&&e.day<=day)){
  if(e.kind==='transfer'){if(e.accountId===a.id)n-=e.amountMinor+(e.commissionMinor??0);if(e.toAccountId===a.id)n+=e.amountMinor;}
  else if(e.accountId===a.id){if(e.kind==='correction')n+=e.amountMinor;else {const f=cashflow(e,l.entries);n+=f.income-f.expense;}}
 }
 return n;
}
export function stats(l:Ledger,period:FinancePeriod,anchor:string,account?:string){
 const range=periodRange(period,anchor),rows=l.entries.filter(e=>!e.deleted&&(!range.from||e.day>=range.from)&&(!range.to||e.day<=range.to)&&(!account||e.accountId===account||e.toAccountId===account));
 const groups=new Map<string,{day:string;income:number;expense:number}>();
 let income=0,expense=0;
 for(const e of rows){const f=cashflow(e,l.entries,account);income+=f.income;expense+=f.expense;const g=groups.get(e.day)??{day:e.day,income:0,expense:0};g.income+=f.income;g.expense+=f.expense;groups.set(e.day,g);}
 return {range,income,expense,net:income-expense,trend:[...groups.values()].sort((a,b)=>a.day.localeCompare(b.day)),balances:l.accounts.filter(a=>!account||account===a.id).map(a=>({id:a.id,balanceMinor:balance(l,a,range.to??anchor)}))};
}
/** Current-month baseline: mandatory planned payments plus independent estimates. */
export function minimum(l:Ledger,anchor:string){
 const month=anchor.slice(0,7),range=periodRange('month',anchor);
 const due=l.obligations.filter(o=>o.active&&o.mandatory&&o.nextDay<=range.to!&&(!o.endDay||o.endDay>=range.from!)&&
  (o.interval==='month'||o.interval==='once'&&o.nextDay>=range.from!||o.interval==='year'&&o.nextDay.slice(5,7)===month.slice(5,7)));
 const estimates=l.estimates.filter(e=>e.month===month&&(!e.obligationId||!due.some(o=>o.id===e.obligationId)));
 const known=due.length+estimates.length>0;
 const required=known?due.reduce((sum,o)=>sum+o.amountMinor,0)+estimates.reduce((sum,e)=>sum+e.amountMinor,0):null;
 const received=stats(l,'month',anchor).income;
 const paid=due.map(o=>({id:o.id,planned:o.amountMinor,actual:l.entries.filter(e=>!e.deleted&&e.obligationId===o.id&&e.day.startsWith(month)).reduce((sum,e)=>sum+e.amountMinor,0)}));
 return {required,received,shortfall:required===null?null:Math.max(0,required-received),paid};
}
