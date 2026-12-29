import { isDate,recentDays } from '../../../shared/lib/dates';
import {exerciseKey,exerciseIdentity,labels,findExercises,summarizeActivity,type ActivityType,type Exercise,type ExerciseDraft,type ExerciseSet,type Provenance} from '../../../../../shared/activity/model';
export {exerciseKey,exerciseIdentity,findExercises};export type {Exercise,ExerciseDraft,ExerciseSet,Provenance};
export const TYPES=['Силовая','Кардио','Растяжка','Другое','Игра на барабанах','Репетиция'] as const;
export type WorkoutType=typeof TYPES[number];
export interface WorkoutDraft {date:string;title:string;type:WorkoutType;minutes:number|null;kcal:number|null;bpm:number|null;notes:string;sets:ExerciseSet[];time?:string|null;timezone?:string|null;muscleGroups?:string[]|null;distanceKm?:number|null;provenance?:Provenance|null}
export interface Workout extends WorkoutDraft {id:string;source:'manual'|'apple_health';externalId:string|null}
export interface SportData {entries:Workout[];trash:Workout[];exercises?:Exercise[];exerciseTrash?:Exercise[]}
export const codeOf=(type:WorkoutType)=>Object.entries(labels).find(([,label])=>label===type)![0] as ActivityType;
export const activityStats=(entries:readonly Workout[],range:{from:string|null;to:string|null})=>summarizeActivity(entries.map(w=>({...w,type:codeOf(w.type)})),range);
export type ExerciseAction={kind:'exerciseCreate';data:ExerciseDraft}|{kind:'exerciseEdit';id:string;version:number;data:ExerciseDraft}|{kind:'exerciseTrash'|'exerciseRestore';id:string;version:number};
export function changeExercise(data:SportData,a:ExerciseAction):SportData{
 const live=data.exercises??[],trash=data.exerciseTrash??[];
 if(a.kind==='exerciseCreate'||a.kind==='exerciseEdit'){const id=a.kind==='exerciseCreate'?crypto.randomUUID():a.id,old=live.find(e=>e.id===id);if(!a.data.name.trim()||a.kind==='exerciseEdit'&&old?.version!==a.version||live.some(e=>e.id!==id&&exerciseKey(e.name)===exerciseKey(a.data.name)))throw Error('Неоднозначное или повторное упражнение.');return {...data,exercises:[...live.filter(e=>e.id!==id),{...a.data,id,version:(old?.version??0)+1,deletedAt:null}]};}
 const old=(a.kind==='exerciseTrash'?live:trash).find(e=>e.id===a.id);if(!old||old.version!==a.version||a.kind==='exerciseRestore'&&live.some(e=>exerciseKey(e.name)===exerciseKey(old.name)))throw Error('Конфликт справочника.');const next={...old,version:old.version+1,deletedAt:a.kind==='exerciseTrash'?Date.now():null};return a.kind==='exerciseTrash'?{...data,exercises:live.filter(e=>e.id!==a.id),exerciseTrash:[...trash,next]}:{...data,exerciseTrash:trash.filter(e=>e.id!==a.id),exercises:[...live,next]};
}
export const emptySport=():SportData=>({entries:[],trash:[]});
function amount(v:unknown,max:number,integer=false):boolean{return v===null||(typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=max&&(!integer||Number.isInteger(v)));}
function isSet(v:unknown):v is ExerciseSet{
 if(!v||typeof v!=='object')return false;
 const s=v as Record<string,unknown>;
 return typeof s.id==='string'&&!!s.id&&typeof s.name==='string'&&!!s.name.trim()&&s.name.length<=120&&amount(s.kg,10000)&&amount(s.reps,10000,true)&&amount(s.minutes,1440)&&(s.exerciseId===undefined||s.exerciseId===null||typeof s.exerciseId==='string');
}
function isWorkout(v:unknown):v is Workout{
 if(!v||typeof v!=='object')return false;
 const w=v as Record<string,unknown>;
 return typeof w.id==='string'&&!!w.id&&typeof w.date==='string'&&isDate(w.date)&&typeof w.title==='string'&&!!w.title.trim()&&w.title.length<=120&&TYPES.some(t=>t===w.type)&&amount(w.minutes,1440)&&amount(w.kcal,100000)&&amount(w.bpm,300,true)&&(w.bpm===null||Number(w.bpm)>0)&&typeof w.notes==='string'&&Array.isArray(w.sets)&&w.sets.length<=500&&w.sets.every(isSet)&&new Set(w.sets.map(s=>s.id)).size===w.sets.length&&((w.source==='manual'&&w.externalId===null)||(w.source==='apple_health'&&typeof w.externalId==='string'&&!!w.externalId));
}
export function isSportData(v:unknown):v is SportData{
 if(!v||typeof v!=='object'||!('entries' in v)||!('trash' in v)||!Array.isArray(v.entries)||!Array.isArray(v.trash))return false;
 const all:unknown[]=[...v.entries,...v.trash];
 if(!all.every(isWorkout))return false;
 const ids=all.filter(w=>w.externalId!==null).map(w=>w.externalId);
 return new Set(all.map(w=>w.id)).size===all.length&&new Set(ids).size===ids.length;
}
export function saveWorkout(data:SportData,draft:WorkoutDraft,id:string):SportData{
 const previous=data.entries.find(w=>w.id===id);
 const entry:Workout={...draft,id,title:draft.title.trim(),notes:draft.notes.trim(),sets:draft.sets.map(s=>({...s,name:s.name.trim()})),source:previous?.source??'manual',externalId:previous?.externalId??null};
 if(!isWorkout(entry)||data.trash.some(w=>w.id===id))throw new Error('Проверь дату, название и параметры подходов.');
 return {...data,entries:[...data.entries.filter(w=>w.id!==id),entry]};
}
export function trashWorkout(data:SportData,id:string):SportData{const w=data.entries.find(w=>w.id===id);return w?{...data,entries:data.entries.filter(w=>w.id!==id),trash:[...data.trash,w]}:data;}
export function restoreWorkout(data:SportData,id:string):SportData{const w=data.trash.find(w=>w.id===id);if(!w)throw new Error('Invalid restore');return {...data,entries:[...data.entries,w],trash:data.trash.filter(w=>w.id!==id)};}
export const knownVolume=(sets:readonly ExerciseSet[])=>sets.some(s=>s.kg!==null&&s.reps!==null)?volume(sets):null;
export const volume=(sets:readonly ExerciseSet[])=>sets.reduce((sum,s)=>sum+(s.kg!==null&&s.reps!==null?s.kg*s.reps:0),0);
export function stats(entries:readonly Workout[],day:string,count=7){
 const days=recentDays(day,count),list=entries.filter(w=>days.includes(w.date)),timed=list.filter(w=>w.minutes!==null);
 return {count:list.length,minutes:timed.length?timed.reduce((sum,w)=>sum+(w.minutes??0),0):null,timed:timed.length,sets:list.reduce((sum,w)=>sum+w.sets.length,0)};
}
export function exerciseHistory(entries:readonly Workout[],name:string,catalogue:readonly Exercise[]=[]){const matches=findExercises(catalogue,name),key=name.startsWith('id:')||name.startsWith('legacy:')?name:matches.length===1?'id:'+matches[0].id:'legacy:'+exerciseKey(name);return matches.length>1&&!name.startsWith('id:')?[]:entries.flatMap(w=>{const sets=w.sets.filter(s=>exerciseIdentity(s)===key);return sets.length?[{id:w.id,date:w.date,sets}]:[];}).sort((a,b)=>b.date.localeCompare(a.date));}
export function parseAmount(value:string):number|null{const s=value.trim().replace(',','.');if(!s)return null;if(!/^\d+(?:\.\d+)?$/.test(s)||!Number.isFinite(Number(s)))throw new Error('Введи неотрицательное число.');return Number(s);}
