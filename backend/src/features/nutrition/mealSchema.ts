import { z } from 'zod';
import { daySchema } from '../../shared/validation';
import type { DiaryDefinition } from '../diary/diaryRepository';
const amount=z.number().finite().min(0).max(1000000).nullable();
export const mealSchema=z.object({
 title:z.string().trim().min(1).max(500),date:daySchema,
 time:z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/).nullable(),
 meal:z.enum(['breakfast','lunch','dinner','snack']),
 grams:amount,kcal:amount,protein:amount,fat:amount,carbs:amount,
 source:z.enum(['manual','photo','text']),notes:z.string().trim().max(20000)
}).strict();
export type MealFields=z.infer<typeof mealSchema>;
export const mealDefinition:DiaryDefinition<MealFields>={
 table:'meals',dateColumn:'date',
 columns:{title:'title',date:'date',time:'time',meal:'meal',grams:'grams',kcal:'kcal',protein:'protein',fat:'fat',carbs:'carbs',source:'source',notes:'notes'}
};
export function normalizeMealUpdate(previous:MealFields,next:MealFields):MealFields{
 const changed=(['title','grams','kcal','protein','fat','carbs'] as const).some(key=>previous[key]!==next[key]);
 return changed?{...next,source:'manual'}:next;
}
