import { describe,it,expect } from 'vitest';
import {emptyNutrition,saveMeal,trashMeal,restoreMeal,mealsOf,nutrientTotal,formatTotal,parseAmount,isNutritionData,type MealDraft} from './nutrition';
const meal:MealDraft={title:'Тестовое блюдо',meal:'lunch',date:'2026-01-11',time:'13:00',grams:200,kcal:300,protein:20,fat:10,carbs:30,source:'manual',notes:''};
describe('nutrition diary',()=>{
 it('distinguishes missing values from actual zero and sums partial records',()=>{
  const data=saveMeal(saveMeal(emptyNutrition(),meal,'a'),{...meal,kcal:null,protein:0},'b');
  expect(nutrientTotal(data.entries,'kcal')).toEqual({value:300,known:1,total:2});
  expect(formatTotal(nutrientTotal(data.entries,'kcal'))).toBe('≥ 300');
  expect(nutrientTotal(data.entries,'protein').value).toBe(20);
  expect(nutrientTotal([{...data.entries[0],kcal:0}],'kcal').value).toBe(0);
  expect(nutrientTotal([],'kcal').value).toBeNull();
 });
 it('parses decimal commas without silently accepting negative or invalid input',()=>{
  expect(parseAmount('12,5')).toBe(12.5);expect(parseAmount(' ')).toBeNull();expect(parseAmount('0')).toBe(0);
  for(const s of ['-2','NaN','1e2','Infinity','1000001'])expect(()=>parseAmount(s)).toThrow();
 });
 it('moves dates on edit, preserves identity and changes provenance on manual nutrition edits',()=>{
  const data=saveMeal(emptyNutrition(),{...meal,source:'photo'},'a');
  const moved=saveMeal(data,{...meal,source:'photo',date:'2026-01-12'},'a');
  expect(moved.entries[0].source).toBe('photo');expect(mealsOf(moved.entries,'2026-01-11')).toEqual([]);
  const changed=saveMeal(moved,{...meal,source:'photo',date:'2026-01-12',kcal:350},'a');
  expect(changed.entries[0].source).toBe('manual');expect(changed.entries).toHaveLength(1);
 });
 it('restores trash and validates dates and amounts',()=>{
  const data=saveMeal(emptyNutrition(),meal,'a');const removed=trashMeal(data,'a');
  expect(restoreMeal(removed,'a')).toEqual(data);expect(isNutritionData(data)).toBe(true);
  expect(()=>saveMeal(data,{...meal,date:'2026-02-30'},'b')).toThrow();
  expect(()=>saveMeal(data,{...meal,kcal:-1},'b')).toThrow();
 });
});
