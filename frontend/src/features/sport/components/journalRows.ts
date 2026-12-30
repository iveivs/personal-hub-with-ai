import {exerciseIdentity,type Exercise,type ExerciseSet} from '../model/workouts';

export function knownRange(values:readonly (number|null)[]){
 const known=values.filter((v):v is number=>v!==null);
 return {min:known.length?Math.min(...known):null,max:known.length?Math.max(...known):null,known:known.length,total:values.length};
}
export function journalRows(sets:readonly ExerciseSet[],catalogue:readonly Exercise[]){
 const groups=new Map<string,ExerciseSet[]>();
 for(const set of sets){
  const key=exerciseIdentity(set),group=groups.get(key);
  if(group)group.push(set);else groups.set(key,[set]);
 }
 return [...groups].map(([key,group])=>{
  const first=group[0];
  return {key,name:first.name,groups:catalogue.find(e=>e.id===first.exerciseId)?.groups??[],sets:group.length,reps:knownRange(group.map(s=>s.reps)),kg:knownRange(group.map(s=>s.kg))};
 });
}
export const numberLabel=(value:number)=>String(value).replace('.',',');
export function rangeLabel(range:ReturnType<typeof knownRange>,unit=''){
 if(range.min===null||range.max===null)return {visual:'—',spoken:'нет данных',partial:false};
 const min=numberLabel(range.min),max=numberLabel(range.max),partial=range.known<range.total;
 return {visual:(min===max?min:min+'–'+max)+unit+(partial?'*':''),spoken:(min===max?min:'от '+min+' до '+max)+unit+(partial?', известно '+range.known+' из '+range.total:''),partial};
}
