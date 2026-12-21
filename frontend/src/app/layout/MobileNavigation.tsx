import { useEffect, useRef, useState, type ReactNode } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { routeGroups } from '../routes';
import { ThemeSwitcher } from '../../shared/theme/ThemeSwitcher';
import { Button } from '../../shared/ui/Button';
import { QuickCapture } from '../../features/gtd/components/QuickCapture';
import { SleepForm } from '../../features/sleep/components/SleepForm';
import { MealForm } from '../../features/nutrition/components/MealForm';
import { WorkoutForm } from '../../features/sport/components/WorkoutForm';
import { FinanceForm } from '../../features/finance/components/FinanceForm';
import { RemoteSleepProvider } from '../../features/sleep/model/RemoteSleepProvider';
import { RemoteNutritionProvider } from '../../features/nutrition/model/RemoteNutritionProvider';
import { RemoteSportProvider } from '../../features/sport/model/RemoteSportProvider';
import { RemoteFinanceProvider } from '../../features/finance/model/RemoteFinanceProvider';
import { DailyCheckIn } from '../../features/metrics/components/DailyCheckIn';
import { RemoteMetricsProvider } from '../../features/metrics/model/RemoteMetricsProvider';
import { AccountActions } from '../../features/auth/components/SessionGate';
import { EventForm } from '../../features/calendar/EventForm';
import { useCalendar } from '../../features/calendar/CalendarProvider';
import { localDate, isDate } from '../../shared/lib/dates';
import styles from './MobileNavigation.module.css';

type Sheet = 'add' | 'tasks' | 'more';
const taskRoutes = routeGroups.filter(g => g.id === 'gtd' || g.id === 'archive').flatMap(g => [...g.routes]).filter(r => r.path !== '/calendar');
const moreRoutes = routeGroups.filter(g => g.id === 'diary' || g.id === 'tools').flatMap(g => [...g.routes]);
const addOptions = [{id:'task',label:'Задача',icon:'📥'}, {id:'event',label:'Событие',icon:'📅'}, {id:'sleep',label:'Сон',icon:'🌙'}, {id:'nutrition',label:'Питание',icon:'🍽'}, {id:'sport',label:'Тренировка',icon:'🏋️'}, {id:'finance',label:'Финансы',icon:'💰'}, {id:'metrics',label:'Самочувствие',icon:'☀️'}] as const;
type AddKind = typeof addOptions[number]['id'];

export function MobileNavigation({ open }: { open: (s: Sheet) => void }) {
  const { pathname } = useLocation();
  return <nav className={styles.bottom} aria-label="Основная навигация">
    <NavLink to="/" end><span aria-hidden="true">☀️</span>Сегодня</NavLink>
    <NavLink to="/calendar"><span aria-hidden="true">📅</span>Календарь</NavLink>
    <button className={styles.add} onClick={() => open('add')}><span aria-hidden="true">+</span>Добавить</button>
    <button aria-pressed={(pathname === '/tasks/calendar' || taskRoutes.some(r => r.path === pathname))} onClick={() => open('tasks')}><span aria-hidden="true">✓</span>Задачи</button>
    <button aria-pressed={moreRoutes.some(r => r.path === pathname)} onClick={() => open('more')}><span aria-hidden="true">⋯</span>Ещё</button>
  </nav>;
}

export function MobileSheet({ kind, server, close }: { kind: Sheet; server: boolean; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [selection, setSelection] = useState<AddKind | null>(null);
  const { busy } = useCalendar();
  const { search, pathname } = useLocation();
  const proposed = new URLSearchParams(search).get('date');
  const day = pathname === '/calendar' && proposed && isDate(proposed) ? proposed : localDate();
  const diaryDay=day>localDate()?localDate():day;
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  const title = kind === 'tasks' ? 'Задачи' : kind === 'more' ? 'Ещё' : selection ? addOptions.find(r => r.id === selection)?.label : 'Добавить';
  let form: ReactNode = null;
  switch (selection) {
    case 'event': form = <EventForm day={day} onDone={close}/>; break;
    case 'task': form = <QuickCapture keyboardShortcut={false} onDone={close} />; break;
    case 'sleep': form = <SleepForm day={diaryDay} onDone={close}/>; if (server) form = <RemoteSleepProvider>{form}</RemoteSleepProvider>; break;
    case 'nutrition': form = <MealForm day={diaryDay} onDone={close}/>; if (server) form = <RemoteNutritionProvider>{form}</RemoteNutritionProvider>; break;
    case 'sport': form = <WorkoutForm day={diaryDay} onSaved={close}/>; if (server) form = <RemoteSportProvider>{form}</RemoteSportProvider>; break;
    case 'metrics': form = <DailyCheckIn day={diaryDay} onSaved={close}/>; if (server) form = <RemoteMetricsProvider day={diaryDay}>{form}</RemoteMetricsProvider>; break;
    case 'finance': form = <FinanceForm day={diaryDay} onSaved={close}/>; if (server) form = <RemoteFinanceProvider>{form}</RemoteFinanceProvider>; break;
  }
  return <dialog ref={ref} className={styles.sheet} aria-labelledby="mobile-sheet-title" onCancel={e=>{e.preventDefault();if(!busy)close();}} onClick={e => { if (e.target === e.currentTarget&&!busy) close(); }}>
    <div className={styles.sheetBody}>
      <header className={styles.header}>
        {selection && <Button disabled={busy} onClick={() => setSelection(null)}>Назад</Button>}
        <h2 id="mobile-sheet-title">{title}</h2>
        <Button disabled={busy} onClick={close} aria-label="Закрыть">✕</Button>
      </header>
      {kind === 'add' ? selection ? form : <div className={styles.links}>{addOptions.map(({id,label,icon}) => <Button key={id} onClick={() => setSelection(id)}><span aria-hidden="true">{icon}</span> {label}</Button>)}</div> :
        <><nav className={styles.links} aria-label={title}>{(kind === 'tasks' ? taskRoutes : moreRoutes).map(({path,label,icon}) => <NavLink key={path} to={path} end onClick={close}><span aria-hidden="true">{icon}</span> {label}</NavLink>)}</nav>{kind === 'more' && <><ThemeSwitcher/>{server && <AccountActions/>}</>}</>}
    </div>
  </dialog>;
}
