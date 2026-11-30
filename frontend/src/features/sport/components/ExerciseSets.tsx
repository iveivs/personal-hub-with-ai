import {useId} from 'react';
import {Button} from '../../../shared/ui/Button';
import styles from '../../../shared/ui/Diary.module.css';
export interface SetDraft{id:string;name:string;kg:string;reps:string;minutes:string}
export function ExerciseSets({sets,names,onChange}:{sets:SetDraft[];names:string[];onChange:(v:SetDraft[])=>void}){
 const listId=useId();
 const patch=(id:string,v:Partial<SetDraft>)=>onChange(sets.map(s=>s.id===id?{...s,...v}:s));
 return <div className={styles.form}><h3>Упражнения и подходы</h3><datalist id={listId}>{names.map(n=><option key={n} value={n}/>)}</datalist>
 {sets.map((s,i)=><div className={styles.record} key={s.id}>
 <label className={styles.field}>Упражнение<input aria-label={'Упражнение '+(i+1)} required maxLength={120} list={listId} value={s.name} onChange={e=>patch(s.id,{name:e.target.value})}/></label>
 <div className={styles.fields}>{([{key:'kg',label:'Вес, кг'},{key:'reps',label:'Повторения'},{key:'minutes',label:'Минуты'}] as const).map(f=><label key={f.key} className={styles.field}>{f.label}<input aria-label={f.label+' '+(i+1)} inputMode="decimal" value={s[f.key]} onChange={e=>patch(s.id,{[f.key]:e.target.value})}/></label>)}</div>
 <div className={styles.actions}><Button size="sm" onClick={()=>onChange([...sets.slice(0,i+1),{...s,id:crypto.randomUUID()},...sets.slice(i+1)])}>Ещё подход</Button><Button size="sm" variant="danger" onClick={()=>onChange(sets.filter(v=>v.id!==s.id))}>Убрать подход</Button></div></div>)}
 <Button onClick={()=>onChange([...sets,{id:crypto.randomUUID(),name:'',kg:'',reps:'',minutes:''}])}>Добавить упражнение</Button><p className={styles.muted}>Одна строка — один подход. Укажи повторения или время; вес необязателен. «Ещё подход» копирует предыдущий.</p></div>;
}
