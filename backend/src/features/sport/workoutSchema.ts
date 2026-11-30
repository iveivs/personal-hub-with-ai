import { z } from 'zod';
import { daySchema,idSchema } from '../../shared/validation';
const amount=(max:number)=>z.number().finite().min(0).max(max).nullable();
const setSchema=z.object({
 id:idSchema,name:z.string().trim().min(1).max(120),kg:amount(10000),
 reps:z.number().int().min(0).max(10000).nullable(),minutes:amount(1440)
}).strict().refine(s=>(s.reps??0)>0||(s.minutes??0)>0);
export const workoutSchema=z.object({
 date:daySchema,title:z.string().trim().min(1).max(120),
 type:z.enum(['strength','cardio','mobility','other']),
 minutes:amount(1440),kcal:amount(100000),bpm:z.number().int().min(1).max(300).nullable(),
 notes:z.string().trim().max(10000),sets:z.array(setSchema).max(500)
}).strict().refine(w=>new Set(w.sets.map(s=>s.id)).size===w.sets.length);
export type WorkoutFields=z.infer<typeof workoutSchema>;
export const exerciseKey=(name:string)=>name.trim().replace(/\s+/gu,' ').normalize('NFC').toLocaleLowerCase('ru-RU');
