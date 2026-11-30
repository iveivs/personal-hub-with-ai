import { useState } from 'react';
import { Button } from '../../../shared/ui/Button';
import { useMetrics } from '../model/MetricsProvider';
import { emptyMetric } from '../model/metrics';
import styles from '../../../shared/ui/Diary.module.css';
export function DailyCheckIn({ day }: {day:string}) {
  const state=useMetrics();const metric=state.data[day] ?? emptyMetric();
  const [well,setWell]=useState(metric.wellbeing),[summary,setSummary]=useState(metric.summary);
  return <div className={styles.panel}>
    <h3>Самочувствие</h3><div className={styles.label}>Энергия: 1 — нет сил, 5 — отлично</div>
    <div className={styles.actions} role="group" aria-label="Энергия от 1 до 5">{[1,2,3,4,5].map(n=><Button key={n} variant={metric.energy===n?'primary':'default'} aria-pressed={metric.energy===n} onClick={()=>state.patch(day,{energy:metric.energy===n?null:n})}>{n}</Button>)}</div>
    <form className={styles.form} onSubmit={e=>{e.preventDefault();state.patch(day,{wellbeing:well,summary});}}>
      <label className={styles.field}>Как ты сегодня?<textarea aria-label="Самочувствие" rows={2} value={well} onChange={e=>setWell(e.target.value)}/></label>
      <label className={styles.field}>Итог дня<textarea aria-label="Итог дня" rows={2} value={summary} onChange={e=>setSummary(e.target.value)}/></label>
      <div className={styles.actions}><Button type="submit" variant="primary">Сохранить самочувствие</Button></div>
    </form>
    {state.error && <p role="alert" className={styles.error}>{state.error}</p>}
  </div>;
}
