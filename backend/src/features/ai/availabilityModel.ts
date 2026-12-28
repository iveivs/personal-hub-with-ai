import {addDays,instant,occurrences,validDay,type Series} from '../../../../shared/calendar/model';

export const MAX_RANGE_MS=7*86400000;
export function minuteUtc(value:string):number|null{
 if(!/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:00Z$/.test(value)||!validDay(value.slice(0,10)))return null;
 const ms=Date.parse(value);
 return Number.isFinite(ms)&&value.slice(0,4)>='1970'&&value.slice(0,4)<='2100'?ms:null;
}
type Interval={start:number;end:number};
export function freeIntervals(series:Series[],from:number,to:number,zone:string):Interval[]{
 const first=addDays(new Date(from).toISOString().slice(0,10),-2),last=addDays(new Date(to-1).toISOString().slice(0,10),2);
 const busy:Interval[]=[];
 for(const s of series)for(const o of occurrences(s,first,last,zone)){
  // All-day dates are floating/inclusive in the shared calendar model.
  const start=Math.max(from,o.fields.allDay?instant(o.startDay+'T00:00',zone):o.startMs!);
  const end=Math.min(to,o.fields.allDay?instant(addDays(o.endDay,1)+'T00:00',zone):o.endMs!);
  if(start<end)busy.push({start,end});
 }
 busy.sort((a,b)=>a.start-b.start||a.end-b.end);
 const free:Interval[]=[];
 let cursor=from;
 for(const b of busy){
  if(b.start>cursor)free.push({start:cursor,end:b.start});
  cursor=Math.max(cursor,b.end);
 }
 if(cursor<to)free.push({start:cursor,end:to});
 return free;
}
