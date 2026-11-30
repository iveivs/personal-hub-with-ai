import {useId,useState,type FormEvent} from 'react';
import {Button} from '../../../shared/ui/Button';
import {localDate} from '../../../shared/lib/dates';
import {useFinance} from '../model/FinanceProvider';
import {parseMoney,cleanCategory,categoryKey,type FinanceEntry,type Direction} from '../model/finance';
import styles from '../../../shared/ui/Diary.module.css';
const defaults:Record<Direction,string[]>={income:['Работа','Подработка','Прочие доходы'],expense:['Продукты','Транспорт','Жильё','Связь','Здоровье','Досуг','Прочие расходы']};
function initial(day:string,entry?:FinanceEntry){
 return {date:entry?.date??day,direction:entry?.direction??'expense' as Direction,amount:entry?(entry.amountMinor/100).toFixed(2):'',category:entry?.category??'',title:entry?.title??'',notes:entry?.notes??''};
}
export function FinanceForm({day,entry,onDone,onSaved}:{day:string;entry?:FinanceEntry;onDone?:()=>void;onSaved?:(day:string)=>void}){
 const state=useFinance(),listId=useId();
 const [draft,setDraft]=useState(()=>initial(day,entry)),[expectedVersion]=useState(()=>entry?state.getVersion(entry.id):undefined),[error,setError]=useState('');
 const categories=[...new Map([...defaults[draft.direction],...state.data.entries.filter(e=>e.direction===draft.direction).map(e=>e.category)].map(name=>[categoryKey(name),name])).values()].sort((a,b)=>a.localeCompare(b,'ru'));
 async function submit(e:FormEvent){
  e.preventDefault();setError('');
  try{
   const {amount,...fields}=draft;
   const value={...fields,title:fields.title.trim(),category:cleanCategory(fields.category),amountMinor:parseMoney(amount)};
   if(!value.title||!value.category)throw new Error('Укажи название и категорию.');
   if(await state.save(value,entry?.id,expectedVersion)){if(entry)onDone?.();else setDraft(initial(day));onSaved?.(value.date);}
  }catch(e){setError(e instanceof Error?e.message:'Проверь данные.');}
 }
 return <form className={styles.form} onSubmit={submit}>
  <div className={styles.fields}>
   <label className={styles.field}>Тип операции<select aria-label="Тип операции" value={draft.direction} onChange={e=>setDraft({...draft,direction:e.target.value as Direction,category:''})}><option value="expense">Расход</option><option value="income">Доход</option></select></label>
   <label className={styles.field}>Сумма, ₽<input aria-label="Сумма, ₽" inputMode="decimal" required placeholder="0,00" value={draft.amount} onChange={e=>setDraft({...draft,amount:e.target.value})}/></label>
   <label className={styles.field}>Дата<input aria-label="Дата операции" type="date" required max={localDate()} value={draft.date} onChange={e=>setDraft({...draft,date:e.target.value})}/></label>
   <label className={styles.field}>Категория<input aria-label="Категория операции" required maxLength={80} list={listId} value={draft.category} onChange={e=>setDraft({...draft,category:e.target.value})}/><datalist id={listId}>{categories.map(c=><option key={c} value={c}/>)}</datalist></label>
  </div>
  <label className={styles.field}>Название<input aria-label="Название операции" required maxLength={250} value={draft.title} onChange={e=>setDraft({...draft,title:e.target.value})}/></label>
  <label className={styles.field}>Заметки<textarea maxLength={10000} rows={2} value={draft.notes} onChange={e=>setDraft({...draft,notes:e.target.value})}/></label>
  {error&&<p role="alert" className={styles.error}>{error}</p>}
  <div className={styles.actions}><Button variant="primary" type="submit">{entry?'Сохранить операцию':'Добавить операцию'}</Button>{entry&&<Button onClick={onDone}>Отмена</Button>}</div>
 </form>;
}
