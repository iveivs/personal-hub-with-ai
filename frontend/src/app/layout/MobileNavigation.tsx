import {NoteForm} from '../../features/gtd/notes/NoteForm';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { PrimaryLinks } from './SectionNavigation';
import { ShellIcon } from './ShellIcon';
import type { AddKind } from './AddEntryContext';
import { useIsMutating } from '@tanstack/react-query';
import { useTasks } from '../../features/gtd/model/TaskProvider';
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
import { EventForm } from '../../features/calendar/EventForm';
import { useCalendar } from '../../features/calendar/CalendarProvider';
import { localDate, isDate } from '../../shared/lib/dates';
import styles from './MobileNavigation.module.css';

const addOptions = [{id:'task',label:'Задача',icon:'📥'}, {id:'note',label:'Заметка',icon:'📝'}, {id:'event',label:'Событие',icon:'📅'}, {id:'sleep',label:'Сон',icon:'🌙'}, {id:'nutrition',label:'Питание',icon:'🍽'}, {id:'sport',label:'Тренировка',icon:'🏋️'}, {id:'finance',label:'Финансы',icon:'💰'}, {id:'metrics',label:'Самочувствие',icon:'☀️'}] as const;
export function MobileNavigation({lastTask,open}:{lastTask:string;open:()=>void}){
 return <><nav className={styles.bottom} aria-label="Основная навигация"><PrimaryLinks lastTask={lastTask}/></nav>
 <button type="button" className={styles.fab} aria-label="Добавить запись" title="Добавить запись" onClick={open}><ShellIcon name="plus"/></button></>;
}

export function MobileSheet({ initial, server, close }: { initial?:AddKind; server:boolean; close:()=>void }) {
  const ref=useRef<HTMLDialogElement>(null);
  const [selection,setSelection]=useState<AddKind|null>(initial??null);
  const {busy:calendarBusy}=useCalendar(),{busy:taskBusy}=useTasks();
  const writes=useIsMutating({mutationKey:['workspace','write']});
  const [financeBusy,setFinanceBusy]=useState(false);
  const busy=calendarBusy||taskBusy||writes>0||financeBusy;
  useEffect(()=>{
    const dialog=ref.current;if(!dialog||selection!=='finance'){setFinanceBusy(false);return;}
    const update=()=>setFinanceBusy(!!dialog.querySelector('fieldset[disabled]'));
    const observer=new MutationObserver(update);observer.observe(dialog,{subtree:true,childList:true,attributes:true,attributeFilter:['disabled']});update();
    return ()=>observer.disconnect();
  },[selection]);
  const { search, pathname } = useLocation();
  const proposed = new URLSearchParams(search).get('date');
  const day = pathname === '/calendar' && proposed && isDate(proposed) ? proposed : localDate();
  const diaryDay=day>localDate()?localDate():day;
  useEffect(() => {
    const dialog = ref.current;
    const trigger=document.activeElement;
    dialog?.showModal();
    return ()=>{dialog?.close();requestAnimationFrame(()=>{if(dialog&&!dialog.isConnected&&trigger instanceof HTMLElement&&trigger.isConnected)trigger.focus();});};
  }, []);
  const title = selection ? addOptions.find(r => r.id === selection)?.label : 'Добавить';
  let form: ReactNode = null;
  switch (selection) {
    case 'event': form = <EventForm day={day} onDone={close}/>; break;
    case 'note': form = <NoteForm onDone={close}/>; break;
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
      {selection ? form : <div className={styles.links}>{addOptions.map(({id,label,icon}) => <Button key={id} onClick={() => setSelection(id)}><span aria-hidden="true">{icon}</span> {label}</Button>)}</div>}
    </div>
  </dialog>;
}
