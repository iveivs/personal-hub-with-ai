import {z} from 'zod';
import {daySchema,idSchema} from '../../shared/validation';
import {validZone,SLEEP_PERIODS} from '../../../../shared/sleep/model';
import {activityTypes,exerciseKey,metricKeys} from '../../../../shared/activity/model';
export {exerciseKey};
const amount=(max:number)=>z.number().finite().min(0).max(max).nullable();
const name=z.string().trim().min(1).max(120),version=z.number().int().nonnegative();
const names=z.array(name).max(40).refine(a=>new Set(a.map(exerciseKey)).size===a.length);
const measurement=z.object({source:z.string().trim().min(1).max(120),approximate:z.boolean(),reason:z.string().trim().max(1000)}).strict().refine(m=>!m.approximate||!!m.reason);
const provenance=z.object({minutes:measurement.optional(),kcal:measurement.optional(),bpm:measurement.optional(),distanceKm:measurement.optional()}).strict();
const setSchema=z.object({id:idSchema,name,kg:amount(10000),reps:z.number().int().min(0).max(10000).nullable(),minutes:amount(1440),exerciseId:idSchema.nullable().optional()}).strict();
export const workoutSchema=z.object({
 date:daySchema,title:name,type:z.enum(activityTypes),minutes:amount(1440),kcal:amount(100000),bpm:z.number().int().min(1).max(300).nullable(),
 notes:z.string().trim().max(10000),sets:z.array(setSchema).max(500),time:z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/).nullable().optional(),
 timezone:z.string().refine(validZone).nullable().optional(),muscleGroups:names.nullable().optional(),distanceKm:amount(100000).optional(),provenance:provenance.nullable().optional()
}).strict().refine(w=>new Set(w.sets.map(s=>s.id)).size===w.sets.length&&metricKeys.every(k=>!w.provenance?.[k]||w[k]!=null));
export type WorkoutFields=z.infer<typeof workoutSchema>;
export const exerciseSchema=z.object({name,aliases:names,groups:names}).strict().refine(e=>!e.aliases.some(a=>exerciseKey(a)===exerciseKey(e.name)));
export const activityAction=z.discriminatedUnion('kind',[
 z.object({kind:z.literal('activityCreate'),data:workoutSchema}).strict(),z.object({kind:z.literal('activityEdit'),id:idSchema,version,data:workoutSchema}).strict(),
 z.object({kind:z.literal('activityTrash'),id:idSchema,version}).strict(),z.object({kind:z.literal('activityRestore'),id:idSchema,version}).strict(),
 z.object({kind:z.literal('exerciseCreate'),data:exerciseSchema}).strict(),z.object({kind:z.literal('exerciseEdit'),id:idSchema,version,data:exerciseSchema}).strict(),
 z.object({kind:z.literal('exerciseTrash'),id:idSchema,version}).strict(),z.object({kind:z.literal('exerciseRestore'),id:idSchema,version}).strict()
]);
export type ActivityAction=z.infer<typeof activityAction>;
export const activityChange=z.object({action:activityAction,confirmationToken:z.uuid().optional()}).strict();
export const readActivity=z.object({kind:z.enum(['activities','exercises']),from:daySchema.optional(),to:daySchema.optional(),after:idSchema.optional(),view:z.enum(['live','trash']).default('live'),limit:z.number().int().min(1).max(100).default(10),query:z.string().trim().max(120).optional(),exerciseId:idSchema.optional(),type:z.enum(activityTypes).optional()}).strict().refine(q=>(!q.from||!q.to||q.from<=q.to)&&(q.kind==='activities'?!q.query:!q.from&&!q.to&&!q.exerciseId&&!q.type));
export type ActivityRead=z.infer<typeof readActivity>;
export const statsActivity=z.object({period:z.enum(SLEEP_PERIODS),anchor:daySchema,after:daySchema.optional(),limit:z.number().int().min(1).max(31).default(31)}).strict();
