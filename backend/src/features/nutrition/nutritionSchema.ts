import {z} from 'zod';
import {validZone,SLEEP_PERIODS} from '../../../../shared/sleep/model';
import {calculate,norm,type Details} from '../../../../shared/nutrition/model';
import {daySchema,idSchema} from '../../shared/validation';
const amount=z.number().finite().min(0).max(1000000).nullable();
const positive=z.number().finite().positive().max(1000000);
const text=z.string().trim().max(500),name=text.min(1),unit=z.string().trim().min(1).max(40);
const version=z.number().int().nonnegative();
export const nutrients={kcal:amount,protein:amount,fat:amount,carbs:amount};
export const basis=z.object({...nutrients,name,brand:text,characteristics:text,unit,measure:positive}).strict();
const details=z.object({quantity:positive.nullable(),unit:unit.nullable(),basis:basis.nullable(),productId:idSchema.nullable(),factor:positive.nullable(),approximate:z.boolean().nullable(),reason:z.string().trim().max(2000)}).strict()
 .refine(d=>(d.quantity===null)===(d.unit===null)&&(!d.productId||d.basis!==null)&&
 (!d.factor||d.basis!==null&&d.unit!==null&&norm(d.unit)!==norm(d.basis.unit)&&!!d.reason)&&(!d.basis||!!d.reason)&&(!d.approximate||!!d.reason));
export const mealInput=z.object({title:name,date:daySchema,time:z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/).nullable(),meal:z.enum(['breakfast','lunch','dinner','snack']).nullable(),
 grams:amount,...nutrients,source:z.enum(['manual','photo','text']),notes:z.string().trim().max(20000),mealNo:z.number().int().min(1).max(1000000).nullable().optional(),
 timezone:z.string().refine(validZone).nullable().optional(),details:details.nullable().optional()}).strict()
 .superRefine((m,ctx)=>{if(m.details&&m.source!=='manual'&&(m.details.approximate!==true||!m.details.reason))ctx.addIssue({code:'custom',message:'Estimate requires basis and reason'});if(m.details?.basis){const computed=calculate(m.details as Details);if(Object.entries(computed).some(([k,v])=>v!==m[k as keyof typeof computed]||v!==null&&v>1000000))ctx.addIssue({code:'custom',message:'Calculation mismatch'});}});
export type MealInput=z.infer<typeof mealInput>;
export const goalInput=z.object({...nutrients,mode:z.enum(['maintain','gain','reduce'])}).strict();
export const nutritionAction=z.discriminatedUnion('kind',[
 z.object({kind:z.literal('positionCreate'),data:mealInput}).strict(),
 z.object({kind:z.literal('positionEdit'),id:idSchema,version,data:mealInput}).strict(),
 z.object({kind:z.literal('positionTrash'),id:idSchema,version}).strict(),z.object({kind:z.literal('positionRestore'),id:idSchema,version}).strict(),
 z.object({kind:z.literal('productCreate'),data:basis}).strict(),z.object({kind:z.literal('productEdit'),id:idSchema,version,data:basis}).strict(),
 z.object({kind:z.literal('productTrash'),id:idSchema,version}).strict(),z.object({kind:z.literal('productRestore'),id:idSchema,version}).strict(),
 z.object({kind:z.literal('goalSet'),version:version.nullable(),data:goalInput}).strict(),
 z.object({kind:z.literal('daySet'),day:daySchema,version:version.nullable(),complete:z.boolean()}).strict()
]);
export type NutritionAction=z.infer<typeof nutritionAction>;
export const nutritionChange=z.object({action:nutritionAction,confirmationToken:z.uuid().optional()}).strict();
export const readNutrition=z.object({kind:z.enum(['positions','products','goal','days']),from:daySchema.optional(),to:daySchema.optional(),after:idSchema.optional(),view:z.enum(['live','trash']).default('live'),limit:z.number().int().min(1).max(100).default(10),query:z.string().trim().max(500).optional()}).strict().refine(q=>(!q.from||!q.to||q.from<=q.to)&&(!q.query||q.kind==='products')&&(q.kind!=='goal'||!q.after&&!q.from&&!q.to&&q.view==='live')&&(q.kind!=='days'||q.view==='live')&&(q.kind!=='products'||!q.from&&!q.to));
export type NutritionRead=z.infer<typeof readNutrition>;
export const statsNutrition=z.object({period:z.enum(SLEEP_PERIODS),anchor:daySchema,after:daySchema.optional(),limit:z.number().int().min(1).max(31).default(31)}).strict();
