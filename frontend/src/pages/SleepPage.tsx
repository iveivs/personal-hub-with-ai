import {useState} from 'react';
import {PageHeading} from '../shared/ui/PageHeading';
import {Button} from '../shared/ui/Button';
import {StackedBars} from '../shared/ui/StackedBars';
import {useSleep} from '../features/sleep/model/SleepProvider';
import {SLEEP_TYPES,sleepOf,sleepTotal,sleepMinutes,formatMinutes,moscowToday,periodRange,summarizeSleep,type Rating} from '../features/sleep/model/sleep';
import type {SleepRange} from '../../../shared/sleep/model';
import {SleepForm} from '../features/sleep/components/SleepForm';
import {SleepSummary} from '../features/sleep/components/SleepSummary';
import styles from '../shared/ui/Diary.module.css';
const ranges:[SleepRange,string][]=[['day','День'],['rolling7','Последние 7 дней'],['rolling30','Последние 30 дней'],['rolling90','Последние 90 дней'],['rolling180','Последние 180 дней'],['rolling365','Последние 365 дней'],['week','Календарная неделя'],['month','Календарный месяц'],['quarter','Квартал'],['halfyear','Полугодие'],['year','Год'],['all','Весь период']];
function DayControls({day}:{day:string}){
 const state=useSleep(),current=state.data.ratings?.find(r=>r.day===day),goal=state.data.goal??{minutes:null,version:null};
 const [rating,setRating]=useState(current?.rating??null),[minutes,setMinutes]=useState<string>(goal.minutes===null?'':String(goal.minutes)),[busy,setBusy]=useState(false);
 const [ratingVersion,setRatingVersion]=useState(current?.version??null),[goalVersion,setGoalVersion]=useState(goal.version);
 return <div className={styles.panel}><div className={styles.fields}>
  <form className={styles.form} onSubmit={async e=>{e.preventDefault();if(rating===null&&current?.rating!=null&&!window.confirm('Удалить оценку за '+day+'?'))return;setBusy(true);try{await state.setRating(day,rating,ratingVersion);}finally{setBusy(false);}}}>
   <label className={styles.field}>Самочувствие за день<select value={rating??''} onChange={e=>{setRating(e.target.value?Number(e.target.value) as Rating:null);setRatingVersion(current?.version??null);}}><option value="">Не оценено</option>{[1,2,3,4,5].map(n=><option key={n} value={n}>{n}/5</option>)}</select></label>
   <Button type="submit" disabled={busy||rating===(current?.rating??null)}>Сохранить оценку</Button>
  </form>
  <form className={styles.form} onSubmit={async e=>{e.preventDefault();setBusy(true);try{await state.setGoal(minutes?Number(minutes):null,goalVersion);}finally{setBusy(false);}}}>
   <label className={styles.field}>Суточная цель, мин<input type="number" inputMode="numeric" min="1" max="1440" placeholder="Не задана" value={minutes} onChange={e=>{setMinutes(e.target.value);setGoalVersion(goal.version);}}/></label><Button type="submit" disabled={busy||(minutes?Number(minutes):null)===goal.minutes}>Сохранить цель</Button>
  </form>
 </div></div>;
}
export function SleepPage(){
 const state=useSleep(),entries=state.data.entries,today=moscowToday();
 const [day,setDay]=useState(today),[range,setRange]=useState<SleepRange>('rolling7'),[editing,setEditing]=useState<string|null>(null),[limit,setLimit]=useState(21);
 const {summary,days}=summarizeSleep(entries,state.data.ratings??[],state.data.goal?.minutes??null,periodRange(range,day));
 const chart=days.slice(-31),groups=[...new Set(entries.map(s=>s.day))].sort().reverse();
 const value=(n:number|null)=>n===null?'—':formatMinutes(n);
 return <section><PageHeading title="Сон" icon="🌙" description="Основной и дополнительный сон · дата пробуждения"/>
  <label className={styles.field}>День<input type="date" value={day} onChange={e=>{if(e.target.value)setDay(e.target.value);}}/></label>
  <div className={styles.tiles}><SleepSummary day={day}/></div>
  <DayControls key={day} day={day}/>
  <div className={styles.panel}><h3>Добавить сон</h3><SleepForm key={day} day={day}/>{state.error&&<p role="alert" className={styles.error}>{state.error}</p>}</div>
  <div className={styles.panel}><h3>Статистика</h3><label className={styles.field}>Период<select value={range} onChange={e=>setRange(e.target.value as SleepRange)}>{ranges.map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
   <div className={styles.tiles}><div className={styles.tile}><div className={styles.label}>Средний сон</div><div className={styles.value}>{summary.approximateDays?'≈ ':''}{value(summary.averageMinutes)}</div><div className={styles.muted}>Дней с записью: {summary.count}</div></div>
    <div className={styles.tile}><div className={styles.label}>Среднее самочувствие</div><div className={styles.value}>{summary.averageRating===null?'—':summary.averageRating.toFixed(1)+' / 5'}</div><div className={styles.muted}>Оценок: {summary.ratingCount}</div></div>
    <div className={styles.tile}><div className={styles.label}>Среднее отклонение от цели</div><div className={styles.value}>{value(summary.averageGoalDeviationMinutes)}</div></div></div>
   {chart.length>0?<><StackedBars labels={chart.map(d=>d.day.slice(5))} title="Длительность по последним 31 учтённым дням периода" unit="ч" series={SLEEP_TYPES.map((t,i)=>({label:t.label,color:['var(--accent)','var(--nap)','var(--warn)'][i],values:chart.map(d=>d.totalMinutes===null?null:sleepOf(entries,d.day).filter(s=>s.type===t.value).reduce((sum,s)=>sum+sleepMinutes(s)/60,0))}))}/>
    <p className={styles.muted}>Пропуски исключены из среднего. Приблизительных дней: {summary.approximateDays}.</p>
    <details><summary>Динамика известных времён</summary>{days.filter(d=>d.knownTimes.length).map(d=><div key={d.day} className={styles.record}>{d.day}: {d.knownTimes.map(t=>(t.approximate?'≈ ':'')+t.start+' — '+t.end+' ('+t.timezone+')').join(' · ')}</div>)}</details></>:<p>Нет записей за этот период.</p>}
  </div>
  <h2>История</h2>{!groups.length&&<p>Записей сна пока нет.</p>}
  {groups.slice(0,limit).map(date=><section key={date} className={styles.panel}><h3>{date} · {formatMinutes(sleepTotal(entries,date))}</h3>{sleepOf(entries,date).map(s=><div key={s.id} className={styles.record}>{editing===s.id?<SleepForm entry={s} onDone={()=>setEditing(null)}/>:<>
    <strong>{s.approximate?'≈ ':''}{s.start&&s.end?s.start+' → '+s.end+' · ':''}{formatMinutes(sleepMinutes(s))}</strong><p>{SLEEP_TYPES.find(t=>t.value===s.type)?.label} · {s.timezone}{s.awakeMinutes===null?' · перерыв неизвестен':' · бодрствование '+s.awakeMinutes+' мин'}</p>{s.notes&&<p>{s.notes}</p>}
    <div className={styles.actions}><Button size="sm" onClick={()=>setEditing(s.id)}>Изменить сон</Button><Button size="sm" variant="danger" onClick={()=>{if(window.confirm('В корзину: '+s.day+' · '+formatMinutes(sleepMinutes(s))+'?'))void state.remove(s.id);}}>В корзину</Button></div></>}</div>)}</section>)}
  {groups.length>limit&&<Button onClick={()=>setLimit(n=>n+21)}>Показать ещё</Button>}
  {!!state.data.trash.length&&<details><summary>Корзина ({state.data.trash.length})</summary>{state.data.trash.map(s=><div key={s.id} className={styles.record}>{s.day} · {formatMinutes(sleepMinutes(s))} <Button size="sm" onClick={()=>state.restore(s.id)}>Восстановить сон</Button></div>)}</details>}
 </section>;
}
