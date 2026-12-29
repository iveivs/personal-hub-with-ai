import { createContext,useContext,type ReactNode } from 'react';
import { usePreviewStorage } from '../../../shared/lib/previewStorage';
import { emptyNutrition,changeMeta,isNutritionData,saveMeal,trashMeal,restoreMeal,type NutritionData,type MealDraft,type MetaAction } from './nutrition';
export const NUTRITION_KEY='personalhub.react.preview.nutrition.v1';
interface State {changeMeta(a:MetaAction):boolean|Promise<boolean>;data:NutritionData;error:string;getVersion(id:string):number|undefined;save(draft:MealDraft,id?:string,expectedVersion?:number):boolean|Promise<boolean>;remove(id:string):boolean|Promise<boolean>;restore(id:string):boolean|Promise<boolean>}
export const Context=createContext<State|null>(null);
export function NutritionProvider({children}:{children:ReactNode}){
 const {data,error,update}=usePreviewStorage(NUTRITION_KEY,emptyNutrition,isNutritionData);
 return <Context.Provider value={{data,error,changeMeta:a=>update(current=>changeMeta(current,a)),getVersion:()=>undefined,save:(draft,id)=>update(current=>saveMeal(current,draft,id??crypto.randomUUID())),remove:id=>update(current=>trashMeal(current,id)),restore:id=>update(current=>restoreMeal(current,id))}}>{children}</Context.Provider>;
}
export function useNutrition(){const state=useContext(Context);if(!state)throw new Error('NutritionProvider required');return state;}
