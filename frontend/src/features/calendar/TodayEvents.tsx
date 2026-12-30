import {Link} from 'react-router-dom';
import {useRangeEvents,eventTime,CalendarStatus,groupEvents,externalTitle} from './CalendarEvents';
import {useCalendar} from './CalendarProvider';
export function TodayEvents({day}:{day:string}){
 const items=useRangeEvents(day,day),state=useCalendar();
 return <section><h2>События сегодня</h2><CalendarStatus/>{items.length?<div>{groupEvents(items).map(group=>{const e=group[0];return <p key={e.seriesId+':'+e.ordinal}>{eventTime(e,day)} — {e.source?externalTitle(group)+' · Tyuttori (только чтение)':e.fields.title}</p>;})}</div>:!state.loading&&!state.failed&&<p>Нет событий.</p>}<Link to={'/calendar?date='+day+'&view=day'}>Открыть календарь</Link></section>;
}
