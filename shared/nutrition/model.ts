import {periodRange,type SleepRange} from '../sleep/model';
export {periodRange};
export type Range=SleepRange;
export const keys=['kcal','protein','fat','carbs'] as const;
export type Nutrient=typeof keys[number];
export type Nutrients=Record<Nutrient,number|null>;
export const emptyNutrients=():Nutrients=>({kcal:null,protein:null,fat:null,carbs:null});
export type Basis=Nutrients&{name:string;brand:string;characteristics:string;unit:string;measure:number};
export type Product=Basis&{id:string;version:number;deletedAt:number|null};
export type Details={quantity:number|null;unit:string|null;basis:Basis|null;productId:string|null;factor:number|null;approximate:boolean|null;reason:string};
export type Goal=Nutrients&{mode:'maintain'|'gain'|'reduce';version:number|null};
export type DayStatus={day:string;complete:boolean;version:number|null};
export type Position=Nutrients&{id:string;date:string;mealNo:number|null;timezone:string|null;details:Details|null;time:string|null;title:string};
export const defaultGoal=():Goal=>({...emptyNutrients(),mode:'maintain',version:null});
export const cleanDetails=():Details=>({quantity:null,unit:null,basis:null,productId:null,factor:null,approximate:null,reason:''});
export const norm=(s:string)=>s.normalize('NFC').trim().replace(/\s+/gu,' ').toLocaleLowerCase('ru-RU');
export const identity=(b:Basis)=>JSON.stringify([norm(b.name),norm(b.brand),norm(b.characteristics),norm(b.unit),b.measure]);
export function calculate(d:Details):Nutrients{
 if(!d.basis||d.quantity===null||d.unit===null)return emptyNutrients();
 const factor=norm(d.unit)===norm(d.basis.unit)?1:d.factor;
 if(factor===null)return emptyNutrients();
 return Object.fromEntries(keys.map(k=>[k,d.basis![k]===null?null:Math.round(d.basis![k]!*d.quantity!*factor/d.basis!.measure*1e6)/1e6])) as Nutrients;
}
export function totals(rows:readonly Nutrients[]){
 return Object.fromEntries(keys.map(k=>{const values=rows.map(r=>r[k]).filter((v):v is number=>v!==null);return [k,{value:values.length?values.reduce((s,n)=>s+n,0):null,known:values.length,total:rows.length}]})) as Record<Nutrient,{value:number|null;known:number;total:number}>;
}
export function groups<T extends {id:string;mealNo?:number|null;date:string;time:string|null}>(items:readonly T[]){
 const by=new Map<string,T[]>();for(const item of items){const k=item.mealNo==null?'legacy:'+item.id:String(item.mealNo);by.set(k,[...(by.get(k)??[]),item]);}
 return [...by.values()].sort((a,b)=>(a[0].mealNo??Infinity)-(b[0].mealNo??Infinity)||(a[0].time??'99:99').localeCompare(b[0].time??'99:99')||a[0].id.localeCompare(b[0].id));
}
export function summarize<T extends Nutrients&{date:string;details?:Details|null}>(rows:readonly T[],statuses:readonly DayStatus[],goal:Goal,range:{from:string|null;to:string|null}){
 const map=new Map<string,T[]>(),complete=new Map(statuses.map(s=>[s.day,s.complete]));
 for(const r of rows){if(range.from&&r.date<range.from||range.to&&r.date>range.to)continue;const list=map.get(r.date)??[];list.push(r);map.set(r.date,list);}
 const days=[...map].sort(([a],[b])=>a.localeCompare(b)).map(([day,items])=>{const sums=totals(items),isComplete=complete.get(day)===true;return {day,complete:isComplete,positions:items.length,approximate:items.some(i=>i.details?.approximate===true),totals:sums,deviation:Object.fromEntries(keys.map(k=>[k,isComplete&&sums[k].known===sums[k].total&&sums[k].value!==null&&goal[k]!==null?sums[k].value!-goal[k]!:null])) as Nutrients};});
 const nutrients=Object.fromEntries(keys.map(k=>{const known=days.filter(d=>d.totals[k].value!==null),full=known.filter(d=>d.complete&&d.totals[k].known===d.totals[k].total),dev=full.filter(d=>d.deviation[k]!==null);return [k,{knownDays:known.length,completeDays:full.length,averageKnown:known.length?known.reduce((s,d)=>s+d.totals[k].value!,0)/known.length:null,averageComplete:full.length?full.reduce((s,d)=>s+d.totals[k].value!,0)/full.length:null,averageDeviation:dev.length?dev.reduce((s,d)=>s+d.deviation[k]!,0)/dev.length:null,knownPositions:known.reduce((s,d)=>s+d.totals[k].known,0)}]}));
 return {summary:{...range,days:days.length,completeDays:days.filter(d=>d.complete).length,positions:days.reduce((s,d)=>s+d.positions,0),approximateDays:days.filter(d=>d.approximate).length,nutrients,goal},days};
}
