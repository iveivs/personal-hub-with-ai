import {periodRange,type SleepRange} from '../sleep/model';
export {periodRange};
export type Range=SleepRange;
export const activityTypes=['strength','cardio','mobility','other','drums','rehearsal'] as const;
export type ActivityType=typeof activityTypes[number];
export const labels:Record<ActivityType,string>={strength:'Силовая',cardio:'Кардио',mobility:'Растяжка',other:'Другое',drums:'Игра на барабанах',rehearsal:'Репетиция'};
export const exerciseKey=(s:string)=>s.trim().replace(/\s+/gu,' ').normalize('NFC').toLocaleLowerCase('ru-RU');
export const metricKeys=['minutes','kcal','bpm','distanceKm'] as const;
export type Metric=typeof metricKeys[number];
export type Measurement={source:string;approximate:boolean;reason:string};
export type Provenance=Partial<Record<Metric,Measurement>>;
export interface ExerciseSet{id:string;name:string;kg:number|null;reps:number|null;minutes:number|null;exerciseId?:string|null}
export interface ExerciseDraft{name:string;aliases:string[];groups:string[]}
export interface Exercise extends ExerciseDraft{id:string;version:number;deletedAt:number|null}
export interface ActivityDraft{date:string;title:string;type:ActivityType;minutes:number|null;kcal:number|null;bpm:number|null;notes:string;sets:ExerciseSet[];time?:string|null;timezone?:string|null;muscleGroups?:string[]|null;distanceKm?:number|null;provenance?:Provenance|null}
export type Activity=ActivityDraft&{id:string};
export const isTraining=(type:ActivityType)=>type!=='drums'&&type!=='rehearsal';
export const exerciseIdentity=(s:ExerciseSet)=>s.exerciseId?'id:'+s.exerciseId:'legacy:'+exerciseKey(s.name);
export const findExercises=(items:readonly Exercise[],name:string)=>items.filter(e=>e.deletedAt===null&&[e.name,...e.aliases].some(n=>exerciseKey(n)===exerciseKey(name)));
export const distinct=(values:readonly string[])=>[...new Map(values.map(v=>[exerciseKey(v),v.trim()])).values()];
const sum=(values:(number|null|undefined)[])=>{const known=values.filter((v):v is number=>v!=null);return {value:known.length?known.reduce((a,b)=>a+b,0):null,known:known.length,total:values.length};};
const max=(values:(number|null)[])=>{const known=values.filter((v):v is number=>v!==null);return known.length?Math.max(...known):null};
export function summarizeActivity(entries:readonly Activity[],range:{from:string|null;to:string|null}){
 const rows=entries.filter(a=>(!range.from||a.date>=range.from)&&(!range.to||a.date<=range.to));
 const counts=(a:readonly Activity[])=>({count:a.length,minutes:sum(a.map(w=>w.minutes)).value,timed:a.filter(w=>w.minutes!==null).length});
 const groups=new Map<string,{key:string;name:string;count:number}>();
 const days=new Map<string,Activity[]>();
 for(const w of rows){
  if(w.type==='strength')for(const name of distinct(w.muscleGroups??[])){const key=exerciseKey(name),v=groups.get(key)??{key,name,count:0};v.count++;groups.set(key,v);}
  const day=days.get(w.date)??[];day.push(w);days.set(w.date,day);
 }
 const series=[...days].sort(([a],[b])=>a.localeCompare(b)).map(([day,items])=>{
  const exercises=new Map<string,ExerciseSet[]>();
  for(const w of items)for(const set of w.sets){const k=exerciseIdentity(set);const list=exercises.get(k)??[];list.push(set);exercises.set(k,list);}
  return {day,...counts(items),training:counts(items.filter(w=>isTraining(w.type))),other:counts(items.filter(w=>!isTraining(w.type))),exercises:[...exercises].map(([key,sets])=>({key,exerciseId:sets[0].exerciseId??null,name:sets[0].name,sets:sets.length,knownReps:sets.filter(s=>s.reps!==null).length,knownKg:sets.filter(s=>s.kg!==null).length,totalReps:sum(sets.map(s=>s.reps)).value,maxReps:max(sets.map(s=>s.reps)),maxKg:max(sets.map(s=>s.kg))}))};
 });
 return {summary:{...range,...counts(rows),days:days.size,training:counts(rows.filter(w=>isTraining(w.type))),other:counts(rows.filter(w=>!isTraining(w.type))),types:activityTypes.map(type=>({type,...counts(rows.filter(w=>w.type===type))})),groups:[...groups.values()].sort((a,b)=>a.key.localeCompare(b.key)),unknownStrengthGroups:rows.filter(w=>w.type==='strength'&&!w.muscleGroups?.length).length,approximateActivities:rows.filter(w=>Object.values(w.provenance??{}).some(p=>p.approximate)).length},days:series};
}
