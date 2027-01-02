export type Importance='high'|'normal'|'low';
export type CheckItem={id:string;title:string;done:boolean};
export type RepeatRule={unit:'day'|'week'|'month';every:number;start:string};
export type Repeat=RepeatRule & {seriesId:string;index:number};
export type GtdMeta={importance:Importance;deferUntil:string|null;waitingResult:string;waitingReview:string|null;checklist:CheckItem[];repeat:Repeat|null;seriesId:string|null;completedOccurrence:boolean};
export type GtdPatch=Partial<Pick<GtdMeta,'importance'|'deferUntil'|'waitingResult'|'waitingReview'|'checklist'>>&{repeat?:RepeatRule|null};
export type History={first:string;last:string;count:number;outcome:'done'|'skipped';at:number;unit:RepeatRule['unit'];every:number;anchor:string};
export const defaultGtd=():GtdMeta=>({importance:'normal',deferUntil:null,waitingResult:'',waitingReview:null,checklist:[],repeat:null,seriesId:null,completedOccurrence:false});
export const moscowDay=(now=Date.now())=>new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Moscow',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(now));
const dayMs=86400000;
export function occurrence(r:RepeatRule,index:number):string{
 const d=new Date(r.start+'T00:00:00Z');
 if(r.unit==='month'){
  const day=d.getUTCDate();d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()+index*r.every);
  const last=new Date(d);last.setUTCMonth(last.getUTCMonth()+1,0);d.setUTCDate(Math.min(day,last.getUTCDate()));
 }else d.setTime(d.getTime()+index*r.every*(r.unit==='week'?7:1)*dayMs);
 return d.toISOString().slice(0,10);
}
// Rule periods are half-open [occurrence, next occurrence), in Moscow civil dates.
// Compute in constant time; skipped intervals are compressed into one exact range.
export function currentIndex(r:Repeat,today:string):number{
 if(today<r.start)return r.index;
 const d=new Date(today+'T00:00:00Z'),s=new Date(r.start+'T00:00:00Z');
 let n=r.unit==='month'?Math.floor(((d.getUTCFullYear()-s.getUTCFullYear())*12+d.getUTCMonth()-s.getUTCMonth())/r.every):Math.floor((d.getTime()-s.getTime())/(dayMs*r.every*(r.unit==='week'?7:1)));
 if(n>0&&occurrence(r,n)>today)n--;
 return Math.max(n,r.index);
}
export function advance(r:Repeat,today:string,now:number):{repeat:Repeat;missed:History|null}{
 const index=currentIndex(r,today);
 return {repeat:{...r,index},missed:index>r.index?{first:occurrence(r,r.index),last:occurrence(r,index-1),count:index-r.index,outcome:'skipped',at:now,unit:r.unit,every:r.every,anchor:r.start}:null};
}
export function planMeta(old:GtdMeta,patch:GtdPatch|undefined,complete:boolean,now:number,newSeriesId:string){
 const history: {seriesId:string;entry:History}[]=[];
 const {repeat:rule,...rest}=patch??{};
 const meta:GtdMeta={...old,...rest};
 if(old.repeat){
  const advanced=advance(old.repeat,moscowDay(now),now);
  meta.repeat=advanced.repeat;
  if(advanced.missed)history.push({seriesId:old.repeat.seriesId,entry:advanced.missed});
 }
 if(rule!==undefined){
  if(rule===null)meta.repeat=null;
  else if(!old.repeat||old.repeat.unit!==rule.unit||old.repeat.every!==rule.every||old.repeat.start!==rule.start){
   // New schedule, same series identity, past facts remain immutable.
   const seriesId=old.repeat?.seriesId??(!old.completedOccurrence?old.seriesId:null)??newSeriesId;
   meta.seriesId=seriesId;meta.completedOccurrence=false;meta.repeat={...rule,index:0,seriesId};
  }
 }
 let next:GtdMeta|null=null;
 if(complete&&meta.repeat){
  const r=meta.repeat,d=occurrence(r,r.index);
  history.push({seriesId:r.seriesId,entry:{first:d,last:d,count:1,outcome:'done',at:now,unit:r.unit,every:r.every,anchor:r.start}});
  next={...meta,repeat:{...r,index:r.index+1},checklist:meta.checklist.map(x=>({...x,done:false})),deferUntil:null,waitingReview:null};
  meta.repeat=null;meta.completedOccurrence=true;
 }
 return {meta,next,history};
}
export const isDeferred=(m:GtdMeta|undefined,today=moscowDay())=>!!m?.deferUntil&&m.deferUntil>today;
