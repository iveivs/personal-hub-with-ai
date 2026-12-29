import {z} from 'zod';
import {daySchema} from '../../shared/validation';
import {SLEEP_PERIODS} from '../../../../shared/sleep/model';
const id=z.string().min(1).max(100).regex(/^[A-Za-z0-9_-]+$/);
const name=z.string().trim().min(1).max(250);
const money=z.number().int().min(1).max(10000000000);
const signed=z.number().int().min(-10000000000).max(10000000000);
const tz=z.string().max(80).refine(v=>{try{new Intl.DateTimeFormat('en',{timeZone:v});return true;}catch{return false;}});
const direction=z.enum(['income','expense']);
export const account=z.object({id,name,kind:z.enum(['card','cash','other']),openingMinor:signed.nullable(),openingDay:daySchema}).strict();
export const category=z.object({id,name:name.max(80),direction}).strict();
export const entry=z.object({id,kind:z.enum(['income','expense','transfer','refund','correction']),day:daySchema,time:z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/).nullable(),timezone:tz,amountMinor:signed,accountId:id,toAccountId:id.optional(),categoryId:id.optional(),relatedId:id.optional(),obligationId:id.optional(),obligationDay:daySchema.optional(),pupil:name.optional(),title:name,notes:z.string().max(10000),source:z.enum(['manual','chat','import','legacy']),deleted:z.boolean(),commissionMinor:money.optional(),commissionCategoryId:id.optional(),legacyCreatedAt:z.number().int().nonnegative().optional(),legacyUpdatedAt:z.number().int().nonnegative().optional(),legacyDeletedAt:z.number().int().nonnegative().nullable().optional()}).strict();
export const obligation=z.object({id,name,amountMinor:money,nextDay:daySchema,categoryId:id.optional(),endDay:daySchema.nullable(),interval:z.enum(['week','month','quarter','halfyear','year','once']),subscription:z.boolean().optional(),mandatory:z.boolean(),active:z.boolean()}).strict().refine(v=>!v.endDay||v.endDay>=v.nextDay);
export const estimate=z.object({id,name,month:z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),amountMinor:money.nullable(),obligationId:id.optional()}).strict();
export const ledgerSchema=z.object({accounts:z.array(account),categories:z.array(category),entries:z.array(entry),obligations:z.array(obligation),estimates:z.array(estimate),defaultAccountId:id.nullable(),receipts:z.record(z.string(),z.string())}).strict();
const action=z.discriminatedUnion('kind',[
 z.object({kind:z.literal('account'),data:account}).strict(),
 z.object({kind:z.literal('category'),data:category}).strict(),
 z.object({kind:z.literal('entry'),data:entry}).strict(),
 z.object({kind:z.literal('trash'),id}).strict(),z.object({kind:z.literal('restore'),id}).strict(),
 z.object({kind:z.literal('obligation'),data:obligation}).strict(),
 z.object({kind:z.literal('estimate'),data:estimate}).strict(),
 z.object({kind:z.literal('defaultAccount'),id:id.nullable()}).strict(),
 z.object({kind:z.literal('removeAccount'),id}).strict(),z.object({kind:z.literal('removeCategory'),id}).strict(),
 z.object({kind:z.literal('removeEstimate'),id}).strict()
]);
export const mutation=z.object({generation:z.uuid(),revision:z.number().int().nonnegative(),key:z.uuid(),actions:z.array(action).min(1).max(50),allowPossibleDuplicate:z.boolean().default(false),confirmationToken:z.uuid().optional()}).strict();
export const statInput=z.object({period:z.enum(SLEEP_PERIODS),anchor:daySchema,accountId:id.optional()}).strict();
export const purgeInput=z.discriminatedUnion('phase',[
 z.object({phase:z.literal('prepare')}).strict(),
 z.object({phase:z.literal('confirm'),operation:z.uuid(),token:z.uuid()}).strict(),
 z.object({phase:z.literal('retry'),operation:z.uuid()}).strict(),
 z.object({phase:z.literal('startNew'),operation:z.uuid()}).strict()
]);
export type Mutation=z.infer<typeof mutation>;

export const readInput=z.object({after:z.string().regex(/^(accounts|categories|entries|obligations|estimates):[A-Za-z0-9_-]{1,100}$/).optional(),generation:z.uuid().optional(),revision:z.number().int().nonnegative().optional(),limit:z.number().int().min(1).max(100).default(50)}).strict().refine(v=>!v.after||v.generation!==undefined&&v.revision!==undefined);
