import {useState,type FormEvent} from 'react';
import {Button} from '../../../shared/ui/Button';
import {useSport} from '../model/SportProvider';
import {exerciseKey,type Exercise} from '../model/workouts';
import {distinct} from '../../../../../shared/activity/model';
import styles from '../../../shared/ui/Diary.module.css';
function Editor({entry,onDone}:{entry?:Exercise;onDone:()=>void}){
 const state=useSport(),[name,setName]=useState(entry?.name??''),[aliases,setAliases]=useState(entry?.aliases.join(', ')??''),[groups,setGroups]=useState(entry?.groups.join(', ')??''),[error,setError]=useState('');
 async function submit(e:FormEvent){e.preventDefault();try{const data={name:name.trim(),aliases:distinct(aliases.split(',').map(s=>s.trim()).filter(Boolean)),groups:distinct(groups.split(',').map(s=>s.trim()).filter(Boolean))};if(!data.name||data.aliases.some(a=>exerciseKey(a)===exerciseKey(data.name)))throw Error('Проверь название и синонимы.');if(await state.changeExercise(entry?{kind:'exerciseEdit',id:entry.id,version:entry.version,data}:{kind:'exerciseCreate',data}))onDone();}catch(e){setError(String(e));}}
 return <form className={styles.form} onSubmit={submit}><label className={styles.field}>Название упражнения<input required maxLength={120} value={name} onChange={e=>setName(e.target.value)}/></label><label className={styles.field}>Синонимы (через запятую)<input value={aliases} onChange={e=>setAliases(e.target.value)}/></label><label className={styles.field}>Группы мышц<input value={groups} onChange={e=>setGroups(e.target.value)}/></label>{error&&<p role="alert">{error}</p>}<Button type="submit">{entry?'Сохранить упражнение':'Добавить в справочник'}</Button><Button onClick={onDone}>Отмена</Button></form>;
}
export function ExerciseCatalogue(){
 const state=useSport(),[query,setQuery]=useState(''),[editing,setEditing]=useState<string|null>(null),[adding,setAdding]=useState(false);
 const matches=(e:Exercise)=>[e.name,...e.aliases,...e.groups].some(n=>exerciseKey(n).includes(exerciseKey(query)));
 return <details className={styles.panel}><summary>Справочник упражнений</summary><label className={styles.field}>Поиск<input value={query} onChange={e=>setQuery(e.target.value)}/></label>{state.data.exercises?.filter(matches).map(e=><div className={styles.record} key={e.id}>{editing===e.id?<Editor entry={e} onDone={()=>setEditing(null)}/>:<><strong>{e.name}</strong><p>{e.aliases.join(', ')||'Без синонимов'} · {e.groups.join(', ')||'Группы не указаны'}</p><Button onClick={()=>setEditing(e.id)}>Изменить упражнение</Button><Button variant="danger" onClick={()=>{if(window.confirm('В корзину упражнение '+e.name+'? История сохранится.'))void state.changeExercise({kind:'exerciseTrash',id:e.id,version:e.version});}}>Удалить упражнение</Button></>}</div>)}
 {adding?<Editor onDone={()=>setAdding(false)}/>:<Button onClick={()=>setAdding(true)}>Новое упражнение</Button>}
 {!!state.data.exerciseTrash?.length&&<details><summary>Корзина упражнений</summary>{state.data.exerciseTrash.map(e=><div key={e.id}>{e.name} <Button onClick={()=>state.changeExercise({kind:'exerciseRestore',id:e.id,version:e.version})}>Восстановить упражнение</Button></div>)}</details>}
 </details>;
}
