import {Button} from './Button';
import {shiftDate} from '../lib/dates';
import styles from './Diary.module.css';
export function DayNavigator({day,today,onChange}:{day:string;today:string;onChange:(value:string)=>void}){
 return <div className={styles.actions}><Button aria-label="Предыдущий день" onClick={()=>onChange(shiftDate(day,-1))}>←</Button><label className={styles.field}>Дата<input aria-label="Дата дневника" type="date" value={day} max={today} onChange={e=>{if(e.target.value&&e.target.value<=today)onChange(e.target.value);}}/></label><Button aria-label="Следующий день" disabled={day>=today} onClick={()=>onChange(shiftDate(day,1))}>→</Button>{day!==today&&<Button onClick={()=>onChange(today)}>К сегодня</Button>}</div>;
}
