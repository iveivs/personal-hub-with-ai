import {addDays,instant,occurrences,type Series,validDay,wallAt} from '../calendar/model';
import {advance,moscowDay,occurrence,type Importance,type Repeat} from './model';
export const zone='Europe/Moscow';
export type BriefMode='dashboard'|'morning'|'evening'|'weekly';
export type BriefRequest={mode:BriefMode;anchor:string;from:string;to:string;context?:string;energy?:'low'|'mid'|'high';maxMinutes?:number;windowStart?:string;windowEnd?:string};
export type BriefTask={id:string;title:string;status:string;due:string|null;focus:string|null;urgent:boolean;importance:Importance;deferUntil:string|null;waitingReview:string|null;waitingFor:string;waitingResult:string;timeEstimate:string|null;energy:string|null;context:string|null;projectId:string|null;createdAt:number;doneAt:number|null;deletedAt:number|null;repeat:Repeat|null;reserved:boolean};
export type BriefProject={id:string;title:string;status:string};
export type Free={start:number;end:number};
export type DaySchedule={day:string;free:Free[];busy:{title:string;start:number;end:number;taskId:string|null}[]};
export type Suggestion={id:string;title:string;day:string;minutes:number|null;reason:string;slot:Free|null;uncertain:boolean;due:string|null;focus:string|null};
export type BriefResult=ReturnType<typeof buildBrief>;
export const active=(t:BriefTask)=>t.deletedAt===null&&['inbox','next','waiting','calendar'].includes(t.status);
export const completed=(t:BriefTask)=>t.doneAt!==null&&t.status==='done';
const dayMs=86400000;
export function validBrief(q:BriefRequest){
 return [q.anchor,q.from,q.to].every(d=>validDay(d)&&d>='1970-01-01'&&d<='2099-12-31')&&q.from<=q.to&&Date.parse(q.to)-Date.parse(q.from)<=365*dayMs&&(q.windowStart===undefined) === (q.windowEnd===undefined)&&(!q.windowStart||(/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(q.windowStart)&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(q.windowEnd!)&&q.windowStart<q.windowEnd!));
}
export function briefRange(q:BriefRequest){
 if(q.mode==='dashboard')return {from:q.anchor,to:q.anchor};
 if(q.mode==='evening'){const d=addDays(q.anchor,1);return {from:d,to:d};}
 if(q.mode==='weekly'){
  const weekday=new Date(q.anchor+'T12:00Z').getUTCDay(),monday=addDays(q.anchor,7-(weekday+6)%7);
  return {from:monday,to:addDays(monday,6)};
 }
 return {from:q.anchor,to:q.anchor};
}
export function schedules(series:Series[],from:string,to:string):DaySchedule[]{
 const first=addDays(from,-2),last=addDays(to,2);
 const all=series.flatMap(s=>occurrences(s,first,last,zone));
 const days:DaySchedule[]=[];
 for(let day=from;day<=to;day=addDays(day,1)){
  const start=instant(day+'T00:00',zone),end=instant(addDays(day,1)+'T00:00',zone);
  const busy=all.map(o=>({title:o.fields.title,start:Math.max(start,o.fields.allDay?instant(o.startDay+'T00:00',zone):o.startMs!),end:Math.min(end,o.fields.allDay?instant(addDays(o.endDay,1)+'T00:00',zone):o.endMs!),taskId:o.taskLink?.taskId??null})).filter(x=>x.start<x.end).sort((a,b)=>a.start-b.start||a.end-b.end);
  const free:Free[]=[];let cursor=start;
  for(const b of busy){if(b.start>cursor)free.push({start:cursor,end:b.start});cursor=Math.max(cursor,b.end);}
  if(cursor<end)free.push({start:cursor,end});
  days.push({day,busy,free});
 }
 return days;
}
const priorities={high:0,normal:1,low:2};
const rank={low:0,mid:1,high:2};
const repeatReady=(t:BriefTask,day:string,now:number)=>!t.repeat||occurrence(t.repeat,advance(t.repeat,moscowDay(now),now).repeat.index)<=day;
const order=(a:BriefTask,b:BriefTask,day:string)=>Number(!(a.due&&a.due<=day))-Number(!(b.due&&b.due<=day))||Number(a.focus!==day)-Number(b.focus!==day)||Number(b.urgent)-Number(a.urgent)||priorities[a.importance]-priorities[b.importance]||(a.due??'9999').localeCompare(b.due??'9999')||a.createdAt-b.createdAt||a.id.localeCompare(b.id);
export function buildBrief(tasks:BriefTask[],projects:BriefProject[],q:BriefRequest,at:number,schedule:DaySchedule[]|null,scheduleComplete=schedule!==null){
 const today=moscowDay(at),live=tasks.filter(t=>t.deletedAt===null),open=live.filter(active),overdue=open.filter(t=>!!t.due&&t.due<today),waiting=open.filter(t=>t.status==='waiting'),inbox=open.filter(t=>t.status==='inbox'),ideas=live.filter(t=>t.status==='someday');
 const history=tasks.filter(completed).map(t=>({...t,day:moscowDay(t.doneAt!)})).filter(t=>t.day>=q.from&&t.day<=q.to&&t.day<=today);
 const length=Math.floor((Date.parse(q.to)-Date.parse(q.from))/dayMs)+1,step=length<=31?1:length<=92?7:30;
 const trend:{from:string;to:string;count:number|null}[]=[];
 for(let from=q.from;from<=q.to;from=addDays(from,step)){
  const end=addDays(from,step-1),to=end<q.to?end:q.to;
  // No event log for reopened/hard historical states. Absence of retained facts is not proof of no historical activity.
  const count=history.filter(t=>t.day>=from&&t.day<=to).length;trend.push({from,to,count:from>today||count===0?null:count});
 }
 const projectProgress=projects.filter(p=>p.status==='active').map(p=>{
  const steps=live.filter(t=>t.projectId===p.id&&t.status!=='reference'),next=steps.filter(t=>t.status==='next'&&(!t.deferUntil||t.deferUntil<=today)&&repeatReady(t,today,at)).sort((a,b)=>order(a,b,today))[0];
  return {id:p.id,title:p.title,done:steps.filter(completed).length,total:steps.length,next:next?{id:next.id,title:next.title}:null};
 });
 const range=briefRange(q),proposals:Suggestion[]=[],used=new Set<string>();
 const reasons=(t:BriefTask,day:string)=>[t.due&&t.due<=day?'Срок '+t.due:'',t.focus===day?'Фокус дня':'',t.urgent?'Срочно':'',t.importance==='high'?'Высокая важность':'',t.context?'Контекст '+t.context:''].filter(Boolean).join(' · ')||'Следующее действие';
 if(q.mode!=='dashboard')for(let day=range.from;day<=range.to;day=addDays(day,1)){
  if(day<today)continue;
  const intervals=(schedule?.find(s=>s.day===day)?.free??[]).map(x=>({...x})); 
  const window=q.windowStart&&q.windowEnd?{start:instant(day+'T'+q.windowStart,zone),end:instant(day+'T'+q.windowEnd,zone)}:null;
  const candidates=open.filter(t=>!used.has(t.id)&&!t.reserved&&['next','calendar'].includes(t.status)&&(!t.deferUntil||t.deferUntil<=day)&&repeatReady(t,day,at)&&(t.status!=='calendar'||t.due===day)&&(t.focus===null||t.focus<=day||!!t.due&&t.due<=day)&&(!q.context||!t.context||t.context===q.context||t.context==='@везде')&&(!q.energy||!t.energy||rank[t.energy as keyof typeof rank]<=rank[q.energy])&&(!q.maxMinutes||!t.timeEstimate||Number(t.timeEstimate)<=q.maxMinutes)).sort((a,b)=>order(a,b,day));
  for(const t of candidates.slice(0,5)){
   const minutes=t.timeEstimate&&t.timeEstimate!=='60'?Number(t.timeEstimate):null;
   const uncertain=!minutes||!!q.context&&!t.context||!!q.energy&&!t.energy;
   let slot:Free|null=null;
   if(window&&minutes&&!uncertain&&scheduleComplete){
    for(const interval of intervals){const start=Math.max(interval.start,window.start,Math.ceil(at/60000)*60000),end=start+minutes*60000;if(end<=Math.min(interval.end,window.end)){slot={start,end};interval.start=end;break;}}
   }
   used.add(t.id);proposals.push({id:t.id,title:t.title,day,minutes,reason:reasons(t,day),slot,uncertain,due:t.due,focus:t.focus});
  }
 }
 const short=(t:BriefTask)=>({id:t.id,title:t.title,status:t.status,due:t.due,focus:t.focus,waitingFor:t.waitingFor,waitingResult:t.waitingResult,waitingReview:t.waitingReview,deferUntil:t.deferUntil,reserved:t.reserved,doneAt:t.doneAt,deletedAt:t.deletedAt});
 const eveningDone=tasks.filter(completed).filter(t=>moscowDay(t.doneAt!)===q.anchor).map(short);
 const remaining=open.filter(t=>t.focus===q.anchor||!!t.due&&t.due<=q.anchor).map(short);
 return {asOf:at,today,period:{from:q.from,to:q.to},historyComplete:false,
  counts:{active:open.length,overdue:overdue.length,waiting:waiting.length,completed:history.length},
  active:open.map(short),overdue:overdue.map(short),waiting:waiting.map(short),inbox:inbox.map(short),ideas:ideas.map(short),
  completed:history.map(t=>({...short(t),day:t.day})),trend,projects:projectProgress,
  mode:q.mode,anchor:q.anchor,range,scheduleComplete,schedule:scheduleComplete?schedule??[]:(schedule??[]).map(d=>({...d,free:[]})),
  proposals,eveningDone,remaining,
  warnings:open.filter(t=>t.deferUntil&&t.due&&t.deferUntil>t.due).map(t=>({id:t.id,title:t.title,due:t.due,deferUntil:t.deferUntil}))};
}
export const slotText=(s:Free)=>{const a=wallAt(s.start,zone),b=wallAt(s.end,zone);return a.slice(11)+'–'+(b.slice(0,10)>a.slice(0,10)&&b.slice(11)==='00:00'?'24:00':b.slice(11));};
