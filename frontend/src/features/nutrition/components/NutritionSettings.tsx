import {useEffect,useState,type FormEvent} from 'react';
import {Button} from '../../../shared/ui/Button';
import {useNutrition} from '../model/NutritionProvider';
import {NUTRIENTS,type Product,type Basis,type Goal} from '../model/nutrition';
import {defaultGoal,emptyNutrients} from '../../../../../shared/nutrition/model';
import styles from '../../../shared/ui/Diary.module.css';
function ProductForm({entry,onDone}:{entry?:Product;onDone:()=>void}){
 const state=useNutrition(),[draft,setDraft]=useState<Basis>(()=>entry?{name:entry.name,brand:entry.brand,characteristics:entry.characteristics,unit:entry.unit,measure:entry.measure,kcal:entry.kcal,protein:entry.protein,fat:entry.fat,carbs:entry.carbs}:{name:'',brand:'',characteristics:'',unit:'г',measure:100,...emptyNutrients()}),[error,setError]=useState('');
 const patch=(p:Partial<Basis>)=>setDraft(d=>({...d,...p}));
 async function submit(e:FormEvent){e.preventDefault();try{if(!draft.name.trim()||!draft.unit.trim()||draft.measure<=0)throw Error('Проверь название и базовую меру.');if(await state.changeMeta(entry?{kind:'productEdit',id:entry.id,version:entry.version,data:draft}:{kind:'productCreate',data:draft}))onDone();}catch(e){setError(String(e));}}
 return <form className={styles.form} onSubmit={submit}><div className={styles.fields}>
  {([['name','Название'],['brand','Бренд'],['characteristics','Характеристики'],['unit','Единица']] as const).map(([k,l])=><label key={k} className={styles.field}>{l}<input required={k==='name'||k==='unit'} value={draft[k]} onChange={e=>patch({[k]:e.target.value})}/></label>)}
  <label className={styles.field}>Базовая мера<input required type="number" min="0.000001" step="any" value={draft.measure} onChange={e=>patch({measure:Number(e.target.value)})}/></label>
  {NUTRIENTS.map(n=><label className={styles.field} key={n.key}>{n.label} на базовую меру<input type="number" step="any" min="0" value={draft[n.key]??''} onChange={e=>patch({[n.key]:e.target.value?Number(e.target.value):null})}/></label>)}
 </div>{error&&<p role="alert">{error}</p>}<Button type="submit">{entry?'Сохранить продукт':'Добавить продукт'}</Button>{entry&&<Button onClick={onDone}>Отмена</Button>}</form>;
}
export function NutritionSettings({day}:{day:string}){
 const state=useNutrition(),goal=state.data.goal??defaultGoal(),status=state.data.days?.find(d=>d.day===day),[editing,setEditing]=useState<string|null>(null),[search,setSearch]=useState(''),[adding,setAdding]=useState(false);
 const [draft,setDraft]=useState<Goal>(goal),[goalError,setGoalError]=useState('');
 useEffect(()=>{setDraft(goal);},[goal.version]);
 const patch=(p:Partial<Goal>)=>setDraft(d=>({...d,...p}));
 return <><div className={styles.panel}><label><input type="checkbox" checked={status?.complete===true} onChange={e=>void state.changeMeta({kind:'daySet',day,version:status?.version??null,complete:e.target.checked})}/> Дневник за этот день заполнен полностью</label><p className={styles.muted}>Без отметки полноты итоги считаются записанной частью дня.</p></div>
 <details className={styles.panel}><summary>Индивидуальные ориентиры</summary><form className={styles.form} onSubmit={async e=>{e.preventDefault();try{const {version,...data}=draft;await state.changeMeta({kind:'goalSet',version,data});}catch(e){setGoalError(String(e));}}}>
 <label className={styles.field}>Режим<select value={draft.mode} onChange={e=>patch({mode:e.target.value as Goal['mode'],version:goal.version})}><option value="maintain">Поддержание</option><option value="gain">Набор</option><option value="reduce">Снижение жировой массы</option></select></label>
 <div className={styles.fields}>{NUTRIENTS.map(n=><label className={styles.field} key={n.key}>{n.label}, {n.unit}<input type="number" step="any" min="0" value={draft[n.key]??''} onChange={e=>patch({[n.key]:e.target.value?Number(e.target.value):null,version:goal.version})}/></label>)}</div>
 <p className={styles.muted}>Ориентиры необязательны, задаются вручную; автоматических норм и дефицита нет.</p>{goalError&&<p role="alert">{goalError}</p>}<Button type="submit">Сохранить ориентиры</Button></form></details>
 <details className={styles.panel}><summary>Справочник продуктов</summary><label className={styles.field}>Поиск<input value={search} onChange={e=>setSearch(e.target.value)}/></label>
 {state.data.products?.filter(p=>[p.name,p.brand,p.characteristics].join(' ').toLocaleLowerCase().includes(search.toLocaleLowerCase())).map(p=><div key={p.id} className={styles.record}>{editing===p.id?<ProductForm entry={p} onDone={()=>setEditing(null)}/>:<><strong>{p.name}</strong><p>{p.brand} · {p.characteristics} · {p.measure} {p.unit}</p><p>{NUTRIENTS.map(n=>n.label+': '+(p[n.key]??'—')).join(' · ')}</p><Button onClick={()=>setEditing(p.id)}>Изменить продукт</Button><Button variant="danger" onClick={()=>{if(window.confirm('В корзину продукт '+p.name+'? История сохранится.'))void state.changeMeta({kind:'productTrash',id:p.id,version:p.version});}}>Удалить продукт</Button></>}</div>)}
 {adding?<ProductForm onDone={()=>setAdding(false)}/>:<Button onClick={()=>setAdding(true)}>Новый продукт</Button>}
 {!!state.data.productTrash?.length&&<details><summary>Корзина продуктов</summary>{state.data.productTrash.map(p=><div key={p.id}>{p.name} <Button onClick={()=>state.changeMeta({kind:'productRestore',id:p.id,version:p.version})}>Восстановить продукт</Button></div>)}</details>}
 </details></>;
}
