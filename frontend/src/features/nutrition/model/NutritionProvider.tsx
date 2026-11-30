import { createContext,useContext,type ReactNode } from 'react';
import { usePreviewStorage } from '../../../shared/lib/previewStorage';
import { emptyNutrition,isNutritionData,saveMeal,trashMeal,restoreMeal,type NutritionData,type MealDraft } from './nutrition';
export const NUTRITION_KEY='personalhub.react.preview.nutrition.v1';
interface State {data:NutritionData;error:string;save(draft:MealDraft,id?:string):boolean;remove(id:string):boolean;restore(id:string):boolean}
const Context=createContext<State|null>(null);
export function NutritionProvider({children}:{children:ReactNode}){
 const {data,error,update}=usePreviewStorage(NUTRITION_KEY,emptyNutrition,isNutritionData);
 return <Context.Provider value={{data,error,save:(draft,id)=>update(current=>saveMeal(current,draft,id??crypto.randomUUID())),remove:id=>update(current=>trashMeal(current,id)),restore:id=>update(current=>restoreMeal(current,id))}}>{children}</Context.Provider>;
}
export function useNutrition(){const state=useContext(Context);if(!state)throw new Error('NutritionProvider required');return state;}
