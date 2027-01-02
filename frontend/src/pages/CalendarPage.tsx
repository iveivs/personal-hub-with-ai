import {useSession} from '../features/auth/model/useSession';
import {useState} from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { PageHeading } from '../shared/ui/PageHeading';
import { Button } from '../shared/ui/Button';
import { localDate, isDate } from '../shared/lib/dates';
import { useTasks } from '../features/gtd/model/TaskProvider';
import { TaskList } from '../features/gtd/components/TaskList';
import { weekDays, fortnightDays, monthDays, moveDate, taskSections, type CalendarView } from '../features/calendar/dates';
import {TyuttoriStatus} from '../features/calendar/TyuttoriStatus';
import {groupEvents,ExternalEvent,CalendarStatus,CalendarTrash,DayTimeline,EventList,eventTime,targetFor,useRangeEvents} from '../features/calendar/CalendarEvents';
import {deviceZone,EventDialog,type EditTarget} from '../features/calendar/EventForm';
import {useCalendar} from '../features/calendar/CalendarProvider';
import type {Occurrence} from '../../../shared/calendar/model';
import styles from './CalendarPage.module.css';
import {TaskIntervalDialog,type IntervalTarget} from '../features/calendar/TaskIntervalDialog';

const views = [{id:'day',label:'День'},{id:'week',label:'Неделя'},{id:'fortnight',label:'2 недели'},{id:'month',label:'Месяц'}] as const;
const weekdays = ['Пн','Вт','Ср','Чт','Пт','Сб','Вс'];
const fmt = (date: string, options: Intl.DateTimeFormatOptions) => new Date(date+'T12:00:00').toLocaleDateString('ru-RU', options);
export function CalendarPage() {
  const session=useSession().data,bridge=session?.calendarBridge;
  const [params, setParams] = useSearchParams();
  const today = localDate();
  const rawDay = params.get('date');
  const day = rawDay && isDate(rawDay) ? rawDay : today;
  const view = views.find(v => v.id === params.get('view'))?.id ?? 'day';
  const { tasks } = useTasks();
  const state=useCalendar();
  const [interval,setInterval]=useState<IntervalTarget|null>(null);
  const [editor,setEditor]=useState<EditTarget|'new'|null>(null);
  const select = (date: string, nextView: CalendarView = view) => setParams({ date, view: nextView });
  const dates = view === 'month' ? monthDays(day) : view==='fortnight'?fortnightDays(day):weekDays(day);
  const events=useRangeEvents(dates[0],dates[dates.length-1]);
  const eventsOn=(date:string)=>events.filter(e=>e.startDay<=date&&e.endDay>=date);
  const sections=(date:string)=>taskSections(tasks,date,new Set(eventsOn(date).flatMap(e=>e.taskLink?[e.taskLink.taskId]:[])));
  const edit=(item:Occurrence)=>{if(item.taskLink){setInterval({day,taskId:item.taskLink.taskId});return;}const target=targetFor(state.series,item);if(target)setEditor(target);};
  function agenda(date: string,timeline=false) {
    const items=eventsOn(date),allDay=items.filter(e=>e.fields.allDay),timed=items.filter(e=>!e.fields.allDay);
    return <section key={date} className={styles.agenda}>
      <h2>{view==='week'?<Button aria-pressed={date===day} onClick={()=>select(date,'day')}>{fmt(date,{weekday:'long',day:'numeric',month:'long'})}</Button>:fmt(date,{weekday:'long',day:'numeric',month:'long'})}</h2>
      {allDay.length>0&&<><h3>На весь день</h3><EventList items={allDay} day={date} onEdit={edit}/></>}
      {!state.loading&&!state.failed&&items.length===0&&<p className={styles.empty}>Нет событий.</p>}
      {timeline?<DayTimeline items={timed} day={date} onEdit={edit} onSlot={allDay.length?undefined:h=>setInterval({day:date,start:date+'T'+String(h).padStart(2,'0')+':00',zone:deviceZone()})}/>:timed.length>0&&<EventList items={timed} day={date} onEdit={edit}/>}
      <h3>Срок</h3><TaskList tasks={sections(date).due} emptyText="Нет задач на этот день." intervalDay={date}/>
      <h3>Фокус</h3><TaskList tasks={sections(date).focus} emptyText="Нет задач в фокусе." intervalDay={date}/>
    </section>;
  }
  return <section>
    <PageHeading title="Календарь" icon="📅" />
    <div className={styles.views} role="group" aria-label="Представление календаря">{views.map(v => <Button key={v.id} aria-pressed={view === v.id} variant={view === v.id ? 'primary' : 'default'} onClick={() => select(day,v.id)}>{v.label}</Button>)}</div>
    <div className={styles.toolbar}>
      <Button aria-label="Предыдущий период" onClick={() => select(moveDate(day,view,-1))}>‹</Button>
      <strong aria-live="polite">{view==='week'||view==='fortnight'?fmt(dates[0],{day:'numeric',month:'short'})+' — '+fmt(dates[dates.length-1],{day:'numeric',month:'short',year:'numeric'}):fmt(day,view === 'month' ? {month:'long',year:'numeric'} : {day:'numeric',month:'long',year:'numeric'})}</strong>
      <Button aria-label="Следующий период" onClick={() => select(moveDate(day,view,1))}>›</Button>
      <Button onClick={() => select(today)}>Сегодня</Button>
    </div>
    <Button variant="primary" disabled={state.loading||state.failed||state.busy} onClick={()=>setEditor('new')}>Добавить событие</Button>
    <Button disabled={state.loading||state.failed||state.busy} onClick={()=>setInterval({day})}>Выделить время</Button>
    <p><Link to={'/gtd-summary?mode=morning&date='+day}>Предложить план дня</Link></p>
    <CalendarStatus/>
    <TyuttoriStatus from={dates[0]} to={dates[dates.length-1]} enabled={!!session?.tyuttoriSchedule||state.series.some(s=>!!s.source)}/>
    {view !== 'week' && <div className={styles.grid} aria-label={view === 'month' ? 'Дни месяца' : 'Дни недели'}>
      {weekdays.map(d => <span key={d} className={styles.weekday}>{d}</span>)}
      {dates.map(date => { const {due,focus}=sections(date),linked=eventsOn(date).filter(e=>e.taskLink).length,count=due.length+focus.length+linked,eventCount=eventsOn(date).filter(e=>!e.taskLink).length; return <button key={date} type="button" className={styles.date} data-outside={date.slice(0,7)!==day.slice(0,7) && view==='month'} aria-pressed={date===day} aria-current={date===today?'date':undefined} aria-label={fmt(date,{day:'numeric',month:'long',year:'numeric'}) + ', задач: ' + count+', событий: '+eventCount} onClick={() => select(date)}>{Number(date.slice(8))}<span className={styles.marker} aria-hidden="true">{eventCount>0&&'●'}{due.length>0&&'!'}{(focus.length+linked)>0&&'■'}</span></button>; })}
    </div>}
    {view==='week' ? <>
      <div className={styles.week}>{dates.map(date=>agenda(date))}</div>
      <div className={styles.weekWide}>
        <div className={styles.weekGrid} role="group" aria-label="Расписание недели">
          <div className={styles.weekLabel}>День</div>
          {dates.map(date=><Button key={date} aria-pressed={date===day} aria-current={date===today?'date':undefined} onClick={()=>select(date)}>{fmt(date,{weekday:'short',day:'numeric',month:'numeric'})}</Button>)}
          <div className={styles.weekLabel}>Весь день</div>
          {dates.map(date=><div key={date+'all'} className={styles.weekCell}>
            {eventsOn(date).filter(e=>e.fields.allDay).map(e=><button type="button" className={styles.weekEvent} key={e.seriesId+':'+e.ordinal} onClick={()=>edit(e)}>● {e.fields.title}{e.recurring?' ↻':''}</button>)}
            
          </div>)}
        <div className={styles.weekLabel}>Срок</div>
          {dates.map(date=><div key={date+'due'} className={styles.weekCell}>{sections(date).due.map(t=><button key={t.id} type="button" className={styles.weekTask} onClick={()=>setInterval({day:date,taskId:t.id})}>! {t.title}</button>)}</div>)}
          <div className={styles.weekLabel}>Фокус</div>
          {dates.map(date=><div key={date+'focus'} className={styles.weekCell}>{sections(date).focus.map(t=><button key={t.id} type="button" className={styles.weekTask} onClick={()=>setInterval({day:date,taskId:t.id})}>■ {t.title}</button>)}</div>)}
        </div>
        <div className={styles.weekHours} tabIndex={0} role="region" aria-label="Часы недели">
          {Array.from({length:24},(_,hour)=><div className={styles.weekGrid} key={hour}>
            <span className={styles.weekLabel}>{String(hour).padStart(2,'0')}:00</span>
            {dates.map(date=><div key={date+hour} className={styles.weekCell}>{groupEvents(eventsOn(date).filter(e=>!e.fields.allDay&&Number(eventTime(e,date).slice(0,2))===hour)).map(group=>{const e=group[0];return e.source?<ExternalEvent key={e.seriesId} group={group} day={date} compact/>:<button type="button" className={styles.weekEvent} key={e.seriesId+':'+e.ordinal} onClick={()=>edit(e)}>{eventTime(e,date)} {e.taskLink&&'■ '}{e.fields.title}{e.recurring?' ↻':''}</button>;})}</div>)}
          </div>)}
        </div>
        {agenda(day)}
      </div>
    </> : agenda(day,view==='day')}
    <CalendarTrash/>
    {bridge && <p><a href={`/api/v1/ph26/manage?day=${day}`}>Доступ ChatGPT и Dot</a></p>}
    <p><Link to="/tasks/calendar">Все календарные задачи, включая просроченные и без даты</Link></p>
    {interval&&<TaskIntervalDialog target={interval} close={()=>setInterval(null)}/>}
    {editor&&<EventDialog day={day} target={editor==='new'?undefined:editor} close={()=>setEditor(null)}/>}
  </section>;
}
