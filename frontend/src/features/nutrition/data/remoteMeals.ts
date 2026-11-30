import {createDiaryApi,type DiaryContract} from '../../../shared/api/diary';
import {ApiError} from '../../../shared/api/client';
import {isNutritionData,type Meal,type MealDraft} from '../model/nutrition';
export const mealContract:DiaryContract<Meal,MealDraft>={
 kind:'meals',validate:isNutritionData,
 decodeEntry:value=>{
  const data={entries:[value],trash:[]};
  if(!isNutritionData(data))throw new ApiError(502,'invalid_response');
  return data.entries[0];
 },
 encodeDraft:draft=>({title:draft.title,meal:draft.meal,date:draft.date,time:draft.time,notes:draft.notes,source:draft.source,grams:draft.grams,kcal:draft.kcal,protein:draft.protein,fat:draft.fat,carbs:draft.carbs})
};
export const remoteMeals=createDiaryApi(mealContract);
