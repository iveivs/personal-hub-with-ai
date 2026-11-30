import { z } from 'zod';
import type { DiaryDefinition } from '../diary/diaryRepository';

function localTime(ms:number,timezone:string){
 const parts=new Intl.DateTimeFormat('en-CA',{timeZone:timezone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date(ms));
 const get=(type:string)=>parts.find(p=>p.type===type)?.value;
 return get('year')+'-'+get('month')+'-'+get('day')+'T'+get('hour')+':'+get('minute');
}
const instant=z.number().int().min(Date.UTC(1900,0,1)).max(Date.UTC(2200,0,1));
const input=z.object({
 type:z.enum(['night','nap','day']),startMs:instant,endMs:instant,
 timezone:z.string().min(1).max(80),quality:z.number().int().min(1).max(5).nullable(),
 notes:z.string().trim().max(20000)
}).strict();
export const sleepSchema=input.superRefine((value,ctx)=>{
 if(value.endMs<=value.startMs)ctx.addIssue({code:'custom',message:'Invalid interval'});
 try{localTime(value.startMs,value.timezone);localTime(value.endMs,value.timezone);}
 catch{ctx.addIssue({code:'custom',message:'Invalid timezone'});}
}).transform(value=>{
 const start=localTime(value.startMs,value.timezone),end=localTime(value.endMs,value.timezone);
 return {...value,start,end,day:end.slice(0,10)};
});
export type SleepFields=z.infer<typeof sleepSchema>;
export const sleepDefinition:DiaryDefinition<SleepFields>={
 table:'sleep',dateColumn:'day',
 columns:{type:'type',startMs:'start_at',endMs:'end_at',timezone:'timezone',quality:'quality',notes:'notes',start:'start_local',end:'end_local',day:'day'}
};
