import {useState,type FormEvent} from 'react';
import {Button} from '../../../shared/ui/Button';
import {localDate} from '../../../shared/lib/dates';
import {MEALS,SOURCES,NUTRIENTS,parseAmount,type Meal,type MealDraft,type MealType,type MealSource,type AmountKey} from '../model/nutrition';
import {useNutrition} from '../model/NutritionProvider';
import styles from '../../../shared/ui/Diary.module.css';
const fields=[{key:'grams',label:'Вес',unit:'г'},...NUTRIENTS] as const;
function initial(day:string,entry?:Meal){
 return {title:entry?.title??'',meal:entry?.meal??'lunch' as MealType,date:entry?.date??day,time:entry?.time??'',notes:entry?.notes??'',source:entry?.source??'manual' as MealSource,amounts:Object.fromEntries(fields.map(f=>[f.key,entry?.[f.key]?.toString()??''])) as Record<AmountKey,string>};
}
export function MealForm({day,entry,onDone}:{day:string;entry?:Meal;onDone?:()=>void}){
 const state=useNutrition();const [expectedVersion]=useState(()=>entry?state.getVersion(entry.id):undefined);const [draft,setDraft]=useState(()=>initial(day,entry));const [error,setError]=useState('');
 async function submit(e:FormEvent){
  e.preventDefault();setError('');
  try{
   if(!draft.title.trim())throw new Error('Введи название блюда.');
   const amounts=Object.fromEntries(fields.map(f=>[f.key,parseAmount(draft.amounts[f.key])])) as Record<AmountKey,number|null>;
   const value:MealDraft={...amounts,title:draft.title,meal:draft.meal,date:draft.date,time:draft.time||null,notes:draft.notes,source:draft.source};
   if(await state.save(value,entry?.id,expectedVersion)){if(entry)onDone?.();else setDraft(initial(day));}
  }catch(e){setError(e instanceof Error?e.message:'Проверь данные.');}
 }
 return <form className={styles.form} onSubmit={submit}>
  <label className={styles.field}>Блюдо<input aria-label="Блюдо" required placeholder="Название блюда" value={draft.title} onChange={e=>setDraft({...draft,title:e.target.value})}/></label>
  <div className={styles.fields}>
   <label className={styles.field}>Приём пищи<select value={draft.meal} onChange={e=>setDraft({...draft,meal:e.target.value as MealType})}>{MEALS.map(m=><option key={m.value} value={m.value}>{m.label}</option>)}</select></label>
   {entry&&<label className={styles.field}>Дата<input type="date" required max={localDate()} value={draft.date} onChange={e=>setDraft({...draft,date:e.target.value})}/></label>}
   <label className={styles.field}>Время<input type="time" value={draft.time} onChange={e=>setDraft({...draft,time:e.target.value})}/></label>
   {fields.map(f=><label key={f.key} className={styles.field}>{f.label}, {f.unit}<input aria-label={f.label+', '+f.unit} inputMode="decimal" value={draft.amounts[f.key]} onChange={e=>setDraft({...draft,amounts:{...draft.amounts,[f.key]:e.target.value}})}/></label>)}
   <label className={styles.field}>Источник значений<select value={draft.source} onChange={e=>setDraft({...draft,source:e.target.value as MealSource})}>{SOURCES.map(s=><option key={s.value} value={s.value}>{s.label}</option>)}</select></label>
  </div>
  <p className={styles.muted}>Если КБЖУ неизвестны, оставь поля пустыми. Оценки по фото и описанию вводятся вручную; автоматический анализ ещё не подключён.</p>
  <label className={styles.field}>Заметки<textarea rows={2} value={draft.notes} onChange={e=>setDraft({...draft,notes:e.target.value})}/></label>
  {error&&<p role="alert" className={styles.error}>{error}</p>}
  <div className={styles.actions}><Button variant="primary" type="submit">{entry?'Сохранить приём пищи':'Добавить приём пищи'}</Button>{entry&&<Button onClick={onDone}>Отмена</Button>}</div>
 </form>;
}
