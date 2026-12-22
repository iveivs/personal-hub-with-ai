import { Button } from './Button';
import { shiftMonth, monthLabel } from '../lib/dates';
import { Field, Select } from './Primitives';
import styles from './MonthNavigator.module.css';

export function MonthNavigator({month,current,available,onChange}: {
  month:string;current:string;available:readonly string[];onChange:(month:string)=>void;
}) {
  const options = [...new Set([current,month,...available])].filter(m => m <= current).sort().reverse();
  return <div className={styles.navigator}>
    <Field label="Месяц">{props => <div className={styles.row}>
      <Button className={styles.arrow} aria-label="Предыдущий месяц" onClick={()=>onChange(shiftMonth(month,-1))}>←</Button>
      <Select {...props} className={styles.select} aria-label="Месяц статистики" value={month} onChange={e=>onChange(e.target.value)}>
        {options.map(m=><option key={m} value={m}>{monthLabel(m)}</option>)}
      </Select>
      <Button className={styles.arrow} aria-label="Следующий месяц" disabled={month>=current} onClick={()=>onChange(shiftMonth(month,1))}>→</Button>
    </div>}</Field>
    {month!==current&&<Button className={styles.reset} onClick={()=>onChange(current)}>Текущий месяц</Button>}
  </div>;
}
