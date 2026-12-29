import {useState,type FormEvent} from 'react';
import {Button} from '../../../shared/ui/Button';
import {useSport} from '../model/SportProvider';
import {TYPES,exerciseKey,findExercises,parseAmount,saveWorkout,type Workout,type WorkoutDraft,type WorkoutType,type Provenance} from '../model/workouts';
import {distinct,metricKeys,type Metric,type Measurement} from '../../../../../shared/activity/model';
import {wallAt} from '../../../../../shared/sleep/model';
import {ExerciseSets,type SetDraft} from './ExerciseSets';
import styles from '../../../shared/ui/Diary.module.css';
const fields=[{key:'minutes',label:'Продолжительность, мин'},{key:'kcal',label:'Активные калории, ккал'},{key:'bpm',label:'Средний пульс, уд/мин'},{key:'distanceKm',label:'Расстояние, км'}] as const;
function initial(day:string,w?:Workout){
 return {title:w?.title??'',date:w?.date??day,type:w?.type??'Силовая' as WorkoutType,minutes:w?.minutes?.toString()??'',kcal:w?.kcal?.toString()??'',bpm:w?.bpm?.toString()??'',distanceKm:w?.distanceKm?.toString()??'',time:w?.time??'',timezone:w?w.timezone??null:'Europe/Moscow',muscleGroups:w?.muscleGroups?.join(', ')??'',provenance:w?.provenance??{} as Provenance,notes:w?.notes??'',sets:w?.sets.map(s=>({id:s.id,name:s.name,kg:s.kg?.toString()??'',reps:s.reps?.toString()??'',minutes:s.minutes?.toString()??'',exerciseId:s.exerciseId}))??[] as SetDraft[]};
}
export function WorkoutForm({day,entry,onDone,onSaved}:{day:string;entry?:Workout;onDone?:()=>void;onSaved?:(date:string)=>void}){
 const state=useSport(),catalogue=state.data.exercises??[];const [expectedVersion]=useState(()=>entry?state.getVersion(entry.id):undefined);const [draft,setDraft]=useState(()=>initial(day,entry));const [error,setError]=useState('');
 const names=[...new Map([...catalogue.flatMap(e=>[e.name,...e.aliases]),...state.data.entries.flatMap(w=>w.sets.map(s=>s.name))].map(s=>[exerciseKey(s),s])).values()].sort((a,b)=>a.localeCompare(b,'ru'));
 function measure(k:Metric,patch:Partial<Measurement>){setDraft(d=>({...d,provenance:{...d.provenance,[k]:{source:d.provenance[k]?.source??'',approximate:d.provenance[k]?.approximate??false,reason:d.provenance[k]?.reason??'',...patch}}}));}
 async function submit(e:FormEvent){e.preventDefault();setError('');
 try{
 const groups=distinct(draft.muscleGroups.split(',').map(s=>s.trim()).filter(Boolean));
 if(draft.type==='Силовая'&&!groups.length&&(!entry||entry.muscleGroups?.length))throw Error('Укажи группу мышц для силовой тренировки.');
 const provenance:Provenance={};
 for(const k of metricKeys){const p=draft.provenance[k];if(!draft[k]||!p||!p.source.trim()&&!p.approximate&&!p.reason.trim())continue;if(!p.source.trim()||p.approximate&&!p.reason.trim())throw Error('Укажи источник и основание приблизительного измерения.');provenance[k]=p;}
 const sets=draft.sets.map(s=>{
  const previous=entry?.sets.find(x=>x.id===s.id),unchanged=previous&&exerciseKey(previous.name)===exerciseKey(s.name);
  const choices=findExercises(catalogue,s.name);if(!s.exerciseId&&!unchanged&&choices.length>1)throw Error('Уточни упражнение в справочнике: '+s.name);
  return {id:s.id,name:s.name,kg:parseAmount(s.kg),reps:parseAmount(s.reps),minutes:parseAmount(s.minutes),exerciseId:s.exerciseId??(unchanged?previous.exerciseId??null:choices.length===1?choices[0].id:null)};
 });
 const value:WorkoutDraft={title:draft.title,date:draft.date,type:draft.type,minutes:parseAmount(draft.minutes),kcal:parseAmount(draft.kcal),bpm:parseAmount(draft.bpm),distanceKm:parseAmount(draft.distanceKm),notes:draft.notes,time:draft.time||null,timezone:draft.timezone,muscleGroups:groups.length?groups:null,provenance:Object.keys(provenance).length?provenance:null,sets};
 if(value.time&&value.timezone===null&&(!entry||entry.date!==value.date||entry.time!==value.time))throw Error('Укажи часовой пояс.');
 const removed=entry?.sets.filter(s=>!sets.some(t=>t.id===s.id))??[],moved=entry&&(entry.date!==value.date||(entry.time??null)!==value.time||(entry.timezone??null)!==value.timezone);
 if(entry&&(moved||removed.length)&&!window.confirm((moved?'Перенести '+entry.title+' из '+entry.date+' '+(entry.time??'')+' '+(entry.timezone??'')+' в '+value.date+' '+(value.time??'')+' '+(value.timezone??'')+'? ':'')+(removed.length?'Удалить подходы: '+removed.map(s=>s.name).join(', ')+'?':'')))return;
 const id=entry?.id??crypto.randomUUID();saveWorkout(state.data,value,id);if(await state.save(value,entry?.id,expectedVersion)){if(entry)onDone?.();else setDraft(initial(day));onSaved?.(value.date);}
 }catch(e){setError(e instanceof Error?e.message:'Проверь данные.');}}
 return <form className={styles.form} onSubmit={submit}>
 <label className={styles.field}>Название активности<input aria-label="Название тренировки" required maxLength={120} value={draft.title} onChange={e=>setDraft({...draft,title:e.target.value})}/></label>
 <div className={styles.fields}><label className={styles.field}>Дата<input required type="date" max={wallAt(Date.now(),'Europe/Moscow').slice(0,10)} value={draft.date} onChange={e=>setDraft({...draft,date:e.target.value})}/></label>
 <label className={styles.field}>Тип<select value={draft.type} onChange={e=>setDraft({...draft,type:e.target.value as WorkoutType})}>{TYPES.map(t=><option key={t}>{t}</option>)}</select></label>
 <label className={styles.field}>Время (если известно)<input type="time" value={draft.time} onChange={e=>setDraft({...draft,time:e.target.value})}/></label>
 <label className={styles.field}>Группы мышц<input aria-label="Группы мышц" placeholder="Например, спина, плечи" value={draft.muscleGroups} onChange={e=>setDraft({...draft,muscleGroups:e.target.value})}/></label>
 {fields.map(f=><label className={styles.field} key={f.key}>{f.label}<input aria-label={f.label} inputMode="decimal" value={draft[f.key]} onChange={e=>setDraft({...draft,[f.key]:e.target.value})}/></label>)}</div>
 <details><summary>Часовой пояс и источники измерений</summary><label className={styles.field}>Часовой пояс<input value={draft.timezone??''} placeholder="Неизвестен (старые записи)" onChange={e=>setDraft({...draft,timezone:e.target.value||null})}/></label>
 {fields.filter(f=>draft[f.key]).map(f=><div key={f.key} className={styles.record}><strong>{f.label}</strong><label className={styles.field}>Источник<input value={draft.provenance[f.key]?.source??''} placeholder="Сообщено владельцем, измерение…" onChange={e=>measure(f.key,{source:e.target.value})}/></label><label><input type="checkbox" checked={draft.provenance[f.key]?.approximate===true} onChange={e=>measure(f.key,{approximate:e.target.checked})}/> Приблизительно</label><label className={styles.field}>Основание<textarea value={draft.provenance[f.key]?.reason??''} onChange={e=>measure(f.key,{reason:e.target.value})}/></label></div>)}
 </details>
 <ExerciseSets sets={draft.sets} names={names} catalogue={catalogue} onChange={sets=>setDraft({...draft,sets})}/>
 <label className={styles.field}>Заметки<textarea rows={2} value={draft.notes} onChange={e=>setDraft({...draft,notes:e.target.value})}/></label>
 {error&&<p role="alert" className={styles.error}>{error}</p>}
 <div className={styles.actions}><Button variant="primary" type="submit">{entry?'Сохранить тренировку':'Добавить тренировку'}</Button>{entry&&<Button onClick={onDone}>Отмена</Button>}</div></form>;
}
