import {useState} from 'react';
import {activityStats,type Workout} from '../model/workouts';
import {labels,periodRange,type Range} from '../../../../../shared/activity/model';
import styles from '../../../shared/ui/Diary.module.css';
const ranges:[Range,string][]=[['day','День'],['rolling7','Последние 7 дней'],['rolling30','Последние 30 дней'],['rolling90','Последние 90 дней'],['rolling180','Последние 180 дней'],['rolling365','Последние 365 дней'],['week','Календарная неделя'],['month','Календарный месяц'],['quarter','Квартал'],['halfyear','Полугодие'],['year','Год'],['all','Весь период']];
const format=(v:number|null)=>v===null?'—':new Intl.NumberFormat('ru-RU',{maximumFractionDigits:1}).format(v);
export function MonthlySportSummary({entries,month,today}:{entries:readonly Workout[];month:string;today:string}){
 const [range,setRange]=useState<Range>('month'),[anchor,setAnchor]=useState(today);
 const effective=range==='month'?month+'-01':anchor,{summary:s,days}=activityStats(entries,periodRange(range,effective));
 return <section aria-label="Статистика активности">
 <div className={styles.fields}><label className={styles.field}>Период<select value={range} onChange={e=>setRange(e.target.value as Range)}>{ranges.map(([k,label])=><option key={k} value={k}>{label}</option>)}</select></label>{range!=='month'&&range!=='all'&&<label className={styles.field}>Опорная дата<input type="date" value={anchor} onChange={e=>{if(e.target.value)setAnchor(e.target.value);}}/></label>}</div>
 <div className={styles.tiles}>{[{label:'Тренировки',value:s.training.count},{label:'Другие активности',value:s.other.count},{label:'Дней с записями',value:s.days},{label:'Известное время тренировок',value:format(s.training.minutes)+' мин'},{label:'Известное время других активностей',value:format(s.other.minutes)+' мин'},{label:'Измерения с оценкой',value:s.approximateActivities}].map(t=><div key={t.label} className={styles.tile}><div className={styles.label}>{t.label}</div><div className={styles.value}>{t.value}</div></div>)}</div>
 <p className={styles.muted}>Продолжительность известна у {s.timed} из {s.count} записей. Дни без записей не означают отсутствие активности.</p>
 <div className={styles.panel}><h3>По видам</h3>{s.types.map(t=><div className={styles.record} key={t.type}>{labels[t.type]}: {t.count} · {format(t.minutes)} мин ({t.timed}/{t.count} с длительностью)</div>)}
 <h3>Группы мышц</h3>{s.groups.length?s.groups.map(g=><div className={styles.record} key={g.key}>{g.name}: {g.count}</div>):<p>Нет известных групп.</p>}<p className={styles.muted}>Силовых записей без группы: {s.unknownStrengthGroups}.</p>
 <details><summary>Динамика упражнений и активности</summary>{days.map(d=><div className={styles.record} key={d.day}><strong>{d.day} · {d.count} записей · {format(d.minutes)} мин ({d.timed}/{d.count})</strong>{d.exercises.map(e=><p key={e.key}>{e.name} · подходов {e.sets} · повторений известно {format(e.totalReps)} ({e.knownReps}/{e.sets}) · max кг {format(e.maxKg)} ({e.knownKg}/{e.sets})</p>)}</div>)}</details>
 </div></section>;
}
