import {useId} from 'react';
import type {Exercise} from '../model/workouts';
import {Button} from '../../../shared/ui/Button';
import styles from '../../../shared/ui/Diary.module.css';
export interface SetDraft{id:string;name:string;kg:string;reps:string;minutes:string;exerciseId?:string|null}
export function ExerciseSets({sets,names,catalogue,onChange}:{sets:SetDraft[];names:string[];catalogue:Exercise[];onChange:(v:SetDraft[])=>void}){
 const listId=useId();
 const patch=(id:string,v:Partial<SetDraft>)=>onChange(sets.map(s=>s.id===id?{...s,...v}:s));
 return <div className={styles.form}><h3>Упражнения и подходы</h3><datalist id={listId}>{names.map(n=><option key={n} value={n}/>)}</datalist>
 {sets.map((s,i)=><div className={styles.record} key={s.id}>
 <label className={styles.field}>Упражнение<input aria-label={'Упражнение '+(i+1)} required maxLength={120} list={listId} value={s.name} onChange={e=>patch(s.id,{name:e.target.value,exerciseId:null})}/></label>
 <label className={styles.field}>Привязка к справочнику<select value={s.exerciseId??''} onChange={e=>{const x=catalogue.find(x=>x.id===e.target.value);patch(s.id,x?{exerciseId:x.id,name:x.name}:{exerciseId:null});}}><option value="">По точному названию / без связи</option>{s.exerciseId&&!catalogue.some(x=>x.id===s.exerciseId)&&<option value={s.exerciseId}>Историческое упражнение</option>}{catalogue.map(x=><option key={x.id} value={x.id}>{x.name}{x.aliases.length?' ('+x.aliases.join(', ')+')':''}</option>)}</select></label>
 <div className={styles.fields}>{([{key:'kg',label:'Вес, кг'},{key:'reps',label:'Повторения'},{key:'minutes',label:'Минуты'}] as const).map(f=><label key={f.key} className={styles.field}>{f.label}<input aria-label={f.label+' '+(i+1)} inputMode="decimal" value={s[f.key]} onChange={e=>patch(s.id,{[f.key]:e.target.value})}/></label>)}</div>
 <div className={styles.actions}><Button size="sm" onClick={()=>onChange([...sets.slice(0,i+1),{...s,id:crypto.randomUUID()},...sets.slice(i+1)])}>Ещё подход</Button><Button size="sm" variant="danger" onClick={()=>onChange(sets.filter(v=>v.id!==s.id))}>Убрать подход</Button></div></div>)}
 <Button onClick={()=>onChange([...sets,{id:crypto.randomUUID(),name:'',kg:'',reps:'',minutes:''}])}>Добавить упражнение</Button><p className={styles.muted}>Одна строка — один подход. Вес, повторения и время необязательны; пустое поле — неизвестно. «Ещё подход» копирует предыдущий.</p></div>;
}
