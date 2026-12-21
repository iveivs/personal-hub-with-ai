import { Link, useSearchParams } from 'react-router-dom';
import { PageHeading } from '../shared/ui/PageHeading';
import { Button } from '../shared/ui/Button';
import { localDate, isDate } from '../shared/lib/dates';
import { useTasks } from '../features/gtd/model/TaskProvider';
import { TaskList } from '../features/gtd/components/TaskList';
import { weekDays, monthDays, moveDate, scheduledTasks, type CalendarView } from '../features/calendar/dates';
import styles from './CalendarPage.module.css';

const views = [{id:'day',label:'День'},{id:'week',label:'Неделя'},{id:'month',label:'Месяц'}] as const;
const weekdays = ['Пн','Вт','Ср','Чт','Пт','Сб','Вс'];
const fmt = (date: string, options: Intl.DateTimeFormatOptions) => new Date(date+'T12:00:00').toLocaleDateString('ru-RU', options);
export function CalendarPage() {
  const [params, setParams] = useSearchParams();
  const today = localDate();
  const rawDay = params.get('date');
  const day = rawDay && isDate(rawDay) ? rawDay : today;
  const view = views.find(v => v.id === params.get('view'))?.id ?? 'day';
  const { tasks } = useTasks();
  const select = (date: string, nextView: CalendarView = view) => setParams({ date, view: nextView });
  const dates = view === 'month' ? monthDays(day) : weekDays(day);
  function agenda(date: string) {
    return <section key={date} className={styles.agenda}>
      <h2>{fmt(date,{weekday:'long',day:'numeric',month:'long'})}</h2>
      <TaskList tasks={scheduledTasks(tasks,date)} emptyText="Нет задач на этот день." />
    </section>;
  }
  return <section>
    <PageHeading title="Календарь" icon="📅" />
    <div className={styles.views} aria-label="Представление календаря">{views.map(v => <Button key={v.id} aria-pressed={view === v.id} variant={view === v.id ? 'primary' : 'default'} onClick={() => select(day,v.id)}>{v.label}</Button>)}</div>
    <div className={styles.toolbar}>
      <Button aria-label="Предыдущий период" onClick={() => select(moveDate(day,view,-1))}>‹</Button>
      <strong aria-live="polite">{fmt(day,view === 'month' ? {month:'long',year:'numeric'} : {day:'numeric',month:'long',year:'numeric'})}</strong>
      <Button aria-label="Следующий период" onClick={() => select(moveDate(day,view,1))}>›</Button>
      <Button onClick={() => select(today)}>Сегодня</Button>
    </div>
    {view !== 'week' && <div className={styles.grid} aria-label={view === 'month' ? 'Дни месяца' : 'Дни недели'}>
      {weekdays.map(d => <span key={d} className={styles.weekday}>{d}</span>)}
      {dates.map(date => { const count = scheduledTasks(tasks,date).length; return <button key={date} type="button" className={styles.date} data-outside={date.slice(0,7)!==day.slice(0,7) && view==='month'} aria-pressed={date===day} aria-current={date===today?'date':undefined} aria-label={fmt(date,{day:'numeric',month:'long',year:'numeric'}) + ', задач: ' + count} onClick={() => select(date)}>{Number(date.slice(8))}{count>0 && <span className={styles.marker} aria-hidden="true">■ {count}</span>}</button>; })}
    </div>}
    {view==='week' ? <>
      <div className={styles.week}>{dates.map(agenda)}</div>
      <div className={styles.weekWide}>
        <div className={styles.weekColumns}>{dates.map(date => <button key={date} type="button" className={styles.weekColumn} aria-pressed={date === day} aria-current={date === today ? 'date' : undefined} onClick={() => select(date)}>
          <strong>{fmt(date,{weekday:'short',day:'numeric',month:'numeric'})}</strong>
          {scheduledTasks(tasks,date).map(task => <span key={task.id}>■ {task.title}</span>)}
          {!scheduledTasks(tasks,date).length && <span>—</span>}
        </button>)}</div>
        {agenda(day)}
      </div>
    </> : agenda(day)}
    <p><Link to="/tasks/calendar">Все календарные задачи, включая просроченные и без даты</Link></p>
  </section>;
}
