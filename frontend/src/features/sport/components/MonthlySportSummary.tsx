import { monthlyStats } from '../model/monthlyStats';
import type { Workout } from '../model/workouts';
import styles from '../../../shared/ui/Diary.module.css';

const format = (v:number) => new Intl.NumberFormat('ru-RU',{maximumFractionDigits:1}).format(v);
export function MonthlySportSummary({entries,month}:{entries:readonly Workout[];month:string}) {
  const s = monthlyStats(entries,month);
  const tiles = [
    {label:'Тренировки',value:s.count},
    {label:'Тренировочных дней',value:s.days},
    {label:'Общее время',value:s.minutes===null?'—':format(s.minutes)+' мин'},
    {label:'Подходы',value:s.sets},
    {label:'Разные упражнения',value:s.exercises},
    {label:'Учтённый объём',value:s.volume===null?'—':format(s.volume)+' кг'},
  ];
  return <section aria-label="Статистика за месяц">
    <div className={styles.tiles}>{tiles.map(t=><div key={t.label} className={styles.tile}>
      <div className={styles.label}>{t.label}</div><div className={styles.value}>{t.value}</div>
    </div>)}</div>
    {s.timed<s.count&&<p className={styles.muted}>Продолжительность указана у {s.timed} из {s.count} тренировок.</p>}
    <div className={styles.panel}><h3>По видам тренировок</h3>
      {s.types.map(t=><div className={styles.record} key={t.type}>{t.type}: <strong>{t.count}</strong></div>)}
      <p className={styles.muted}>Объём — сумма известного внешнего веса × повторения. Не учитывает собственный вес или неизвестную нагрузку.</p>
    </div>
  </section>;
}
