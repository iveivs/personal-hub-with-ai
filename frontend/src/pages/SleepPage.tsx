import { useState } from 'react';
import { PageHeading } from '../shared/ui/PageHeading';
import { Button } from '../shared/ui/Button';
import { StackedBars } from '../shared/ui/StackedBars';
import { localDate, recentDays } from '../shared/lib/dates';
import { useSleep } from '../features/sleep/model/SleepProvider';
import { SLEEP_TYPES, sleepStats, sleepOf, sleepTotal, sleepMinutes, formatMinutes } from '../features/sleep/model/sleep';
import { SleepForm } from '../features/sleep/components/SleepForm';
import { SleepSummary } from '../features/sleep/components/SleepSummary';
import styles from '../shared/ui/Diary.module.css';
export function SleepPage() {
  const state=useSleep();const entries=state.data.entries;const today=localDate();
  const stats=sleepStats(entries,today), days=recentDays(today,14);
  const [editing,setEditing]=useState<string|null>(null),[limit,setLimit]=useState(21);
  const groups=[...new Set(entries.map(s=>s.day))].sort().reverse();
  return <section><PageHeading title="Сон" icon="🌙" description="Ночной сон, досып и дневной сон. Ночь относится к дате пробуждения."/>
    <div className={styles.tiles}><SleepSummary day={today}/><div className={styles.tile}><div className={styles.label}>В среднем за 7 дней</div><div className={styles.value}>{stats.average===null?'—':formatMinutes(stats.average)}</div><div className={styles.muted}>Дней с записями: {stats.count}</div></div><div className={styles.tile}><div className={styles.label}>Средний отбой</div><div className={styles.value}>{stats.bedtime??'—'}</div></div></div>
    <div className={styles.panel}><h3>Сон по дням, часов</h3><StackedBars labels={days.map(d=>d.slice(5).replace('-','.'))} title="Сон за последние 14 дней" unit="ч" series={SLEEP_TYPES.map((t,i)=>({label:t.label,color:['var(--accent)','var(--nap)','var(--warn)'][i],values:days.map(d=>{const day=sleepOf(entries,d);return day.length?day.filter(s=>s.type===t.value).reduce((sum,s)=>sum+sleepMinutes(s)/60,0):null;})}))}/><p className={styles.muted}>Пустые дни — нет записей, а не ноль часов сна.</p></div>
    <div className={styles.panel}><h3>Добавить отрезок сна</h3><SleepForm/>{state.error&&<p role="alert" className={styles.error}>{state.error}</p>}</div>
    <h2>История</h2>{!groups.length&&<p>Записей сна пока нет.</p>}
    {groups.slice(0,limit).map(day=><section key={day} className={styles.panel}><h3>{day} · {formatMinutes(sleepTotal(entries,day))}</h3>{sleepOf(entries,day).map(s=><div key={s.id} className={styles.record}>{editing===s.id?<SleepForm entry={s} onDone={()=>setEditing(null)}/>:<><strong>{s.start.slice(11)} → {s.end.slice(11)} · {formatMinutes(sleepMinutes(s))}</strong><p>{SLEEP_TYPES.find(t=>t.value===s.type)?.label}{s.quality?' · '+s.quality+'/5':''}</p>{s.notes&&<p>{s.notes}</p>}<div className={styles.actions}><Button size="sm" onClick={()=>setEditing(s.id)}>Изменить сон</Button><Button size="sm" variant="danger" onClick={()=>state.remove(s.id)}>В корзину</Button></div></>}</div>)}</section>)}
    {groups.length>limit&&<Button onClick={()=>setLimit(n=>n+21)}>Показать ещё</Button>}
    {!!state.data.trash.length&&<details><summary>Корзина ({state.data.trash.length})</summary>{state.data.trash.map(s=><div key={s.id} className={styles.record}>{s.day} · {formatMinutes(sleepMinutes(s))} <Button size="sm" onClick={()=>state.restore(s.id)}>Восстановить сон</Button></div>)}</details>}
  </section>;
}
