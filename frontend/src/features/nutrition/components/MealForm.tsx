import {useState,type FormEvent} from 'react';
import {Button} from '../../../shared/ui/Button';
import {calculate,cleanDetails,norm,type Details} from '../../../../../shared/nutrition/model';
import {MEALS,SOURCES,NUTRIENTS,parseAmount,type Meal,type MealDraft,type MealType,type MealSource,type AmountKey} from '../model/nutrition';
import {useNutrition} from '../model/NutritionProvider';
import styles from '../../../shared/ui/Diary.module.css';
const fields=[{key:'grams',label:'Вес',unit:'г'},...NUTRIENTS] as const;
function initial(day:string,entry?:Meal,mealNo=1){
 return {title:entry?.title??'',meal:entry?.meal??null,date:entry?.date??day,mealNo:entry?.mealNo??mealNo,timezone:entry?entry.timezone??null:'Europe/Moscow',details:entry?.details??cleanDetails(),time:entry?.time??'',notes:entry?.notes??'',source:entry?.source??'manual' as MealSource,amounts:Object.fromEntries(fields.map(f=>[f.key,entry?.[f.key]?.toString()??''])) as Record<AmountKey,string>};
}
export function MealForm({day,entry,onDone}:{day:string;entry?:Meal;onDone?:()=>void}){
 const state=useNutrition(),nextNo=Math.max(0,...[...state.data.entries,...state.data.trash].filter(m=>m.date===day).map(m=>m.mealNo??0))+1;const [expectedVersion]=useState(()=>entry?state.getVersion(entry.id):undefined);const [draft,setDraft]=useState(()=>initial(day,entry,nextNo));const [error,setError]=useState('');
 const updateDetails=(d:Partial<Details>)=>setDraft(old=>({...old,details:{...old.details,...d}}));
 const calculated=calculate(draft.details);
 const product=(id:string)=>{const p=state.data.products?.find(p=>p.id===id);if(!p){updateDetails({productId:null,basis:null,factor:null});return;}const {id:productId,version,deletedAt,...basis}=p;setDraft(old=>({...old,title:basis.name,details:{...old.details,productId,basis,unit:basis.unit,factor:null,reason:old.details.reason||'Справочник'}}));};
 async function submit(e:FormEvent){
  e.preventDefault();setError('');
  try{
   if(!draft.title.trim())throw new Error('Введи название блюда.');
   const amounts=Object.fromEntries(fields.map(f=>[f.key,parseAmount(draft.amounts[f.key])])) as Record<AmountKey,number|null>;
   const details=draft.details;
   const legacyEstimate=!!entry&&entry.details==null&&entry.source!=='manual'&&entry.source===draft.source&&JSON.stringify(details)===JSON.stringify(cleanDetails());
   const changed=!!entry&&(entry.title!==draft.title.trim()||fields.some(field=>entry[field.key]!==amounts[field.key]));
   const source=legacyEstimate&&changed?'manual':draft.source;
   if(!legacyEstimate&&source!=='manual'&&(details.approximate!==true||!details.reason.trim()))throw Error('Для оценки укажи основание и отметку приблизительности.');
   if(details.quantity!==null&&!details.unit||details.unit!==null&&details.quantity===null)throw Error('Укажи меру и количество.');
   if((details.approximate||details.factor!==null||details.basis)&&!details.reason.trim())throw Error('Укажи основание расчёта или оценки.');
   const value:MealDraft={...amounts,...(details.basis?calculated:{}),title:draft.title,meal:draft.meal,date:draft.date,time:draft.time||null,notes:draft.notes,source,mealNo:draft.mealNo,timezone:draft.timezone,details:legacyEstimate?null:details};
   if(entry&&(entry.date!==value.date||entry.time!==value.time||entry.timezone!==value.timezone||entry.mealNo!==value.mealNo)&&!window.confirm('Перенести '+entry.title+' из '+entry.date+' №'+entry.mealNo+' в '+value.date+' №'+value.mealNo+'?'))return;
   if(await state.save(value,entry?.id,expectedVersion)){if(!entry)setDraft(initial(day,undefined,nextNo+1));onDone?.();}
  }catch(e){setError(e instanceof Error?e.message:'Проверь данные.');}
 }
 return <form className={styles.form} onSubmit={submit}>
  <label className={styles.field}>Блюдо<input aria-label="Блюдо" required placeholder="Название блюда" value={draft.title} onChange={e=>setDraft({...draft,title:e.target.value})}/></label>
  <div className={styles.fields}>
   <label className={styles.field}>Приём пищи<select value={draft.meal??''} onChange={e=>setDraft({...draft,meal:(e.target.value||null) as MealType|null})}><option value="">Без категории</option>{MEALS.map(m=><option key={m.value} value={m.value}>{m.label}</option>)}</select></label>
   <label className={styles.field}>Номер приёма<input type="number" min="1" required value={draft.mealNo} onChange={e=>setDraft({...draft,mealNo:Number(e.target.value)})}/></label>
   {entry&&<label className={styles.field}>Дата<input type="date" required value={draft.date} onChange={e=>setDraft({...draft,date:e.target.value})}/></label>}
   <label className={styles.field}>Время<input type="time" value={draft.time} onChange={e=>setDraft({...draft,time:e.target.value})}/></label>
   {fields.map(f=><label key={f.key} className={styles.field}>{f.label}, {f.unit}<input aria-label={f.label+', '+f.unit} inputMode="decimal" value={draft.details.basis&&f.key!=='grams'?(calculated[f.key]?.toString()??''):draft.amounts[f.key]} readOnly={!!draft.details.basis&&f.key!=='grams'} onChange={e=>setDraft({...draft,amounts:{...draft.amounts,[f.key]:e.target.value}})}/></label>)}
   <label className={styles.field}>Источник значений<select value={draft.source} onChange={e=>setDraft({...draft,source:e.target.value as MealSource,details:{...draft.details,approximate:e.target.value==='manual'?draft.details.approximate:true}})}>{SOURCES.map(s=><option key={s.value} value={s.value}>{s.label}</option>)}</select></label>
  </div>
  <details open={!!draft.details.basis}><summary>Порция, расчёт и источник</summary>
   <div className={styles.fields}>
    <label className={styles.field}>Продукт из справочника<select value={draft.details.productId??''} onChange={e=>product(e.target.value)}><option value="">Без справочника</option>{draft.details.productId&&!state.data.products?.some(p=>p.id===draft.details.productId)&&<option value={draft.details.productId}>Исторический продукт</option>}{state.data.products?.map(p=><option key={p.id} value={p.id}>{p.name} · {p.brand} · {p.characteristics} · {p.measure} {p.unit}</option>)}</select></label>
    <label className={styles.field}>Количество<input type="number" step="any" min="0.000001" value={draft.details.quantity??''} onChange={e=>updateDetails({quantity:e.target.value?Number(e.target.value):null})}/></label>
    <label className={styles.field}>Единица<input value={draft.details.unit??''} onChange={e=>updateDetails({unit:e.target.value||null})}/></label>
    {draft.details.basis&&<><p>Основа: {draft.details.basis.name} · {draft.details.basis.measure} {draft.details.basis.unit}; {NUTRIENTS.map(n=>n.label+': '+(draft.details.basis![n.key]??'—')).join(' · ')}</p>{draft.details.unit&&norm(draft.details.unit)!==norm(draft.details.basis.unit)&&<label className={styles.field}>Коэффициент в единицу основы<input type="number" step="any" min="0.000001" value={draft.details.factor??''} onChange={e=>updateDetails({factor:e.target.value?Number(e.target.value):null})}/></label>}</>}
    <label className={styles.field}>Часовой пояс<input value={draft.timezone??''} placeholder="Неизвестен (старые записи)" onChange={e=>setDraft({...draft,timezone:e.target.value||null})}/></label>
    <label><input type="checkbox" checked={draft.details.approximate===true} onChange={e=>updateDetails({approximate:e.target.checked})}/> Приблизительно</label>
    <label className={styles.field}>Источник / основание<textarea value={draft.details.reason} onChange={e=>updateDetails({reason:e.target.value})}/></label>
   </div></details>
  <p className={styles.muted}>Если КБЖУ неизвестны, оставь поля пустыми. Оценки по фото и описанию вводятся вручную; автоматический анализ ещё не подключён.</p>
  <label className={styles.field}>Заметки<textarea rows={2} value={draft.notes} onChange={e=>setDraft({...draft,notes:e.target.value})}/></label>
  {error&&<p role="alert" className={styles.error}>{error}</p>}
  <div className={styles.actions}><Button variant="primary" type="submit">{entry?'Сохранить приём пищи':'Добавить приём пищи'}</Button>{entry&&<Button onClick={onDone}>Отмена</Button>}</div>
 </form>;
}
