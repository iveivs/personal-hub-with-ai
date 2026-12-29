import {isDate} from '../../../shared/lib/dates';
export const financeMoscowDay=(now:Date=new Date())=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Moscow',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
export type Direction='income'|'expense';
export interface FinanceDraft{date:string;direction:Direction;amountMinor:number;category:string;title:string;notes:string;accountId?:string;time?:string|null;timezone?:string;pupil?:string;obligationId?:string;obligationDay?:string}
export interface FinanceEntry extends FinanceDraft{id:string}
export interface FinanceData{entries:FinanceEntry[];trash:FinanceEntry[]}
export const emptyFinance=():FinanceData=>({entries:[],trash:[]});
export const MAX_AMOUNT_MINOR=10000000000;
export const cleanCategory=(s:string)=>s.trim().replace(/\s+/gu,' ').normalize('NFC');
export const categoryKey=(s:string)=>cleanCategory(s).toLocaleLowerCase('ru-RU');
const bounded=(value:unknown,max:number):value is string=>typeof value==='string'&&value.trim().length>0&&value.trim().length<=max;
export function isEntry(value:unknown):value is FinanceEntry{
 if(!value||typeof value!=='object')return false;
 const e=value as Record<string,unknown>;
 return bounded(e.id,100)&&typeof e.date==='string'&&isDate(e.date)&&(e.direction==='income'||e.direction==='expense')&&typeof e.amountMinor==='number'&&Number.isSafeInteger(e.amountMinor)&&e.amountMinor>0&&e.amountMinor<=MAX_AMOUNT_MINOR&&bounded(e.category,80)&&bounded(e.title,250)&&typeof e.notes==='string'&&e.notes.length<=10000;
}
export function isFinanceData(value:unknown):value is FinanceData{
 if(!value||typeof value!=='object'||!('entries' in value)||!('trash' in value)||!Array.isArray(value.entries)||!Array.isArray(value.trash))return false;
 const all:unknown[]=[...value.entries,...value.trash];
 return all.every(isEntry)&&new Set(all.map(e=>e.id)).size===all.length;
}
export function parseMoney(value:string):number{
 const s=value.trim().replace(',','.');
 if(!/^\d{1,9}(?:\.\d{1,2})?$/.test(s))throw new Error('Введи сумму в рублях, не более двух знаков после запятой.');
 const [rubles,kopecks='']=s.split('.');
 const minor=Number(rubles)*100+Number(kopecks.padEnd(2,'0'));
 if(minor<=0||minor>MAX_AMOUNT_MINOR)throw new Error('Сумма должна быть больше нуля и не превышать 100 млн ₽.');
 return minor;
}
export function parseSignedMoney(value:string){const s=value.trim();if(s==='0'||s==='0,00'||s==='0.00')return 0;return s.startsWith('-')?-parseMoney(s.slice(1)):parseMoney(s);}
export function formatMoney(minor:number){
 return new Intl.NumberFormat('ru-RU',{style:'currency',currency:'RUB',minimumFractionDigits:minor%100===0?0:2,maximumFractionDigits:2}).format(minor/100);
}
export function saveEntry(data:FinanceData,draft:FinanceDraft,id:string):FinanceData{
 const e={...draft,id,category:cleanCategory(draft.category),title:draft.title.trim(),notes:draft.notes.trim()};
 if(!isEntry(e)||data.trash.some(v=>v.id===id))throw new Error('Проверь поля операции.');
 return {...data,entries:[...data.entries.filter(v=>v.id!==id),e]};
}
export function trashEntry(data:FinanceData,id:string):FinanceData{const e=data.entries.find(v=>v.id===id);return e?{entries:data.entries.filter(v=>v.id!==id),trash:[...data.trash,e]}:data;}
export function restoreEntry(data:FinanceData,id:string):FinanceData{const e=data.trash.find(v=>v.id===id);if(!e)throw new Error('Invalid restore');return {entries:[...data.entries,e],trash:data.trash.filter(v=>v.id!==id)};}
export function financeMonth(entries:readonly FinanceEntry[],month:string){
 return entries.filter(e=>e.date.slice(0,7)===month).sort((a,b)=>b.date.localeCompare(a.date)||a.id.localeCompare(b.id));
}
export function financeTotals(entries:readonly FinanceEntry[]){
 const income=entries.filter(e=>e.direction==='income').reduce((n,e)=>n+e.amountMinor,0);
 const expense=entries.filter(e=>e.direction==='expense').reduce((n,e)=>n+e.amountMinor,0);
 return {income,expense,balance:income-expense,count:entries.length};
}
export function categoryTotals(entries:readonly FinanceEntry[],direction:Direction){
 const groups=new Map<string,{name:string;amountMinor:number;count:number}>();
 for(const e of entries.filter(v=>v.direction===direction)){
  const key=categoryKey(e.category),p=groups.get(key);
  groups.set(key,{name:p?.name??e.category,amountMinor:(p?.amountMinor??0)+e.amountMinor,count:(p?.count??0)+1});
 }
 return [...groups.values()].sort((a,b)=>b.amountMinor-a.amountMinor||a.name.localeCompare(b.name,'ru'));
}
