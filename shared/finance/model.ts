import {periodRange,type SleepRange} from '../sleep/model';
export type FinancePeriod=SleepRange;
export type Direction='income'|'expense';
export type Account={id:string;name:string;kind:'card'|'cash'|'other';openingMinor:number|null;openingDay:string};
export type Category={id:string;name:string;direction:Direction};
export type Entry={id:string;kind:Direction|'transfer'|'refund'|'correction';day:string;time:string|null;timezone:string;amountMinor:number;accountId:string;toAccountId?:string;categoryId?:string;relatedId?:string;obligationId?:string;obligationDay?:string;pupil?:string;title:string;notes:string;source:'manual'|'chat'|'import'|'legacy';deleted:boolean;commissionMinor?:number;commissionCategoryId?:string;legacyCreatedAt?:number;legacyUpdatedAt?:number;legacyDeletedAt?:number|null};
export type Obligation={id:string;name:string;amountMinor:number;nextDay:string;categoryId?:string;endDay:string|null;interval:'week'|'month'|'quarter'|'halfyear'|'year'|'once';subscription?:boolean;mandatory:boolean;active:boolean};
export type Estimate={id:string;name:string;month:string;amountMinor:number|null;obligationId?:string};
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
 const groups=new Map<string,{day:string;income:number;expense:number}>(),categories=new Map<string,{id:string;income:number;expense:number}>(),pupils=new Map<string,number>();
 let income=0,expense=0;
 for(const e of rows){const f=cashflow(e,l.entries,account);income+=f.income;expense+=f.expense;const g=groups.get(e.day)??{day:e.day,income:0,expense:0};g.income+=f.income;g.expense+=f.expense;groups.set(e.day,g);
 const source=e.kind==='refund'?l.entries.find(x=>x.id===e.relatedId):e;
 const id=e.kind==='transfer'?e.commissionCategoryId:source?.categoryId;
 if(id){const c=categories.get(id)??{id,income:0,expense:0};c.income+=f.income;c.expense+=f.expense;categories.set(id,c);}
 if(source?.pupil&&f.income)pupils.set(source.pupil,(pupils.get(source.pupil)??0)+f.income);
 }
 return {range,count:rows.length,income,expense,net:income-expense,categories:[...categories.values()],pupils:[...pupils].map(([name,income])=>({name,income})),trend:[...groups.values()].sort((a,b)=>a.day.localeCompare(b.day)),balances:l.accounts.filter(a=>!account||account===a.id).map(a=>({id:a.id,balanceMinor:balance(l,a,range.to??anchor)}))};
}

export function occurrenceDays(o:Obligation,from:string,to:string):string[]{
 if(!o.active||o.nextDay>to)return [];
 const result:string[]=[];const [y,m,d]=o.nextDay.split('-').map(Number);
 if(o.interval==='once')return o.nextDay>=from&&(!o.endDay||o.nextDay<=o.endDay)?[o.nextDay]:[];
 if(o.interval==='week'){let day=shift(o.nextDay,Math.max(0,Math.ceil((Date.parse(from)-Date.parse(o.nextDay))/604800000))*7);while(day<=to&&(!o.endDay||day<=o.endDay)){result.push(day);day=shift(day,7);}return result;}
 const [fy,fm]=from.split('-').map(Number),step=o.interval==='month'?1:o.interval==='quarter'?3:o.interval==='halfyear'?6:12;
 let i=Math.max(0,Math.floor(((fy-y)*12+fm-m)/step));
 for(;i<12000;i++){
  const month=m-1+i*step,year=y+Math.floor(month/12),mo=month%12+1;
  const max=new Date(Date.UTC(year,mo,0)).getUTCDate();
  const day=String(year).padStart(4,'0')+'-'+String(mo).padStart(2,'0')+'-'+String(Math.min(d,max)).padStart(2,'0');
  if(day>to||o.endDay&&day>o.endDay)break;
  if(day>=from)result.push(day);
 }
 return result;
}
const shift=(day:string,n:number)=>{const d=new Date(day+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10)};
export function upcoming(l:Ledger,anchor:string){
 const rows=l.obligations.flatMap(o=>occurrenceDays(o,anchor,shift(anchor,6)).filter(day=>!l.entries.some(e=>!e.deleted&&e.obligationId===o.id&&e.obligationDay===day)).map(day=>({id:o.id,name:o.name,day,amountMinor:o.amountMinor}))).sort((a,b)=>a.day.localeCompare(b.day));
 return {rows,total:rows.reduce((n,r)=>n+r.amountMinor,0)};
}
export function minimum(l:Ledger,anchor:string){
 const month=anchor.slice(0,7),range=periodRange('month',anchor);
 const due=l.obligations.filter(o=>o.mandatory).flatMap(o=>occurrenceDays(o,range.from!,range.to!).map(day=>({o,day})));
 const estimates=l.estimates.filter(e=>e.month===month&&(!e.obligationId||!due.some(({o})=>o.id===e.obligationId)));
 const known=due.length+estimates.length>0&&estimates.every(e=>e.amountMinor!==null);
 const subtotal=due.reduce((sum,{o})=>sum+o.amountMinor,0)+estimates.reduce((sum,e)=>sum+(e.amountMinor??0),0);
 const required=known?subtotal:null,received=stats(l,'month',anchor).income;
 const paid=due.map(({o,day})=>({id:o.id,day,planned:o.amountMinor,actual:l.entries.filter(e=>!e.deleted&&e.obligationId===o.id&&e.obligationDay===day).reduce((sum,e)=>sum+e.amountMinor,0)}));
 return {required,knownSubtotal:subtotal,unknownCount:estimates.filter(e=>e.amountMinor===null).length,received,shortfall:required===null?null:Math.max(0,required-received),daysLeft:Math.max(0,Math.round((Date.parse(range.to!)-Date.parse(anchor))/86400000)),paid};
}
export type TrendGroup={from:string;to:string;income:number;expense:number;count:number};
export function trendGroups(s:ReturnType<typeof stats>,period:FinancePeriod,cutoff:string):TrendGroup[]{
 const first=s.range.from??s.trend[0]?.day,last=[s.range.to??cutoff,cutoff].sort()[0];
 if(!first||first>last)return [];
 const days=Math.round((Date.parse(last)-Date.parse(first))/86400000)+1;
 const step=days<=7?1:days<=31?5:days<=100?7:0;
 const groups:TrendGroup[]=[];
 for(let from=first;from<=last;){
  let to=step?shift(from,step-1):from.slice(0,7)+'-01';
  if(!step){
   const d=new Date(to+'T00:00:00Z');if(days>730){d.setUTCMonth(11,31);}else d.setUTCMonth(d.getUTCMonth()+1,0);to=d.toISOString().slice(0,10);
  }
  if(to>last)to=last;
  const rows=s.trend.filter(r=>r.day>=from&&r.day<=to);
  groups.push({from,to,income:rows.reduce((n,r)=>n+r.income,0),expense:rows.reduce((n,r)=>n+r.expense,0),count:rows.length});
  from=shift(to,1);
 }
 return groups;
}
export function shiftPeriod(period:FinancePeriod,anchor:string,direction:number){
 if(period==='all')return anchor;
 if(period==='day')return shift(anchor,direction);
 if(period==='week')return shift(anchor,7*direction);
 if(period.startsWith('rolling'))return shift(anchor,Number(period.slice(7))*direction);
 const months=period==='month'?1:period==='quarter'?3:period==='halfyear'?6:12;
 const d=new Date(anchor+'T00:00:00Z');d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()+months*direction);return d.toISOString().slice(0,10);
}

export function planned(l:Ledger,period:FinancePeriod,anchor:string){
 const r=periodRange(period,anchor),from=r.from??l.obligations.map(o=>o.nextDay).sort()[0]??anchor,to=r.to??anchor;
 const rows=l.obligations.flatMap(o=>occurrenceDays(o,from,to).map(day=>({id:o.id,name:o.name,day,categoryId:o.categoryId??null,subscription:o.subscription??false,planned:o.amountMinor,actual:l.entries.filter(e=>!e.deleted&&e.obligationId===o.id&&e.obligationDay===day).reduce((sum,e)=>sum+e.amountMinor,0)}))).sort((a,b)=>a.day.localeCompare(b.day));
 return {rows,total:rows.reduce((n,r)=>n+r.planned,0),subscriptions:rows.filter(r=>r.subscription).reduce((n,r)=>n+r.planned,0),paid:rows.reduce((n,r)=>n+r.actual,0),unconfirmed:rows.filter(r=>r.actual===0).reduce((n,r)=>n+r.planned,0)};
}
