import {Link} from 'react-router-dom';
import {useSport} from '../model/SportProvider';
import {stats} from '../model/workouts';
import styles from '../../../shared/ui/Diary.module.css';
export function SportSummary({day}:{day:string}){const {data,error}=useSport(),s=stats(data.entries,day,1);return <div className={styles.tile}><div className={styles.label}>Спорт за день</div><div className={styles.value}>{s.count?s.count+' трен.':'—'}</div><div className={styles.muted}>{s.minutes===null?'Время не внесено':s.minutes+' мин'+(s.timed<s.count?' (частично)':'')}</div><Link to="/sport">Дневник спорта</Link>{error&&<p role="alert">{error}</p>}</div>;}
