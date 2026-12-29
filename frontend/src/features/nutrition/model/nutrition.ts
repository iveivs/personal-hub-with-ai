import {defaultGoal,identity,calculate,type Details,type Basis,type Product,type Goal,type DayStatus} from '../../../../../shared/nutrition/model';
import { isDate } from '../../../shared/lib/dates';
export const MEALS = [{value:'breakfast',label:'Завтрак'},{value:'lunch',label:'Обед'},{value:'dinner',label:'Ужин'},{value:'snack',label:'Перекус'}] as const;
export const SOURCES = [{value:'manual',label:'Вручную'},{value:'photo',label:'Оценка по фото'},{value:'text',label:'Оценка по описанию'}] as const;
export const NUTRIENTS = [{key:'kcal',label:'Калории',unit:'ккал'},{key:'protein',label:'Белки',unit:'г'},{key:'fat',label:'Жиры',unit:'г'},{key:'carbs',label:'Углеводы',unit:'г'}] as const;
export type MealType = typeof MEALS[number]['value'];
export type MealSource = typeof SOURCES[number]['value'];
export type Nutrient = typeof NUTRIENTS[number]['key'];
export type AmountKey = Nutrient | 'grams';
export type MealDraft = Record<AmountKey, number | null> & {title:string; meal:MealType|null; date:string; time:string|null; notes:string; source:MealSource;mealNo?:number|null;timezone?:string|null;details?:Details|null};
export type Meal = MealDraft & {id:string};
export type {Details,Basis,Product,Goal,DayStatus};
export interface NutritionData {entries:Meal[];trash:Meal[];products?:Product[];productTrash?:Product[];goal?:Goal;days?:DayStatus[]}
export type MetaAction={kind:'productCreate';data:Basis}|{kind:'productEdit';id:string;version:number;data:Basis}|{kind:'productTrash'|'productRestore';id:string;version:number}|{kind:'goalSet';version:number|null;data:Omit<Goal,'version'>}|{kind:'daySet';day:string;version:number|null;complete:boolean};
export function changeMeta(data:NutritionData,a:MetaAction):NutritionData{
 const products=data.products??[],trash=data.productTrash??[],goal=data.goal??defaultGoal(),days=data.days??[];
 if(a.kind==='goalSet'){if(a.version!==goal.version)throw Error('Conflict');return {...data,goal:{...a.data,version:(goal.version??0)+1}};}
 if(a.kind==='daySet'){const old=days.find(d=>d.day===a.day);if(a.version!==(old?.version??null))throw Error('Conflict');return {...data,days:[...days.filter(d=>d.day!==a.day),{day:a.day,complete:a.complete,version:(old?.version??0)+1}]};}
 if(a.kind==='productCreate'||a.kind==='productEdit'){const id=a.kind==='productCreate'?crypto.randomUUID():a.id,old=products.find(p=>p.id===id);if(a.kind==='productEdit'&&old?.version!==a.version||products.some(p=>p.id!==id&&identity(p)===identity(a.data)))throw Error('Conflict');return {...data,products:[...products.filter(p=>p.id!==id),{...a.data,id,version:(old?.version??0)+1,deletedAt:null}]};}
 const old=(a.kind==='productTrash'?products:trash).find(p=>p.id===a.id);if(!old||old.version!==a.version||a.kind==='productRestore'&&products.some(p=>identity(p)===identity(old)))throw Error('Conflict');const next={...old,version:old.version+1,deletedAt:a.kind==='productTrash'?Date.now():null};return a.kind==='productTrash'?{...data,products:products.filter(p=>p.id!==a.id),productTrash:[...trash,next]}:{...data,productTrash:trash.filter(p=>p.id!==a.id),products:[...products,next]};
}
export const emptyNutrition = ():NutritionData => ({entries:[],trash:[]});
const amountKeys:AmountKey[] = ['grams','kcal','protein','fat','carbs'];
function isAmount(value:unknown):value is number|null { return value===null || (typeof value==='number' && Number.isFinite(value) && value>=0 && value<=1000000); }
function isMeal(value:unknown):value is Meal {
  if(!value || typeof value!=='object')return false;
  const m=value as Record<string,unknown>;
  return typeof m.id==='string' && !!m.id && typeof m.title==='string' && !!m.title.trim()
    && typeof m.date==='string' && isDate(m.date) && (m.time===null || (typeof m.time==='string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(m.time)))
    && (m.meal===null||MEALS.some(t=>t.value===m.meal)) && SOURCES.some(s=>s.value===m.source)
    && typeof m.notes==='string' && amountKeys.every(k=>isAmount(m[k]));
}
export function isNutritionData(value:unknown):value is NutritionData {
  if(!value || typeof value!=='object' || !('entries' in value) || !('trash' in value) || !Array.isArray(value.entries) || !Array.isArray(value.trash))return false;
  const entries:unknown[]=value.entries,trash:unknown[]=value.trash;
  return entries.every(isMeal)&&trash.every(isMeal)&&new Set([...entries,...trash].map(m=>m.id)).size===entries.length+trash.length;
}
export function parseAmount(value:string):number|null {
  const clean=value.trim().replace(',','.');
  if(!clean)return null;
  if(!/^\d+(?:\.\d+)?$/.test(clean))throw new Error('Введи неотрицательное число.');
  const result=Number(clean);
  if(!isAmount(result))throw new Error('Слишком большое значение.');
  return result;
}
export function saveMeal(data:NutritionData,draft:MealDraft,id:string):NutritionData {
  const entry:Meal={...draft,id,title:draft.title.trim(),notes:draft.notes.trim()};
  const previous=data.entries.find(m=>m.id===id);
  if(previous&&draft.details===undefined&&(previous.title!==entry.title||amountKeys.some(k=>previous[k]!==entry[k])))entry.source='manual';
  if(draft.details?.basis&&Object.entries(calculate(draft.details)).some(([k,v])=>v!==draft[k as Nutrient]))throw Error('Расчёт не совпадает.');
  if(!isMeal(entry)||data.trash.some(m=>m.id===id)||data.entries.some(m=>m.id!==id&&m.mealNo!=null&&m.mealNo===entry.mealNo&&m.date===entry.date&&m.title===entry.title&&m.time===entry.time&&amountKeys.every(k=>m[k]===entry[k])&&JSON.stringify(m.details??null)===JSON.stringify(entry.details??null)))throw new Error('Invalid meal');
  return {...data,entries:[...data.entries.filter(m=>m.id!==id),entry]};
}
export function trashMeal(data:NutritionData,id:string):NutritionData {
  const entry=data.entries.find(m=>m.id===id);
  return entry?{...data,entries:data.entries.filter(m=>m.id!==id),trash:[...data.trash,entry]}:data;
}
export function restoreMeal(data:NutritionData,id:string):NutritionData {
  const entry=data.trash.find(m=>m.id===id);
  if(!entry||data.entries.some(m=>m.id===id))throw new Error('Invalid restore');
  return {...data,entries:[...data.entries,entry],trash:data.trash.filter(m=>m.id!==id)};
}
export const mealsOf=(entries:readonly Meal[],date:string)=>entries.filter(m=>m.date===date).sort((a,b)=>(a.time??'99:99').localeCompare(b.time??'99:99'));
export interface NutrientTotal {value:number|null;known:number;total:number}
export function nutrientTotal(entries:readonly Meal[],key:Nutrient):NutrientTotal {
  const known=entries.filter(m=>m[key]!==null);
  return {value:known.length?known.reduce((sum,m)=>sum+(m[key]??0),0):null,known:known.length,total:entries.length};
}
export function formatAmount(value:number|null):string {return value===null?'—':new Intl.NumberFormat('ru-RU',{maximumFractionDigits:1}).format(value);}
export function formatTotal(total:NutrientTotal):string {
  return total.value===null?'—':(total.known<total.total?'≥ ':'')+formatAmount(total.value);
}
