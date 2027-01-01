import {Link} from 'react-router-dom';
import {useSport} from '../model/SportProvider';
import {activityStats} from '../model/workouts';
import styles from '../../../shared/ui/Diary.module.css';
export function SportSummary({day,className=""}:{day:string;className?:string}){const {data,error}=useSport(),s=activityStats(data.entries,{from:day,to:day}).summary;return <div className={[styles.tile,className].filter(Boolean).join(" ")}><div className={styles.label}>Активность за день</div><div className={styles.value}>{s.count?s.training.count+' трен. · '+s.other.count+' других':'—'}</div><div className={styles.muted}>{s.minutes===null?'Время не внесено':s.minutes+' мин'+(s.timed<s.count?' (частично)':'')}</div><Link to="/sport">Дневник спорта</Link>{error&&<p role="alert">{error}</p>}</div>;}
