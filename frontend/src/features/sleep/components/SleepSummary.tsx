import {Link} from 'react-router-dom';
import {useSleep} from '../model/SleepProvider';
import {sleepOf,sleepTotal,formatMinutes,sleepMinutes} from '../model/sleep';
import styles from '../../../shared/ui/Diary.module.css';
export function SleepSummary({day,className=""}:{day:string;className?:string}){
 const {data,error}=useSleep(),entries=sleepOf(data.entries,day),rating=data.ratings?.find(r=>r.day===day)?.rating,goal=data.goal?.minutes,total=sleepTotal(entries,day);
 return <div className={[styles.tile,className].filter(Boolean).join(" ")}><div className={styles.label}>Сон за сутки</div><div className={styles.value}>{entries.length?(entries.some(e=>e.approximate)?'≈ ':'')+formatMinutes(total):'—'}</div>
 <div className={styles.muted}>{entries.length?entries.map(s=>s.start&&s.end?s.start.slice(11)+'–'+s.end.slice(11):formatMinutes(sleepMinutes(s))).join(' · '):'Не внесён'}</div>
 {rating!=null&&<div>Самочувствие: {rating}/5</div>}{goal!=null&&entries.length>0&&<div>От цели: {formatMinutes(total-goal)}</div>}<Link to="/sleep">Дневник сна</Link>{error&&<p role="alert">{error}</p>}</div>;
}
