import {useState} from 'react';
import {PageHeading} from '../shared/ui/PageHeading';
import {Button} from '../shared/ui/Button';
import {MonthNavigator} from '../shared/ui/MonthNavigator';
import {MonthlySportSummary} from '../features/sport/components/MonthlySportSummary';
import {workoutsInMonth} from '../features/sport/model/monthlyStats';
import {localDate} from '../shared/lib/dates';
import {useSport} from '../features/sport/model/SportProvider';
import {WorkoutForm} from '../features/sport/components/WorkoutForm';
import {volume,exerciseHistory,exerciseKey,type ExerciseSet} from '../features/sport/model/workouts';
import styles from '../shared/ui/Diary.module.css';
function describe(s:ExerciseSet){return [s.kg===null?null:s.kg+' кг',s.reps===null?null:s.reps+' повт.',s.minutes===null?null:s.minutes+' мин'].filter(Boolean).join(' × ');}
export function SportPage(){
 const state=useSport(),today=localDate(),current=today.slice(0,7);
 const [month,setMonth]=useState(current);
 const [editing,setEditing]=useState<string|null>(null),[exercise,setExercise]=useState(''),[limit,setLimit]=useState(20);
 const names=[...new Map(state.data.entries.flatMap(w=>w.sets).map(s=>[exerciseKey(s.name),s.name])).values()].sort((a,b)=>a.localeCompare(b,'ru'));
 const history=workoutsInMonth(state.data.entries,month);
 function changeMonth(value:string){setMonth(value);setEditing(null);setLimit(20);}
 const available=state.data.entries.map(w=>w.date.slice(0,7));
 return <section><PageHeading title="Спорт" icon="🏋️" description="Тренировки, упражнения и прогресс."/>
 <MonthNavigator month={month} current={current} available={available} onChange={changeMonth}/>
 <MonthlySportSummary entries={state.data.entries} month={month}/>
 <details className={styles.panel}><summary>Новая тренировка</summary><WorkoutForm day={today} onSaved={date=>changeMonth(date.slice(0,7))}/></details>{state.error&&<p role="alert" className={styles.error}>{state.error}</p>}
 <h2>Тренировки за месяц</h2>{!history.length&&<p>За выбранный месяц тренировок нет.</p>}
 {history.slice(0,limit).map(w=><div className={styles.panel} key={w.id}>{editing===w.id?<WorkoutForm day={w.date} entry={w} onDone={()=>setEditing(null)}/>:<><h3>{w.title}</h3><p>{w.date} · {w.type}{w.minutes===null?'':' · '+w.minutes+' мин'}</p><p>{w.sets.length} подходов · учтённый объём {volume(w.sets)} кг{w.kcal===null?'':' · '+w.kcal+' ккал'}{w.bpm===null?'':' · '+w.bpm+' уд/мин'}</p>{w.sets.map(s=><p key={s.id}>{s.name}: {describe(s)}</p>)}{w.notes&&<p>{w.notes}</p>}<div className={styles.actions}><Button size="sm" onClick={()=>setEditing(w.id)}>Изменить тренировку</Button><Button size="sm" variant="danger" onClick={()=>state.remove(w.id)}>В корзину</Button></div></>}</div>)}
 {history.length>limit&&<Button onClick={()=>setLimit(n=>n+20)}>Показать ещё</Button>}
 <details className={styles.panel}><summary>История упражнения за месяц</summary><label className={styles.field}>Упражнение<select value={exercise} onChange={e=>setExercise(e.target.value)}><option value="">Выбери упражнение</option>{names.map(n=><option key={n}>{n}</option>)}</select></label>
 {exercise&&exerciseHistory(history,exercise).map(row=><div className={styles.record} key={row.id}><strong>{row.date}</strong><p>{row.sets.map(describe).join(' · ')}</p><small>Учтённый объём с внешним весом: {volume(row.sets)} кг</small></div>)}</details>
 {!!state.data.trash.length&&<details><summary>Корзина ({state.data.trash.length})</summary>{state.data.trash.map(w=><div className={styles.record} key={w.id}>{w.title} · {w.date} <Button size="sm" onClick={()=>state.restore(w.id)}>Восстановить тренировку</Button></div>)}</details>}
 <div className={styles.panel}><h3>Apple Watch / Apple Health</h3><p>Импорт и синхронизация пока не подключены. Показатели можно вводить вручную.</p></div></section>;
}
