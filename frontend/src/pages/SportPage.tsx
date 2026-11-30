import {useState} from 'react';
import {PageHeading} from '../shared/ui/PageHeading';
import {Button} from '../shared/ui/Button';
import {StackedBars} from '../shared/ui/StackedBars';
import {localDate,recentDays} from '../shared/lib/dates';
import {useSport} from '../features/sport/model/SportProvider';
import {WorkoutForm} from '../features/sport/components/WorkoutForm';
import {TYPES,stats,volume,exerciseHistory,exerciseKey,type ExerciseSet} from '../features/sport/model/workouts';
import styles from '../shared/ui/Diary.module.css';
function describe(s:ExerciseSet){return [s.kg===null?null:s.kg+' кг',s.reps===null?null:s.reps+' повт.',s.minutes===null?null:s.minutes+' мин'].filter(Boolean).join(' × ');}
export function SportPage(){
 const state=useSport(),today=localDate(),week=stats(state.data.entries,today),days=recentDays(today,14);
 const [editing,setEditing]=useState<string|null>(null),[exercise,setExercise]=useState(''),[limit,setLimit]=useState(20);
 const names=[...new Map(state.data.entries.flatMap(w=>w.sets).map(s=>[exerciseKey(s.name),s.name])).values()].sort((a,b)=>a.localeCompare(b,'ru'));
 const history=[...state.data.entries].sort((a,b)=>b.date.localeCompare(a.date));
 return <section><PageHeading title="Спорт" icon="🏋️" description="Тренировки, упражнения и прогресс."/>
 <div className={styles.tiles}>{[{label:'Тренировки за 7 дней',value:week.count},{label:'Время за 7 дней',value:week.minutes===null?'—':week.minutes+' мин'},{label:'Подходы за 7 дней',value:week.sets}].map(t=><div key={t.label} className={styles.tile}><div className={styles.label}>{t.label}</div><div className={styles.value}>{t.value}</div></div>)}</div>
 {week.timed<week.count&&<p className={styles.muted}>Время указано не во всех тренировках.</p>}
 <div className={styles.panel}><h3>Тренировки за 14 дней</h3><StackedBars title="Количество тренировок" labels={days.map(d=>d.slice(5).replace('-','.'))} unit="шт." series={TYPES.map((t,i)=>({label:t,color:['var(--accent)','var(--warn)','var(--ok)','var(--muted)'][i],values:days.map(d=>history.filter(w=>w.date===d&&w.type===t).length)}))}/></div>
 <div className={styles.panel}><h3>Новая тренировка</h3><WorkoutForm day={today}/>{state.error&&<p role="alert" className={styles.error}>{state.error}</p>}</div>
 <div className={styles.panel}><h3>Прогресс упражнения</h3><label className={styles.field}>Упражнение<select value={exercise} onChange={e=>setExercise(e.target.value)}><option value="">Выбери упражнение</option>{names.map(n=><option key={n}>{n}</option>)}</select></label>
 {exercise&&exerciseHistory(history,exercise).map(row=><div className={styles.record} key={row.id}><strong>{row.date}</strong><p>{row.sets.map(describe).join(' · ')}</p><small>Учтённый объём с внешним весом: {volume(row.sets)} кг</small></div>)}</div>
 <h2>История тренировок</h2>{!history.length&&<p>Записей пока нет.</p>}
 {history.slice(0,limit).map(w=><div className={styles.panel} key={w.id}>{editing===w.id?<WorkoutForm day={w.date} entry={w} onDone={()=>setEditing(null)}/>:<><h3>{w.title}</h3><p>{w.date} · {w.type}{w.minutes===null?'':' · '+w.minutes+' мин'}</p><p>{w.sets.length} подходов · учтённый объём {volume(w.sets)} кг{w.kcal===null?'':' · '+w.kcal+' ккал'}{w.bpm===null?'':' · '+w.bpm+' уд/мин'}</p>{w.sets.map(s=><p key={s.id}>{s.name}: {describe(s)}</p>)}{w.notes&&<p>{w.notes}</p>}<div className={styles.actions}><Button size="sm" onClick={()=>setEditing(w.id)}>Изменить тренировку</Button><Button size="sm" variant="danger" onClick={()=>state.remove(w.id)}>В корзину</Button></div></>}</div>)}
 {history.length>limit&&<Button onClick={()=>setLimit(n=>n+20)}>Показать ещё</Button>}
 {!!state.data.trash.length&&<details><summary>Корзина ({state.data.trash.length})</summary>{state.data.trash.map(w=><div className={styles.record} key={w.id}>{w.title} · {w.date} <Button size="sm" onClick={()=>state.restore(w.id)}>Восстановить тренировку</Button></div>)}</details>}
 <div className={styles.panel}><h3>Apple Watch / Apple Health</h3><p>Импорт и синхронизация пока не подключены. Показатели можно вводить вручную.</p></div></section>;
}
