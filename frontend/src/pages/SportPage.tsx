import {useState} from 'react';
import {PageHeading} from '../shared/ui/PageHeading';
import {Button} from '../shared/ui/Button';
import {MonthNavigator} from '../shared/ui/MonthNavigator';
import {MonthlySportSummary} from '../features/sport/components/MonthlySportSummary';
import {workoutsInMonth} from '../features/sport/model/monthlyStats';
import {useSport} from '../features/sport/model/SportProvider';
import {WorkoutForm} from '../features/sport/components/WorkoutForm';
import {ExerciseCatalogue} from '../features/sport/components/ExerciseCatalogue';
import {knownVolume,exerciseHistory,exerciseIdentity,findExercises,type ExerciseSet} from '../features/sport/model/workouts';
import {wallAt} from '../../../shared/sleep/model';
import {metricKeys} from '../../../shared/activity/model';
import styles from '../shared/ui/Diary.module.css';
function describe(s:ExerciseSet){return [s.kg===null?null:s.kg+' кг',s.reps===null?null:s.reps+' повт.',s.minutes===null?null:s.minutes+' мин'].filter(Boolean).join(' × ')||'параметры не указаны';}
export function SportPage(){
 const state=useSport(),today=wallAt(Date.now(),'Europe/Moscow').slice(0,10),current=today.slice(0,7);
 const [month,setMonth]=useState(current),[editing,setEditing]=useState<string|null>(null),[exercise,setExercise]=useState(''),[query,setQuery]=useState(''),[limit,setLimit]=useState(20);
 const catalogue=[...(state.data.exercises??[]),...(state.data.exerciseTrash??[])];
 const names=[...new Map(state.data.entries.flatMap(w=>w.sets).map(s=>[exerciseIdentity(s),catalogue.find(e=>e.id===s.exerciseId)?.name??s.name])).entries()].sort((a,b)=>a[1].localeCompare(b[1],'ru'));
 const history=workoutsInMonth(state.data.entries,month);
 function changeMonth(value:string){setMonth(value);setEditing(null);setLimit(20);}
 const available=state.data.entries.map(w=>w.date.slice(0,7)),matching=findExercises(state.data.exercises??[],query);
 return <section><PageHeading title="Спорт" icon="🏋️" description="Тренировки, другие активности и прогресс."/>
 <MonthNavigator month={month} current={current} available={available} onChange={changeMonth}/>
 <MonthlySportSummary entries={state.data.entries} month={month} today={today}/>
 <details className={styles.panel}><summary>Новая тренировка</summary><WorkoutForm day={today} onSaved={date=>changeMonth(date.slice(0,7))}/></details>{state.error&&<p role="alert" className={styles.error}>{state.error}</p>}
 <h2>Тренировки и активности за месяц</h2>{!history.length&&<p>За выбранный месяц тренировок нет. Нет записей об иных активностях.</p>}
 {history.slice(0,limit).map(w=><div className={styles.panel} key={w.id}>{editing===w.id?<WorkoutForm day={w.date} entry={w} onDone={()=>setEditing(null)}/>:<><h3>{w.title}</h3>
 <p>{w.date} · {w.type}{w.time?' · '+w.time:''}{w.timezone?' · '+w.timezone:''}{w.minutes===null?' · время неизвестно':' · '+(w.provenance?.minutes?.approximate?'≈ ':'')+w.minutes+' мин'}</p>
 {w.type==='Силовая'&&<p>Группы мышц: {w.muscleGroups?.join(', ')||'не указаны'}</p>}
 <p>{w.sets.length} подходов · учтённый объём {knownVolume(w.sets)===null?'—':knownVolume(w.sets)+' кг'}{w.kcal===null?'':' · '+(w.provenance?.kcal?.approximate?'≈ ':'')+w.kcal+' ккал'}{w.bpm===null?'':' · '+(w.provenance?.bpm?.approximate?'≈ ':'')+w.bpm+' уд/мин'}{w.distanceKm==null?'':' · '+(w.provenance?.distanceKm?.approximate?'≈ ':'')+w.distanceKm+' км'}</p>
 {metricKeys.filter(k=>w.provenance?.[k]).map(k=><p className={styles.muted} key={k}>{({minutes:'Время',kcal:'Энергия',bpm:'Пульс',distanceKm:'Расстояние'})[k]}: {w.provenance![k]!.source}{w.provenance![k]!.approximate?' · приблизительно':''}{w.provenance![k]!.reason?' · '+w.provenance![k]!.reason:''}</p>)}
 {w.sets.map(s=><p key={s.id}>{s.name}: {describe(s)}</p>)}{w.notes&&<p>{w.notes}</p>}<div className={styles.actions}><Button size="sm" onClick={()=>setEditing(w.id)}>Изменить тренировку</Button><Button size="sm" variant="danger" onClick={()=>{if(window.confirm('В корзину: '+w.title+' · '+w.date+' '+(w.time??'')+'?'))void state.remove(w.id);}}>В корзину</Button></div></>}</div>)}
 {history.length>limit&&<Button onClick={()=>setLimit(n=>n+20)}>Показать ещё</Button>}
 <details className={styles.panel}><summary>История упражнения</summary><label className={styles.field}>Найти по названию или синониму<input value={query} onChange={e=>{setQuery(e.target.value);const found=findExercises(state.data.exercises??[],e.target.value);if(found.length===1)setExercise('id:'+found[0].id);else setExercise('');}}/></label>{matching.length>1&&<p role="status">Несколько совпадений — выбери конкретное упражнение.</p>}
 <label className={styles.field}>Упражнение<select value={exercise} onChange={e=>setExercise(e.target.value)}><option value="">Выбери упражнение</option>{names.map(([key,name])=><option key={key} value={key}>{name}{key.startsWith('legacy:')?' (без связи со справочником)':''}</option>)}</select></label>
 {exercise&&exerciseHistory(state.data.entries,exercise,catalogue).map(row=><div className={styles.record} key={row.id}><strong>{row.date}</strong><p>{row.sets.map(describe).join(' · ')}</p><small>Учтённый объём с внешним весом: {knownVolume(row.sets)??'—'} кг</small></div>)}</details>
 <ExerciseCatalogue/>
 {!!state.data.trash.length&&<details><summary>Корзина ({state.data.trash.length})</summary>{state.data.trash.map(w=><div className={styles.record} key={w.id}>{w.title} · {w.date} <Button size="sm" onClick={()=>state.restore(w.id)}>Восстановить тренировку</Button></div>)}</details>}
 <div className={styles.panel}><h3>Apple Watch / Apple Health</h3><p>Импорт и синхронизация пока не подключены. Показатели можно вводить вручную.</p></div></section>;
}
