import { z } from 'zod';
export const daySchema=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value=>{
 const parsed=new Date(value+'T00:00:00Z');
 return Number.isFinite(parsed.getTime())&&parsed.toISOString().slice(0,10)===value;
});
export const idSchema=z.string().min(1).max(100);
export const versionSchema=z.object({version:z.number().int().nonnegative()}).strict();
export const dateRangeSchema=z.object({
 from:daySchema.optional(),to:daySchema.optional(),
 after:idSchema.optional(),limit:z.coerce.number().int().min(1).max(100).default(50)
}).strict().refine(v=>!v.from||!v.to||v.from<=v.to);
export const diaryQuerySchema=z.object({
 from:daySchema.optional(),to:daySchema.optional(),
 view:z.enum(['live','trash']).default('live'),after:idSchema.optional(),
 limit:z.coerce.number().int().min(1).max(100).default(50)
}).strict().refine(v=>!v.from||!v.to||v.from<=v.to);
