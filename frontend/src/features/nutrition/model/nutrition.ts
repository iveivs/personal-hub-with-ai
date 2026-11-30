import { isDate } from '../../../shared/lib/dates';
export const MEALS = [{value:'breakfast',label:'Завтрак'},{value:'lunch',label:'Обед'},{value:'dinner',label:'Ужин'},{value:'snack',label:'Перекус'}] as const;
export const SOURCES = [{value:'manual',label:'Вручную'},{value:'photo',label:'Оценка по фото'},{value:'text',label:'Оценка по описанию'}] as const;
export const NUTRIENTS = [{key:'kcal',label:'Калории',unit:'ккал'},{key:'protein',label:'Белки',unit:'г'},{key:'fat',label:'Жиры',unit:'г'},{key:'carbs',label:'Углеводы',unit:'г'}] as const;
export type MealType = typeof MEALS[number]['value'];
export type MealSource = typeof SOURCES[number]['value'];
export type Nutrient = typeof NUTRIENTS[number]['key'];
export type AmountKey = Nutrient | 'grams';
export type MealDraft = Record<AmountKey, number | null> & {title:string; meal:MealType; date:string; time:string|null; notes:string; source:MealSource};
export type Meal = MealDraft & {id:string};
export interface NutritionData {entries:Meal[];trash:Meal[]}
export const emptyNutrition = ():NutritionData => ({entries:[],trash:[]});
const amountKeys:AmountKey[] = ['grams','kcal','protein','fat','carbs'];
function isAmount(value:unknown):value is number|null { return value===null || (typeof value==='number' && Number.isFinite(value) && value>=0 && value<=1000000); }
function isMeal(value:unknown):value is Meal {
  if(!value || typeof value!=='object')return false;
  const m=value as Record<string,unknown>;
  return typeof m.id==='string' && !!m.id && typeof m.title==='string' && !!m.title.trim()
    && typeof m.date==='string' && isDate(m.date) && (m.time===null || (typeof m.time==='string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(m.time)))
    && MEALS.some(t=>t.value===m.meal) && SOURCES.some(s=>s.value===m.source)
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
  if(previous&&(previous.title!==entry.title||amountKeys.some(k=>previous[k]!==entry[k])))entry.source='manual';
  if(!isMeal(entry)||data.trash.some(m=>m.id===id))throw new Error('Invalid meal');
  return {...data,entries:[...data.entries.filter(m=>m.id!==id),entry]};
}
export function trashMeal(data:NutritionData,id:string):NutritionData {
  const entry=data.entries.find(m=>m.id===id);
  return entry?{entries:data.entries.filter(m=>m.id!==id),trash:[...data.trash,entry]}:data;
}
export function restoreMeal(data:NutritionData,id:string):NutritionData {
  const entry=data.trash.find(m=>m.id===id);
  if(!entry||data.entries.some(m=>m.id===id))throw new Error('Invalid restore');
  return {entries:[...data.entries,entry],trash:data.trash.filter(m=>m.id!==id)};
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
