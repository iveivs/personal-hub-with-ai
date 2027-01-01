// Shared deterministic domain for the protected server and isolated preview.
export type Frequency = 'none'|'daily'|'weekly'|'monthly'|'yearly';
export type Scope = 'one'|'future'|'series';
export interface EventFields { title:string; notes:string; allDay:boolean; start:string; end:string; timezone:string }
export interface Rule { frequency:Frequency; until:string|null; count:number|null }
export interface EventDraft extends EventFields { recurrence:Rule }
export interface Exception { ordinal:number; fields:EventFields|null; deleted:boolean }
export interface TyuttoriSource {kind:'tyuttori';workspaceId:string;id:string;sourceLessonId:string;studentId:string;studentName:string;startsAt:string;endsAt:string;updatedAt:string;timezone:string;lessonType:'regular'|'trial';status:'scheduled'|'completed'|'cancelled';location:string|null;seriesId:string|null;groupSessionId:string|null;doubleLessonId:string|null}
export interface TaskLink {taskId:string;taskVersion:number;startMs:number;endMs:number;timezone:string;taskDeleted:boolean;done:boolean}
export interface Series { taskLink?:TaskLink; source?:TyuttoriSource; id:string; createdAt:number; version:number; deletedAt:number|null; draft:EventDraft; exceptions:Exception[]; deletedTails:number[] }
export interface Occurrence { taskLink?:TaskLink; source?:TyuttoriSource; seriesId:string; ordinal:number; fields:EventFields; recurring:boolean; startDay:string; endDay:string; startMs:number|null; endMs:number|null }
export type Change = {kind:'edit';scope:Scope;ordinal:number;draft:EventDraft}|{kind:'trash'|'restore';scope:Scope;ordinal:number};
const DAY=86400000;
const frequencies=['none','daily','weekly','monthly','yearly'];
const keys=(v:unknown,expected:string[]):v is Record<string,unknown> => !!v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===expected.length&&expected.every(k=>Object.hasOwn(v,k));
export function validDay(v:unknown):v is string { if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v)||v.startsWith('0000'))return false; const ms=Date.parse(v+'T00:00:00Z');return Number.isFinite(ms)&&new Date(ms).toISOString().slice(0,10)===v; }
export function addDays(day:string,n:number){return new Date(Date.parse(day+'T00:00:00Z')+n*DAY).toISOString().slice(0,10);}
function difference(a:string,b:string){return (Date.parse(a+'T00:00:00Z')-Date.parse(b+'T00:00:00Z'))/DAY;}
const dayOf=(v:string)=>v.slice(0,10);
function validWall(v:unknown,allDay:boolean):v is string {
 return typeof v==='string'&&(allDay?validDay(v):/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/.test(v)&&validDay(dayOf(v)));
}
const formats=new Map<string,Intl.DateTimeFormat>();
function formatter(zone:string){let f=formats.get(zone);if(!f){f=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});if(formats.size>=64)formats.clear();formats.set(zone,f);}return f;}
export function validZone(v:unknown):v is string {if(typeof v!=='string'||!v||v.length>100||!/^[A-Za-z][A-Za-z0-9_+/-]*$/.test(v))return false;try{formatter(v);return true;}catch{return false;}}
export function wallAt(ms:number,zone:string){const parts=formatter(zone).formatToParts(new Date(ms));const get=(type:string)=>parts.find(p=>p.type===type)?.value??'';return get('year').padStart(4,'0')+'-'+get('month')+'-'+get('day')+'T'+get('hour')+':'+get('minute');}
// Ambiguous fall-back uses the earlier instant; gaps preserve minutes and move forward by the offset change.
export function instant(wall:string,zone:string):number {
 const target=Date.parse(wall+'Z');
 const offsets=new Set<number>();
 for(const t of [target-2*DAY,target,target+2*DAY])offsets.add(Date.parse(wallAt(t,zone)+'Z')-t);
 const candidates=[...offsets].map(o=>target-o).sort((a,b)=>a-b);
 const exact=candidates.find(t=>wallAt(t,zone)===wall);
 if(exact!==undefined)return exact;
 const later=candidates.filter(t=>wallAt(t,zone)>wall).sort((a,b)=>wallAt(a,zone).localeCompare(wallAt(b,zone)));
 if(later.length)return later[0];
 throw new Error('invalid_time');
}
const fieldsKeys=['title','notes','allDay','start','end','timezone'];
export function isFields(v:unknown):v is EventFields {
 if(!keys(v,fieldsKeys)||typeof v.title!=='string'||!v.title.trim()||v.title.length>250||typeof v.notes!=='string'||v.notes.length>10000||typeof v.allDay!=='boolean'||!validWall(v.start,v.allDay)||!validWall(v.end,v.allDay)||!validZone(v.timezone))return false;
 if(v.end<v.start||difference(dayOf(v.end),dayOf(v.start))>366)return false;
 try{return v.allDay|| (v.end>v.start&&instant(v.end,v.timezone)>instant(v.start,v.timezone));}catch{return false;}
}
export function eventFields(d:EventDraft):EventFields {const {recurrence:_,...fields}=d;return fields;}
export function isDraft(v:unknown):v is EventDraft {
 if(!keys(v,[...fieldsKeys,'recurrence']))return false;
 const {recurrence:r,...fields}=v;
 if(!isFields(fields)||!keys(r,['frequency','until','count'])||typeof r.frequency!=='string'||!frequencies.includes(r.frequency))return false;
 if(r.until!==null&&(!validDay(r.until)||r.until<dayOf(fields.start)))return false;
 if(r.count!==null&&(typeof r.count!=='number'||!Number.isSafeInteger(r.count)||r.count<1||r.count>3660000))return false;
 return !(r.until!==null&&r.count!==null)&& (r.frequency!=='none'||(r.until===null&&r.count===null));
}
const natural=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
function isTyuttoriSource(v:unknown):v is TyuttoriSource{
 if(!keys(v,['kind','workspaceId','id','sourceLessonId','studentId','studentName','startsAt','endsAt','updatedAt','timezone','lessonType','status','location','seriesId','groupSessionId','doubleLessonId'])||v.kind!=='tyuttori')return false;
 const strings=['workspaceId','id','sourceLessonId','studentId','studentName'];
 const times=['startsAt','endsAt','updatedAt'];
 return strings.every(k=>typeof v[k]==='string'&&!!v[k])&&times.every(k=>typeof v[k]==='string'&&Number.isFinite(Date.parse(v[k])))&&Date.parse(v.startsAt as string)<Date.parse(v.endsAt as string)&&validZone(v.timezone)&&['regular','trial'].includes(v.lessonType as string)&&['scheduled','completed','cancelled'].includes(v.status as string)&&['location','seriesId','groupSessionId','doubleLessonId'].every(k=>v[k]===null||typeof v[k]==='string');
}
export function isSeries(v:unknown):v is Series {
 const source=v&&typeof v==='object'&&'source' in v?v.source:undefined;
 const taskLink=v&&typeof v==='object'&&'taskLink' in v?v.taskLink:undefined;
 if(source!==undefined&&!isTyuttoriSource(source))return false;
 if(taskLink!==undefined&&(!keys(taskLink,['taskId','taskVersion','startMs','endMs','timezone','taskDeleted','done'])||typeof taskLink.taskId!=='string'||!natural(taskLink.taskVersion)||!natural(taskLink.startMs)||!natural(taskLink.endMs)||taskLink.startMs>=taskLink.endMs||!validZone(taskLink.timezone)||typeof taskLink.taskDeleted!=='boolean'||typeof taskLink.done!=='boolean'||source!==undefined))return false;
 return keys(v,['id','createdAt','version','deletedAt','draft','exceptions','deletedTails',...(source===undefined?[]:['source']),...(taskLink===undefined?[]:['taskLink'])])&&typeof v.id==='string'&&v.id.length>0&&v.id.length<=100&&natural(v.createdAt)&&natural(v.version)&&(v.deletedAt===null||natural(v.deletedAt))&&isDraft(v.draft)&&Array.isArray(v.deletedTails)&&v.deletedTails.every(natural)&&new Set(v.deletedTails).size===v.deletedTails.length&&Array.isArray(v.exceptions)&&v.exceptions.every(e=>keys(e,['ordinal','fields','deleted'])&&natural(e.ordinal)&&(e.fields===null||isFields(e.fields))&&typeof e.deleted==='boolean')&&new Set(v.exceptions.map(e=>e.ordinal)).size===v.exceptions.length;
}
export function isSeriesList(v:unknown):v is Series[]{return Array.isArray(v)&&v.every(isSeries)&&new Set(v.map(s=>s.id)).size===v.length;}
const ordinalDate=(anchor:string,frequency:Frequency,slot:number):string|null=>{
 if(frequency==='none'&&slot!==0)return null;
 if(frequency==='none'||frequency==='daily'||frequency==='weekly'){
  const ms=Date.parse(anchor+'T00:00:00Z')+slot*(frequency==='weekly'?7:1)*DAY;
  if(!Number.isFinite(ms)||ms>Date.parse('9999-12-31T00:00:00Z'))return null;
  return new Date(ms).toISOString().slice(0,10);
 }
 const [y,m,d]=anchor.split('-').map(Number);
 const month=y*12+(m-1)+slot*(frequency==='yearly'?12:1),year=Math.floor(month/12);
 if(year>9999)return null;
 const result=String(year).padStart(4,'0')+'-'+String(month%12+1).padStart(2,'0')+'-'+String(d).padStart(2,'0');
 return validDay(result)?result:null;
};
function maxSlots(anchor:string,f:Frequency){const [y,m]=anchor.split('-').map(Number);return f==='none'?1:f==='monthly'?(10000-y)*12-m+1:f==='yearly'?10000-y:Math.floor(difference('9999-12-31',anchor)/(f==='weekly'?7:1))+1;}
function approxSlot(anchor:string,day:string,f:Frequency){
 const [y,m]=anchor.split('-').map(Number),[dy,dm]=day.split('-').map(Number);
 return Math.max(0,f==='daily'?difference(day,anchor):f==='weekly'?Math.floor(difference(day,anchor)/7):f==='monthly'?(dy-y)*12+dm-m:f==='yearly'?dy-y:0);
}
function countBefore(anchor:string,f:Frequency,slot:number){
 if(f==='none'||f==='daily'||f==='weekly')return slot;
 let count=0;for(let i=0;i<slot;i++)if(ordinalDate(anchor,f,i))count++;return count;
}
export function dateOf(draft:EventDraft,ordinal:number):string|null {
 if(!natural(ordinal)||draft.recurrence.count!==null&&ordinal>=draft.recurrence.count)return null;
 const anchor=dayOf(draft.start),{frequency,until}=draft.recurrence;
 let day:string|null=null;
 if(frequency==='daily'||frequency==='weekly'||frequency==='none')day=ordinalDate(anchor,frequency,ordinal);
 else {let n=0;for(let slot=0,max=maxSlots(anchor,frequency);slot<max;slot++){const candidate=ordinalDate(anchor,frequency,slot);if(candidate&&n++===ordinal){day=candidate;break;}}}
 return day&&(!until||day<=until)?day:null;
}
export function fieldsAt(draft:EventDraft,ordinal:number):EventFields|null {
 const day=dateOf(draft,ordinal);return day?shiftFields(draft,day):null;
}
function shiftFields(d:EventDraft,day:string):EventFields|null {
 const fields=eventFields(d),endDay=addDays(day,difference(dayOf(d.end),dayOf(d.start)));
 if(!validDay(endDay))return null;
 return {...fields,start:day+d.start.slice(10),end:endDay+d.end.slice(10)};
}
function tailBlocks(s:Series,ordinal:number){return s.deletedTails.some(index=>ordinal>=index);}
export function activeFields(s:Series,ordinal:number):EventFields|null {
 if(s.deletedAt!==null||tailBlocks(s,ordinal))return null;
 const base=fieldsAt(s.draft,ordinal);if(!base)return null;
 const exception=s.exceptions.find(e=>e.ordinal===ordinal);
 return exception?.deleted?null:exception?.fields??base;
}
function projected(s:Series,ordinal:number,fields:EventFields,zone:string):Occurrence|null{
 if(fields.allDay)return {seriesId:s.id,ordinal,fields,recurring:s.draft.recurrence.frequency!=='none',startDay:fields.start,endDay:fields.end,startMs:null,endMs:null};
 const startMs=instant(fields.start,fields.timezone),endMs=instant(fields.end,fields.timezone);
 // A gap can collapse two different wall times. Preserve intended wall duration in that occurrence.
 const finish=endMs>startMs?endMs:startMs+Date.parse(fields.end+'Z')-Date.parse(fields.start+'Z');
 return {seriesId:s.id,ordinal,fields,recurring:s.draft.recurrence.frequency!=='none',startDay:dayOf(wallAt(startMs,zone)),endDay:dayOf(wallAt(finish-1,zone)),startMs,endMs:finish};
}
export function occurrences(s:Series,from:string,to:string,zone:string):Occurrence[]{
 if(s.deletedAt!==null)return [];
 if(s.taskLink){
  const taskLink=s.taskLink,{startMs,endMs}=taskLink,startDay=dayOf(wallAt(startMs,zone)),endDay=dayOf(wallAt(endMs-1,zone));
  return startDay<=to&&endDay>=from?[{seriesId:s.id,ordinal:0,fields:eventFields(s.draft),recurring:false,startDay,endDay,startMs,endMs,taskLink}]:[];
 }
 if(s.source){
  const source=s.source;if(source.status==='cancelled')return [];
  const startMs=Date.parse(source.startsAt),endMs=Date.parse(source.endsAt),startDay=dayOf(wallAt(startMs,zone)),endDay=dayOf(wallAt(endMs-1,zone));
  return startDay<=to&&endDay>=from?[{seriesId:s.id,ordinal:0,fields:eventFields(s.draft),recurring:false,startDay,endDay,startMs,endMs,source}]:[];
 }
 const d=s.draft,anchor=dayOf(d.start),f=d.recurrence.frequency;
 const duration=difference(dayOf(d.end),anchor);
 const min=difference(from,'0001-01-01')<duration+2?'0001-01-01':addDays(from,-duration-2),max=difference('9999-12-31',to)<2?'9999-12-31':addDays(to,2);
 const start=Math.max(0,approxSlot(anchor,min,f)-1),stop=Math.min(maxSlots(anchor,f),approxSlot(anchor,max,f)+2);
 const overrides=new Map(s.exceptions.map(e=>[e.ordinal,e]));
 const result:Occurrence[]=[];
 const within=(ordinal:number,fields:EventFields)=>{const item=projected(s,ordinal,fields,zone);if(item&&item.startDay<=to&&item.endDay>=from)result.push(item);};
 let ordinal=countBefore(anchor,f,start);
 for(let slot=start;slot<stop;slot++){
  const day=ordinalDate(anchor,f,slot);if(!day)continue;
  const index=ordinal++;
  if(d.recurrence.count!==null&&index>=d.recurrence.count||d.recurrence.until&&day>d.recurrence.until||tailBlocks(s,index))break;
  if(overrides.has(index))continue;
  const fields=shiftFields(d,day);if(fields)within(index,fields);
 }
 // Moved exceptions may enter the range from outside the nominal range.
 for(const e of s.exceptions){if(e.deleted||tailBlocks(s,e.ordinal))continue;const fields=e.fields??fieldsAt(d,e.ordinal);if(fields&&dateOf(d,e.ordinal))within(e.ordinal,fields);}
 return result.sort((a,b)=>Number(b.fields.allDay)-Number(a.fields.allDay)||(a.startMs??0)-(b.startMs??0)||a.fields.title.localeCompare(b.fields.title));
}
function canonicalDraft(d:EventDraft):EventDraft{
 return {title:d.title.trim(),notes:d.notes.trim(),allDay:d.allDay,start:d.start,end:d.end,timezone:d.timezone,recurrence:{frequency:d.recurrence.frequency,until:d.recurrence.until,count:d.recurrence.count}};
}
export function makeSeries(id:string,draft:EventDraft,now:number):Series {
 if(!isDraft(draft))throw new Error('invalid_event');
 return {id,draft:canonicalDraft(draft),createdAt:now,version:now,deletedAt:null,deletedTails:[],exceptions:[]};
}
export function remainingDraft(s:Series,ordinal:number):EventDraft {
 const fields=activeFields(s,ordinal);if(!fields)throw new Error('not_found');
 const rule=s.draft.recurrence;
 return {...fields,recurrence:{...rule,count:rule.count===null?null:Math.max(1,rule.count-ordinal),until:rule.until&&rule.until<dayOf(fields.start)?dayOf(fields.start):rule.until}};
}
// Atomic mutation plan: split produces two rows, existing row checked by version.
export function changeSeries(s:Series,change:Change,now:number,newId:string):{current:Series;next?:Series} {
 if(s.source||s.taskLink)throw new Error('read_only');
 const {scope,ordinal,kind}=change;
 if(!natural(ordinal)||!['one','future','series'].includes(scope))throw new Error('invalid_event');
 const current:Series={...s,version:Math.max(now,s.version+1),exceptions:[...s.exceptions]};
 const setException=(e:Exception)=>{current.exceptions=current.exceptions.filter(x=>x.ordinal!==e.ordinal).concat(e);};
 if(kind==='restore'){
  if(scope==='series'&&s.deletedAt!==null){current.deletedAt=null;return {current};}
  if(s.deletedAt!==null)throw new Error('not_found');
  if(scope==='future'&&s.deletedTails.includes(ordinal)){current.deletedTails=s.deletedTails.filter(i=>i!==ordinal);return {current};}
  const e=s.exceptions.find(x=>x.ordinal===ordinal);
  if(scope==='one'&&e?.deleted){setException({...e,deleted:false});return {current};}
  throw new Error('not_found');
 }
 if(!activeFields(s,ordinal))throw new Error('not_found');
 if(kind==='trash'){
  if(scope==='series'||s.draft.recurrence.frequency==='none'){current.deletedAt=now;return {current};}
  if(scope==='future'){current.deletedTails=[...s.deletedTails,ordinal];return {current};}
  setException({ordinal,fields:s.exceptions.find(e=>e.ordinal===ordinal)?.fields??null,deleted:true});return {current};
 }
 if(kind!=='edit'||!isDraft(change.draft))throw new Error('invalid_event');
 if(scope==='one'&&s.draft.recurrence.frequency!=='none'){setException({ordinal,fields:eventFields(canonicalDraft(change.draft)),deleted:false});return {current};}
 if(scope==='series'||ordinal===0&&scope==='future'||s.draft.recurrence.frequency==='none'){
  current.draft=canonicalDraft(change.draft);
  if(scope==='future'||change.draft.recurrence.frequency==='none')current.exceptions=current.exceptions.filter(e=>e.ordinal!==0);
  return {current};
 }
 current.draft={...s.draft,recurrence:{...s.draft.recurrence,until:null,count:ordinal}};
 current.exceptions=s.exceptions.filter(e=>e.ordinal<ordinal);
 current.deletedTails=[];
 const next=makeSeries(newId,change.draft,now);
 next.exceptions=s.exceptions.filter(e=>e.ordinal>ordinal).map(e=>({...e,ordinal:e.ordinal-ordinal}));
 next.deletedTails=s.deletedTails.filter(i=>i>=ordinal).map(i=>i-ordinal);
 return {current,next};
}
