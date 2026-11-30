import {useState,type FormEvent} from 'react';
import {Button} from '../../../shared/ui/Button';
import {localDate} from '../../../shared/lib/dates';
import {useSport} from '../model/SportProvider';
import {TYPES,exerciseKey,parseAmount,saveWorkout,type Workout,type WorkoutDraft,type WorkoutType} from '../model/workouts';
import {ExerciseSets,type SetDraft} from './ExerciseSets';
import styles from '../../../shared/ui/Diary.module.css';
function initial(day:string,w?:Workout){
 return {title:w?.title??'',date:w?.date??day,type:w?.type??'Силовая' as WorkoutType,minutes:w?.minutes?.toString()??'',kcal:w?.kcal?.toString()??'',bpm:w?.bpm?.toString()??'',notes:w?.notes??'',sets:w?.sets.map(s=>({id:s.id,name:s.name,kg:s.kg?.toString()??'',reps:s.reps?.toString()??'',minutes:s.minutes?.toString()??''}))??[] as SetDraft[]};
}
export function WorkoutForm({day,entry,onDone,onSaved}:{day:string;entry?:Workout;onDone?:()=>void;onSaved?:(date:string)=>void}){
 const state=useSport();const [expectedVersion]=useState(()=>entry?state.getVersion(entry.id):undefined);const [draft,setDraft]=useState(()=>initial(day,entry));const [error,setError]=useState('');
 const names=[...new Map(state.data.entries.flatMap(w=>w.sets).map(s=>[exerciseKey(s.name),s.name])).values()].sort((a,b)=>a.localeCompare(b,'ru'));
 async function submit(e:FormEvent){e.preventDefault();setError('');
 try{const value:WorkoutDraft={title:draft.title,date:draft.date,type:draft.type,minutes:parseAmount(draft.minutes),kcal:parseAmount(draft.kcal),bpm:parseAmount(draft.bpm),notes:draft.notes,sets:draft.sets.map(s=>({id:s.id,name:s.name,kg:parseAmount(s.kg),reps:parseAmount(s.reps),minutes:parseAmount(s.minutes)}))};
 const id=entry?.id??crypto.randomUUID();saveWorkout(state.data,value,id);if(await state.save(value,entry?.id,expectedVersion)){if(entry)onDone?.();else setDraft(initial(day));onSaved?.(value.date);}
 }catch(e){setError(e instanceof Error?e.message:'Проверь данные.');}}
 return <form className={styles.form} onSubmit={submit}>
 <label className={styles.field}>Название тренировки<input aria-label="Название тренировки" required maxLength={120} value={draft.title} onChange={e=>setDraft({...draft,title:e.target.value})}/></label>
 <div className={styles.fields}><label className={styles.field}>Дата<input required type="date" max={localDate()} value={draft.date} onChange={e=>setDraft({...draft,date:e.target.value})}/></label>
 <label className={styles.field}>Тип<select value={draft.type} onChange={e=>setDraft({...draft,type:e.target.value as WorkoutType})}>{TYPES.map(t=><option key={t}>{t}</option>)}</select></label>
 {([{key:'minutes',label:'Продолжительность, мин'},{key:'kcal',label:'Активные калории, ккал'},{key:'bpm',label:'Средний пульс, уд/мин'}] as const).map(f=><label className={styles.field} key={f.key}>{f.label}<input aria-label={f.label} inputMode="decimal" value={draft[f.key]} onChange={e=>setDraft({...draft,[f.key]:e.target.value})}/></label>)}</div>
 <ExerciseSets sets={draft.sets} names={names} onChange={sets=>setDraft({...draft,sets})}/>
 <label className={styles.field}>Заметки<textarea rows={2} value={draft.notes} onChange={e=>setDraft({...draft,notes:e.target.value})}/></label>
 {error&&<p role="alert" className={styles.error}>{error}</p>}
 <div className={styles.actions}><Button variant="primary" type="submit">{entry?'Сохранить тренировку':'Добавить тренировку'}</Button>{entry&&<Button onClick={onDone}>Отмена</Button>}</div></form>;
}
