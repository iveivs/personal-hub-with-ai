import {z} from 'zod';
import {DEFAULT_SLEEP_ZONE,validDay,validZone,wallAt,wallInstant,SLEEP_PERIODS,type SleepPeriod} from '../../../../shared/sleep/model';
const instant=z.number().int().min(Date.UTC(1900,0,1)).max(Date.UTC(2200,0,1));
const day=z.string().refine(validDay);
const version=z.number().int().nonnegative();
const id=z.string().min(1).max(100);
const rating=z.number().int().min(1).max(5);
const base=z.object({
 type:z.enum(['night','nap','day']),startMs:instant.nullable().optional(),endMs:instant.nullable().optional(),
 start:z.string().max(22).nullable().optional(),end:z.string().max(22).nullable().optional(),day:day.optional(),
 timezone:z.string().refine(validZone).default(DEFAULT_SLEEP_ZONE),durationMinutes:z.number().int().min(1).max(525600).nullable().optional(),
 awakeMinutes:z.number().int().min(0).max(525600).nullable().default(null),approximate:z.boolean().default(false),
 quality:rating.nullable().optional(),notes:z.string().trim().max(20000).default('')
}).strict();
export type SleepFields=Omit<SleepPeriod,'id'>;
export const sleepSchema=base.transform((v,ctx):SleepFields=>{
 const invalid=()=>{ctx.addIssue({code:'custom',message:'Invalid sleep period'});return z.NEVER;};
 let startMs=v.startMs??null,endMs=v.endMs??null;
 const walls=v.start!=null||v.end!=null,instants=startMs!==null||endMs!==null;
 if(walls&&instants)return invalid();
 if(walls){
  if(v.start==null||v.end==null)return invalid();
  startMs=wallInstant(v.start,v.timezone);endMs=wallInstant(v.end,v.timezone);
  if(startMs===null||endMs===null)return invalid();
 }
 if((startMs===null)!==(endMs===null))return invalid();
 if(startMs!==null&&endMs!==null){
  if(endMs<=startMs||!instant.safeParse(startMs).success||!instant.safeParse(endMs).success||v.durationMinutes!=null||
    v.awakeMinutes!==null&&v.awakeMinutes>=(endMs-startMs)/60000)return invalid();
  const start=wallAt(startMs,v.timezone),end=wallAt(endMs,v.timezone);
  if(v.day!==undefined&&v.day!==end.slice(0,10))return invalid();
  return {type:v.type,startMs,endMs,start,end,day:end.slice(0,10),timezone:v.timezone,durationMinutes:null,awakeMinutes:v.awakeMinutes,approximate:v.approximate,quality:(v.quality??null) as SleepFields['quality'],notes:v.notes};
 }
 if(v.day===undefined||v.durationMinutes==null||v.awakeMinutes!==null&&v.awakeMinutes>=v.durationMinutes)return invalid();
 return {type:v.type,startMs:null,endMs:null,start:null,end:null,day:v.day,timezone:v.timezone,durationMinutes:v.durationMinutes,awakeMinutes:v.awakeMinutes,approximate:v.approximate,quality:(v.quality??null) as SleepFields['quality'],notes:v.notes};
});
const editBase=base.extend({timezone:z.string().refine(validZone),notes:z.string().trim().max(20000),approximate:z.boolean(),awakeMinutes:z.number().int().min(0).max(525600).nullable()});
export const sleepAction=z.discriminatedUnion('kind',[
 z.object({kind:z.literal('periodCreate'),data:base}).strict(),
 z.object({kind:z.literal('periodEdit'),id,version,data:editBase}).strict(),
 z.object({kind:z.literal('periodTrash'),id,version}).strict(),
 z.object({kind:z.literal('periodRestore'),id,version}).strict(),
 z.object({kind:z.literal('ratingSet'),day,version:version.nullable(),rating:rating.nullable()}).strict(),
 z.object({kind:z.literal('goalSet'),version:version.nullable(),minutes:z.number().int().min(1).max(1440).nullable()}).strict()
]);
export type SleepAction=z.infer<typeof sleepAction>;
export const sleepChange=z.object({action:sleepAction,confirmationToken:z.uuid().optional()}).strict();
export const readSleep=z.object({
 kind:z.enum(['periods','ratings','goal']),from:day.optional(),to:day.optional(),after:id.optional(),view:z.enum(['live','trash']).optional(),
 limit:z.number().int().min(1).max(30).default(10)
}).strict().refine(q=>(!q.from||!q.to||q.from<=q.to)&&(q.kind==='periods'||q.view===undefined)&&(q.kind!=='ratings'||q.after===undefined||validDay(q.after))&&
 (q.kind!=='goal'||q.from===undefined&&q.to===undefined&&q.after===undefined));
export type SleepRead=z.infer<typeof readSleep>;
export const statsSleep=z.object({period:z.enum(SLEEP_PERIODS),anchor:day,after:day.optional(),limit:z.number().int().min(1).max(31).default(31)}).strict();
