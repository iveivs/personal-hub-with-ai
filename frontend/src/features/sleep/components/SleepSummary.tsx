import { Link } from 'react-router-dom';
import { useSleep } from '../model/SleepProvider';
import { sleepOf, sleepTotal, formatMinutes } from '../model/sleep';
import styles from '../../../shared/ui/Diary.module.css';
export function SleepSummary({ day }: { day:string }) {
 const {data,error}=useSleep(); const entries=sleepOf(data.entries,day);
 return <div className={styles.tile}><div className={styles.label}>Сон за сутки</div><div className={styles.value}>{entries.length ? formatMinutes(sleepTotal(entries,day)) : '—'}</div><div className={styles.muted}>{entries.length ? entries.map(s=>s.start.slice(11)+'–'+s.end.slice(11)).join(' · ') : 'Не внесён'}</div><Link to="/sleep">Дневник сна</Link>{error&&<p role="alert">{error}</p>}</div>;
}
