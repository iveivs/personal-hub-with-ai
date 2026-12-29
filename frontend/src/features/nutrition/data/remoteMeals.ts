import {createDiaryApi,type DiaryContract} from '../../../shared/api/diary';
import {apiClient, ApiError,collectPages,decodePage} from '../../../shared/api/client';
import {isNutritionData,type Meal,type MealDraft,type Product,type Goal,type DayStatus,type MetaAction} from '../model/nutrition';
export const mealContract:DiaryContract<Meal,MealDraft>={
 kind:'meals',validate:isNutritionData,
 decodeEntry:value=>{
  const data={entries:[value],trash:[]};
  if(!isNutritionData(data))throw new ApiError(502,'invalid_response');
  return data.entries[0];
 },
 encodeDraft:draft=>({title:draft.title,meal:draft.meal,date:draft.date,time:draft.time,notes:draft.notes,source:draft.source,grams:draft.grams,kcal:draft.kcal,protein:draft.protein,fat:draft.fat,carbs:draft.carbs,mealNo:draft.mealNo,timezone:draft.timezone,details:draft.details})
};
export const remoteMeals=createDiaryApi(mealContract);

const obj=(v:unknown):Record<string,unknown>=>{if(!v||typeof v!=='object'||Array.isArray(v))throw new ApiError(502,'invalid_response');return v as Record<string,unknown>;};
function read<T>(kind:string,view:string,signal:AbortSignal|undefined,decode:(v:unknown)=>T){
 return collectPages(after=>apiClient.request('/api/v1/meals/read',v=>decodePage(decode)(v),{method:'POST',body:{kind,view,limit:100,...(after?{after}:{})},signal}));
}
const product=(v:unknown):Product=>{const x=obj(v);if(typeof x.id!=='string'||typeof x.name!=='string'||typeof x.brand!=='string'||typeof x.characteristics!=='string'||typeof x.unit!=='string'||typeof x.measure!=='number'||typeof x.version!=='number')throw new ApiError(502,'invalid_response');return x as unknown as Product;};
const day=(v:unknown):DayStatus=>{const x=obj(v);if(typeof x.day!=='string'||typeof x.complete!=='boolean'||typeof x.version!=='number')throw new ApiError(502,'invalid_response');return x as unknown as DayStatus;};
export const nutritionMeta={
 async load(signal?:AbortSignal){const [products,productTrash,days,goal]=await Promise.all([read('products','live',signal,product),read('products','trash',signal,product),read('days','live',signal,day),apiClient.request('/api/v1/meals/read',v=>obj(obj(v).goal) as unknown as Goal,{method:'POST',body:{kind:'goal'},signal})]);return {products,productTrash,days,goal};},
 change:(a:MetaAction)=>apiClient.request('/api/v1/meals/change',v=>{const x=obj(v);if(x.action!==a.kind||typeof x.id!=='string'||typeof x.version!=='number')throw new ApiError(502,'invalid_response');return x;},{method:'POST',body:a})
};
