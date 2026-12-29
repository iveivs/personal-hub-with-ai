// Same pure sleep model for browser preview, server API and PH26.
export const DEFAULT_SLEEP_ZONE='Europe/Moscow';
export const SLEEP_PERIODS=['day','rolling7','rolling30','rolling90','rolling180','rolling365','week','month','quarter','halfyear','year','all'] as const;
export type SleepRange=typeof SLEEP_PERIODS[number];
export type SleepType='night'|'nap'|'day';
export type Rating=1|2|3|4|5;
export interface SleepPeriod {
 id:string;type:SleepType;day:string;start:string|null;end:string|null;startMs:number|null;endMs:number|null;timezone:string;
 durationMinutes:number|null;awakeMinutes:number|null;approximate:boolean;quality:Rating|null;notes:string;
}
export interface DayRating {day:string;rating:Rating|null;version:number|null}
export interface SleepGoal {minutes:number|null;version:number|null}
export function validDay(v:unknown):v is string{
 return typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&!v.startsWith('0000')&&Number.isFinite(Date.parse(v+'T00:00:00Z'))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
}
export function validZone(v:unknown):v is string{
 if(typeof v!=='string'||!v||v.length>80||! /^[A-Za-z][A-Za-z0-9_+/-]*$/.test(v))return false;
 try{new Intl.DateTimeFormat('en',{timeZone:v});return true;}catch{return false;}
}
export function wallAt(ms:number,timezone:string){
 const parts=new Intl.DateTimeFormat('en-CA',{timeZone:timezone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date(ms));
 const get=(type:string)=>parts.find(p=>p.type===type)?.value;
 return get('year')+'-'+get('month')+'-'+get('day')+'T'+get('hour')+':'+get('minute');
}
// Do not guess nonexistent/ambiguous wall times. Explicit offset disambiguates a fold.
export function wallInstant(value:string,zone:string):number|null{
 if(!validZone(zone)||!/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d(?:[+-](?:[01]\d|2[0-3]):[0-5]\d)?$/.test(value)||!validDay(value.slice(0,10)))return null;
 const wall=value.slice(0,16),target=Date.parse(wall+'Z');
 if(value.length>16){
  const instant=Date.parse(value);return Number.isFinite(instant)&&wallAt(instant,zone)===wall?instant:null;
 }
 const candidates=[...new Set([-2,0,2].map(d=>{
  const sample=target+d*86400000;
  return target-(Date.parse(wallAt(sample,zone)+'Z')-sample);
 }))].filter(ms=>wallAt(ms,zone)===wall);
 return candidates.length===1?candidates[0]:null;
}
export function shiftDay(day:string,n:number){return new Date(Date.parse(day+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);}
export function periodRange(period:SleepRange,anchor:string):{from:string|null;to:string|null}{
 if(!validDay(anchor))throw Error('invalid_day');
 if(period==='all')return {from:null,to:null};
 if(period==='day')return {from:anchor,to:anchor};
 if(period.startsWith('rolling'))return {from:shiftDay(anchor,1-Number(period.slice(7))),to:anchor};
 if(period==='week'){
  const weekday=(new Date(anchor+'T00:00:00Z').getUTCDay()+6)%7,from=shiftDay(anchor,-weekday);
  return {from,to:shiftDay(from,6)};
 }
 const [y,m]=anchor.split('-').map(Number),months=period==='month'?1:period==='quarter'?3:period==='halfyear'?6:12;
 const first=Math.floor((m-1)/months)*months;
 const monthDate=(offset:number)=>{const d=new Date(0);d.setUTCFullYear(y,first+offset,1);d.setUTCHours(0,0,0,0);return d.toISOString().slice(0,10);};
 return {from:monthDate(0),to:shiftDay(monthDate(months),-1)};
}
export function grossMinutes(s:SleepPeriod){return s.startMs!==null&&s.endMs!==null?(s.endMs-s.startMs)/60000:s.durationMinutes??0;}
export function sleepMinutes(s:SleepPeriod){return grossMinutes(s)-(s.awakeMinutes??0);}
export function overlaps(a:SleepPeriod,b:SleepPeriod){return a.startMs!==null&&a.endMs!==null&&b.startMs!==null&&b.endMs!==null&&a.startMs<b.endMs&&b.startMs<a.endMs;}
export function duplicateDuration(a:SleepPeriod,b:SleepPeriod){
 return a.startMs===null&&b.startMs===null&&a.day===b.day&&a.type===b.type&&a.durationMinutes===b.durationMinutes&&a.awakeMinutes===b.awakeMinutes;
}
export function summarizeSleep(entries:readonly SleepPeriod[],ratings:readonly DayRating[],goal:number|null,range:{from:string|null;to:string|null}){
 const within=(d:string)=>(range.from===null||d>=range.from)&&(range.to===null||d<=range.to);
 const groups=new Map<string,SleepPeriod[]>();
 for(const e of entries)if(within(e.day)){const group=groups.get(e.day)??[];group.push(e);groups.set(e.day,group);}
 const known=new Map(ratings.filter(r=>within(r.day)&&r.rating!==null).map(r=>[r.day,r.rating!]));
 const days=[...new Set([...groups.keys(),...known.keys()])].sort().map(day=>{
  const periods=(groups.get(day)??[]).slice().sort((a,b)=>(a.startMs??Infinity)-(b.startMs??Infinity)||a.id.localeCompare(b.id));
  const total=periods.length?periods.reduce((sum,p)=>sum+sleepMinutes(p),0):null;
  return {day,totalMinutes:total,rating:known.get(day)??null,approximate:periods.some(p=>p.approximate),
   goalDeviationMinutes:total===null||goal===null?null:total-goal,
   knownTimes:periods.filter(p=>p.start!==null&&p.end!==null).map(p=>({id:p.id,type:p.type,start:p.start!,end:p.end!,timezone:p.timezone,approximate:p.approximate}))};
 });
 const sleepDays=days.filter(d=>d.totalMinutes!==null),ratingDays=days.filter(d=>d.rating!==null);
 const averageMinutes=sleepDays.length?sleepDays.reduce((v,d)=>v+d.totalMinutes!,0)/sleepDays.length:null;
 const averageRating=ratingDays.length?ratingDays.reduce((v,d)=>v+d.rating!,0)/ratingDays.length:null;
 return {summary:{from:range.from,to:range.to,count:sleepDays.length,averageMinutes,ratingCount:ratingDays.length,averageRating,goalMinutes:goal,
  averageGoalDeviationMinutes:goal===null||averageMinutes===null?null:averageMinutes-goal,approximateDays:sleepDays.filter(d=>d.approximate).length},days};
}
