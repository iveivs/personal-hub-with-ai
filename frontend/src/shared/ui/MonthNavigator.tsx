import { Button } from './Button';
import { shiftMonth, monthLabel } from '../lib/dates';
import styles from './Diary.module.css';

export function MonthNavigator({month,current,available,onChange}: {
  month:string;current:string;available:readonly string[];onChange:(month:string)=>void;
}) {
  const options = [...new Set([current,month,...available])].filter(m => m <= current).sort().reverse();
  return <div className={styles.actions}>
    <Button aria-label="Предыдущий месяц" onClick={()=>onChange(shiftMonth(month,-1))}>←</Button>
    <label className={styles.field}>Месяц<select aria-label="Месяц статистики" value={month} onChange={e=>onChange(e.target.value)}>
      {options.map(m=><option key={m} value={m}>{monthLabel(m)}</option>)}
    </select></label>
    <Button aria-label="Следующий месяц" disabled={month>=current} onClick={()=>onChange(shiftMonth(month,1))}>→</Button>
    {month!==current&&<Button onClick={()=>onChange(current)}>Текущий месяц</Button>}
  </div>;
}
