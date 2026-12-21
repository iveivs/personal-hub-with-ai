import { useState } from 'react';
import { Button } from '../../../shared/ui/Button';
import { useMetrics } from '../model/MetricsProvider';
import { emptyMetric } from '../model/metrics';
import styles from '../../../shared/ui/Diary.module.css';
type TextFields={wellbeing:string;summary:string};
type Draft={value:TextFields;baseline:TextFields};
export function DailyCheckIn({ day, onSaved }: {day:string;onSaved?:()=>void}) {
  const state=useMetrics(),metric=state.data[day]??emptyMetric();
  const [draft,setDraft]=useState<Draft|null>(null);
  const fields={wellbeing:metric.wellbeing,summary:metric.summary};
  const text=draft?.value??fields;
  const changed=!!draft&&(draft.baseline.wellbeing!==fields.wellbeing||draft.baseline.summary!==fields.summary);
  function edit(key:keyof TextFields,value:string){setDraft(current=>({baseline:current?.baseline??fields,value:{...(current?.value??fields),[key]:value}}));}
  return <div className={styles.panel}>
    <h3>Самочувствие</h3><div className={styles.label}>Энергия: 1 — нет сил, 5 — отлично</div>
    <div className={styles.actions} role="group" aria-label="Энергия от 1 до 5">{[1,2,3,4,5].map(n=><Button key={n} variant={metric.energy===n?'primary':'default'} aria-pressed={metric.energy===n} onClick={()=>state.patch(day,{energy:metric.energy===n?null:n})}>{n}</Button>)}</div>
    <form className={styles.form} onSubmit={async e=>{e.preventDefault();if(!changed&&await state.patch(day,text)){setDraft(null);onSaved?.();}}}>
      <label className={styles.field}>Как ты сегодня?<textarea aria-label="Самочувствие" rows={2} value={text.wellbeing} onChange={e=>edit('wellbeing',e.target.value)}/></label>
      <label className={styles.field}>Итог дня<textarea aria-label="Итог дня" rows={2} value={text.summary} onChange={e=>edit('summary',e.target.value)}/></label>
      {changed&&<p role="alert" className={styles.error}>Текст изменился на другом устройстве. Скопируй черновик перед загрузкой новой записи.</p>}
      <div className={styles.actions}><Button type="submit" variant="primary" disabled={changed}>Сохранить самочувствие</Button>{changed&&<Button onClick={()=>setDraft(null)}>Открыть обновлённый текст</Button>}</div>
    </form>
    {state.error && <p role="alert" className={styles.error}>{state.error}</p>}
  </div>;
}
