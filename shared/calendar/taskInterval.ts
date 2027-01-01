import {instant,validDay,validZone,wallAt,occurrences,addDays,type Series} from './model';
export type Interval={startMs:number;endMs:number;timezone:string};
export type IntervalChange={taskId:string;taskVersion:number;blockVersion:number|null;operationId:string;interval:Interval|null;confirmationToken?:string};
export type Block=Interval&{id:string;version:number;taskId:string};
export type IntervalPreview={taskId:string;title:string;before:Block|null;after:Interval|null;confirmationToken:string;expiresAt:number};
export type IntervalResult={taskId:string;block:Block|null};
export const reservedTaskBlock=(id:string)=>/^7461736b-[0-9a-f]{4}-8[0-9a-f]{3}-/i.test(id);
export function wallMinute(value:string,zone:string):number|null{
 if(!/^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)||!validDay(value.slice(0,10))||!validZone(zone))return null;
 const target=Date.parse(value+'Z'),offsets=new Set([-2,0,2].map(d=>Date.parse(wallAt(target+d*86400000,zone)+'Z')-(target+d*86400000)));
 const matches=[...offsets].map(o=>target-o).filter(t=>wallAt(t,zone)===value);
 return matches.length===1?matches[0]:null;
}
export function validInterval(v:Interval){
 return Number.isSafeInteger(v.startMs)&&Number.isSafeInteger(v.endMs)&&v.startMs%60000===0&&v.endMs%60000===0&&v.startMs>=Date.UTC(1970,0,1)&&v.endMs<Date.UTC(2101,0,1)&&v.startMs<v.endMs&&v.endMs-v.startMs<=7*86400000&&validZone(v.timezone);
}
export function intervalConflict(rows:Series[],interval:Interval,ignoreId?:string){
 const {startMs,endMs,timezone}=interval,first=addDays(new Date(startMs).toISOString().slice(0,10),-2),last=addDays(new Date(endMs-1).toISOString().slice(0,10),2);
 return rows.some(s=>s.id!==ignoreId&&occurrences(s,first,last,timezone).some(o=>{
  const from=o.fields.allDay?instant(o.startDay+'T00:00',timezone):o.startMs!,to=o.fields.allDay?instant(addDays(o.endDay,1)+'T00:00',timezone):o.endMs!;
  return from<endMs&&to>startMs;
 }));
}
