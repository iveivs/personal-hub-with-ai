import {DEFAULT_SLEEP_ZONE,validDay,validZone,wallAt,wallInstant,overlaps,duplicateDuration,sleepMinutes,summarizeSleep,periodRange,type SleepPeriod,type DayRating,type SleepGoal,type Rating,type SleepType} from '../../../../../shared/sleep/model';
export {DEFAULT_SLEEP_ZONE,overlaps,sleepMinutes,summarizeSleep,periodRange};
export type {Rating,SleepType,DayRating,SleepGoal};
export const SLEEP_TYPES=[{value:'night',label:'Основной'},{value:'nap',label:'Досып'},{value:'day',label:'Дневной'}] as const;
export interface SleepDraft {type:SleepType;start:string|null;end:string|null;day?:string;timezone?:string;durationMinutes?:number|null;awakeMinutes?:number|null;approximate?:boolean;quality:Rating|null;notes:string}
export type SleepEntry=SleepPeriod;
export interface SleepData {entries:SleepEntry[];trash:SleepEntry[];ratings?:DayRating[];goal?:SleepGoal}
export const emptySleep=():SleepData=>({entries:[],trash:[],ratings:[],goal:{minutes:null,version:null}});
export function isRating(v:unknown):v is Rating{return typeof v==='number'&&Number.isInteger(v)&&v>=1&&v<=5;}
const integer=(v:unknown)=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
export function isDayRating(v:unknown):v is DayRating{
 if(!v||typeof v!=='object')return false;const r=v as DayRating;
 return validDay(r.day)&&(r.rating===null||isRating(r.rating))&&(r.version===null||integer(r.version));
}
export function isGoal(v:unknown):v is SleepGoal{
 if(!v||typeof v!=='object')return false;const g=v as SleepGoal;
 return (g.minutes===null||integer(g.minutes)&&g.minutes>=1&&g.minutes<=1440)&&(g.version===null||integer(g.version));
}
export function normalizeEntry(value:unknown):SleepEntry|null{
 if(!value||typeof value!=='object')return null;
 const s=value as Record<string,unknown>,timezone=s.timezone===undefined?Intl.DateTimeFormat().resolvedOptions().timeZone:s.timezone;
 if(typeof s.id!=='string'||!s.id||!SLEEP_TYPES.some(t=>t.value===s.type)||!validDay(s.day)||!validZone(timezone)||typeof s.notes!=='string'||!(s.quality===null||isRating(s.quality)))return null;
 const durationMinutes=s.durationMinutes??null,awakeMinutes=s.awakeMinutes??null,approximate=s.approximate??false;
 if(typeof approximate!=='boolean'||!(awakeMinutes===null||integer(awakeMinutes)))return null;
 const wall=(v:unknown)=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v)&&validDay(v.slice(0,10));
 const known=typeof s.startMs==='number'&&Number.isFinite(s.startMs)&&typeof s.endMs==='number'&&Number.isFinite(s.endMs)&&s.endMs>s.startMs;
 if(known){
  if(!wall(s.start)||!wall(s.end)||durationMinutes!==null)return null;
 }else if(s.startMs!==null||s.endMs!==null||s.start!==null||s.end!==null||!integer(durationMinutes)||Number(durationMinutes)<=0)return null;
 const out={...s,timezone,durationMinutes,awakeMinutes,approximate} as unknown as SleepEntry;
 return sleepMinutes(out)>0?out:null;
}
export function isSleepData(value:unknown):value is SleepData{
 if(!value||typeof value!=='object')return false;const v=value as SleepData;
 if(!Array.isArray(v.entries)||!Array.isArray(v.trash)||v.ratings!==undefined&&(!Array.isArray(v.ratings)||!v.ratings.every(isDayRating))||v.goal!==undefined&&!isGoal(v.goal))return false;
 const entries=v.entries.map(normalizeEntry),trash=v.trash.map(normalizeEntry);
 if(entries.some(s=>!s)||trash.some(s=>!s))return false;
 const live=entries as SleepEntry[],all=[...live,...trash] as SleepEntry[];
 if(new Set(all.map(s=>s.id)).size!==all.length)return false;
 const sorted=live.filter(s=>s.startMs!==null).sort((a,b)=>a.startMs!-b.startMs!);
 return sorted.every((s,i)=>i===0||!overlaps(s,sorted[i-1]));
}
export function normalizeData(data:SleepData):SleepData{
 const entries=data.entries.map(s=>normalizeEntry(s)!),trash=data.trash.map(s=>normalizeEntry(s)!);
 // Old preview data had per-period ratings and no zone; keep original instants/walls.
 const legacy=new Map<string,DayRating>();
 if(data.ratings===undefined)for(const e of entries)if(e.quality!==null)legacy.set(e.day,{day:e.day,rating:e.quality,version:null});
 return {entries,trash,ratings:data.ratings??[...legacy.values()],goal:data.goal??{minutes:null,version:null}};
}
export function makeSleepEntry(d:SleepDraft,id:string,previous?:SleepEntry):SleepEntry{
 const timezone=d.timezone??previous?.timezone??DEFAULT_SLEEP_ZONE,awakeMinutes=d.awakeMinutes??null,approximate=d.approximate??false;
 if(!validZone(timezone)||awakeMinutes!==null&&!integer(awakeMinutes))throw Error('Проверь часовой пояс и перерывы.');
 const common={id,type:d.type,timezone,awakeMinutes,approximate,quality:previous?.quality??d.quality,notes:d.notes.trim()};
 let e:SleepEntry;
 if(d.start!==null&&d.end!==null){
  const same=previous&&timezone===previous.timezone;
  const startMs=same&&d.start===previous.start?previous.startMs:wallInstant(d.start,timezone);
  const endMs=same&&d.end===previous.end?previous.endMs:wallInstant(d.end,timezone);
  if(startMs===null||endMs===null||endMs<=startMs)throw Error('Проверь границы сна. При неоднозначном времени укажи смещение UTC.');
  const start=wallAt(startMs,timezone),end=wallAt(endMs,timezone);
  e={...common,start,end,startMs,endMs,day:end.slice(0,10),durationMinutes:null};
 }else{
  if(d.start!==null||d.end!==null||!validDay(d.day)||!integer(d.durationMinutes)||Number(d.durationMinutes)<=0)throw Error('Укажи дату пробуждения и длительность.');
  e={...common,day:d.day,start:null,end:null,startMs:null,endMs:null,durationMinutes:d.durationMinutes!};
 }
 if(sleepMinutes(e)<=0)throw Error('Перерыв не может быть равен длительности сна или больше неё.');
 return e;
}
export function saveSleep(data:SleepData,draft:SleepDraft,id:string):SleepData{
 const d=normalizeData(data),entry=makeSleepEntry(draft,id,d.entries.find(s=>s.id===id));
 if(d.trash.some(s=>s.id===id)||d.entries.some(s=>s.id!==id&&(overlaps(s,entry)||duplicateDuration(s,entry))))throw Error('Пересечение или совпадающая запись сна.');
 return {...d,entries:[...d.entries.filter(s=>s.id!==id),entry]};
}
export function trashSleep(data:SleepData,id:string):SleepData{
 const d=normalizeData(data),entry=d.entries.find(s=>s.id===id);
 return entry?{...d,entries:d.entries.filter(s=>s.id!==id),trash:[...d.trash,entry]}:d;
}
export function restoreSleep(data:SleepData,id:string):SleepData{
 const d=normalizeData(data),entry=d.trash.find(s=>s.id===id);
 if(!entry||d.entries.some(s=>overlaps(s,entry)||duplicateDuration(s,entry)))throw Error('Нельзя восстановить пересекающуюся или совпадающую запись.');
 return {...d,entries:[...d.entries,entry],trash:d.trash.filter(s=>s.id!==id)};
}
export const sleepOf=(entries:readonly SleepEntry[],day:string)=>entries.filter(s=>s.day===day).sort((a,b)=>(a.startMs??Infinity)-(b.startMs??Infinity));
export const sleepTotal=(entries:readonly SleepEntry[],day:string)=>sleepOf(entries,day).reduce((sum,s)=>sum+sleepMinutes(s),0);
export const formatMinutes=(value:number)=>{const n=Math.round(Math.abs(value));return (value<0?'−':'')+Math.floor(n/60)+' ч '+String(n%60).padStart(2,'0')+' мин';};
export const moscowToday=()=>wallAt(Date.now(),DEFAULT_SLEEP_ZONE).slice(0,10);
export function sleepStats(entries:readonly SleepEntry[],today:string){
 const {summary}=summarizeSleep(entries,[],null,periodRange('rolling7',today));
 const range=periodRange('rolling7',today),nights=entries.filter(s=>s.type==='night'&&s.day>=range.from!&&s.day<=range.to!&&s.start!==null);
 const times=nights.map(s=>{const m=Number(s.start!.slice(11,13))*60+Number(s.start!.slice(14,16));return m<720?m+1440:m;});
 const bed=times.length?Math.round(times.reduce((a,b)=>a+b,0)/times.length)%1440:null;
 return {count:summary.count,average:summary.averageMinutes,bedtime:bed===null?null:String(Math.floor(bed/60)).padStart(2,'0')+':'+String(bed%60).padStart(2,'0')};
}
