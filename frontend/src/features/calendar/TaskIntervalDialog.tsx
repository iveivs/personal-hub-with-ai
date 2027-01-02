import {useEffect,useRef,useState} from 'react';
import {useQueryClient} from '@tanstack/react-query';
import {useTasks} from '../gtd/model/TaskProvider';
import {TaskEditor} from '../gtd/components/TaskEditor';
import {useCalendar} from './CalendarProvider';
import {Button} from '../../shared/ui/Button';
import {apiClient,ApiError,objectValue} from '../../shared/api/client';
import {wallAt} from '../../../../shared/calendar/model';
import {intervalConflict,validInterval,wallMinute,type Interval,type IntervalChange,type IntervalPreview} from '../../../../shared/calendar/taskInterval';
import styles from './EventForm.module.css';
export type IntervalTarget={day:string;taskId?:string;start?:string;end?:string;zone?:string};
const active=(s:string)=>!['done','someday','reference'].includes(s);
const format=(v:Interval|null)=>v?wallAt(v.startMs,v.timezone).replace('T',' ')+' — '+wallAt(v.endMs,v.timezone).replace('T',' ')+' ('+v.timezone+')':'Нет интервала';
export function TaskIntervalDialog({target,close}:{target:IntervalTarget;close:()=>void}){
 const tasks=useTasks(),cal=useCalendar(),client=useQueryClient(),dialog=useRef<HTMLDialogElement>(null),lock=useRef(false);
 const [id,setId]=useState(target.taskId??''),[newTitle,setNewTitle]=useState('');
 const existing=cal.series.find(s=>s.taskLink?.taskId===id),link=existing?.taskLink,task=tasks.tasks.find(t=>t.id===id);
 const [zone,setZone]=useState(link?.timezone??target.zone??'Europe/Moscow');
 const [start,setStart]=useState(link?wallAt(link.startMs,link.timezone):target.start??target.day+'T09:00');
 const [end,setEnd]=useState(link?wallAt(link.endMs,link.timezone):target.end??'');
 const [pending,setPending]=useState<{command:IntervalChange;preview:IntervalPreview}|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 useEffect(()=>{dialog.current?.showModal();},[]);
 function choose(next:string){setId(next);setPending(null);setError('');const l=cal.series.find(s=>s.taskLink?.taskId===next)?.taskLink;if(l){setZone(l.timezone);setStart(wallAt(l.startMs,l.timezone));setEnd(wallAt(l.endMs,l.timezone));}else{setZone(target.zone??'Europe/Moscow');setStart(target.start??target.day+'T09:00');setEnd('');}}
 async function run(remove=false){
  if(lock.current)return;
  setError('');let cmd:IntervalChange;
  if(pending)cmd={...pending.command,confirmationToken:pending.preview.confirmationToken};
  else{
   const a=wallMinute(start,zone),b=wallMinute(end,zone),interval=remove?null:a===null||b===null?null:{startMs:a,endMs:b,timezone:zone};
   if(!id||(!remove&&(!task||!active(task.status)||!interval||!validInterval(interval)))){setError('Выберите задачу и корректные начало, конец и часовой пояс.');return;}
   if(interval&&intervalConflict(cal.series,interval,existing?.id)){setError('Интервал пересекается с событием. Выберите другое время.');return;}
   const version=tasks.getVersion('task',id)??link?.taskVersion??(tasks.mode==='preview'?0:undefined);
   if(version===undefined){setError('Обновите список задач.');return;}
   cmd={taskId:id,taskVersion:version,blockVersion:existing?.version??null,operationId:crypto.randomUUID(),interval};
  }
  lock.current=true;setBusy(true);
  try{
   if(tasks.mode==='preview'){
    if(pending){if(!cal.previewInterval(id,task?.title??existing?.draft.title??'',cmd.interval,cmd.blockVersion))throw Error('conflict');close();}
    else setPending({command:cmd,preview:{taskId:id,title:task?.title??existing?.draft.title??'',before:link&&existing?{...link,id:existing.id,version:existing.version}:null,after:cmd.interval,confirmationToken:crypto.randomUUID(),expiresAt:Date.now()+300000}});
   }else if(pending){
    await apiClient.request('/api/v1/calendar/task-interval',objectValue,{method:'POST',body:cmd});await client.invalidateQueries({queryKey:['workspace','calendar']});close();
   }else{
    const preview=await apiClient.request('/api/v1/calendar/task-interval',v=>{const p=objectValue(v);if(typeof p.confirmationToken!=='string'||p.taskId!==id||typeof p.title!=='string')throw new Error('invalid_response');return p as unknown as IntervalPreview;},{method:'POST',body:cmd});setPending({command:cmd,preview});
   }
  }catch(e){setPending(null);setError(e instanceof ApiError&&e.code==='schedule_unconfirmed'?'Пока нельзя подтвердить занятость Tyuttori. Обновите расписание и повторите.':e instanceof ApiError&&e.code==='slot_busy'?'Интервал занят. Выберите другое время.':'Не удалось сохранить. Данные могли измениться; обновите календарь и повторите.');cal.retry();}
  finally{lock.current=false;setBusy(false);}
 }
 return <dialog ref={dialog} className={styles.dialog} onCancel={e=>{e.preventDefault();if(!busy)close();}} aria-labelledby="interval-title"><div className={styles.body}>
 <header className={styles.header}><h2 id="interval-title">Интервал задачи</h2><Button disabled={busy} onClick={close}>Закрыть</Button></header>
 <div className={styles.form}>
 <label>Задача<select disabled={!!pending||busy||!!target.taskId} value={id} onChange={e=>choose(e.target.value)}><option value="">Выберите задачу</option>{tasks.tasks.filter(t=>active(t.status)||t.id===id).map(t=><option key={t.id} value={t.id}>{t.title}</option>)}{id&&!task&&<option value={id}>{existing?.draft.title??'Удалённая задача'}</option>}</select></label>
 {!target.taskId&&!pending&&<div><label>Новая задача<input value={newTitle} onChange={e=>setNewTitle(e.target.value)}/></label><Button disabled={!newTitle.trim()||busy||tasks.busy} onClick={async()=>{if(await tasks.add(newTitle.trim())){setNewTitle('');setError('Задача создана во Входящих. Выберите её в списке.');}}}>Создать задачу</Button></div>}
 {task&&target.taskId&&!pending&&<details><summary>Исходная задача</summary><p>{task.title}</p>{task.due&&<p>Срок: {task.due}</p>}{task.focus&&<p>Фокус: {task.focus}</p>}<Button onClick={()=>void tasks.toggle(task.id)}>{task.status==='done'?'Восстановить задачу':'Отметить сделанным'}</Button><TaskEditor key={task.id} task={task} onSave={(changes,version)=>tasks.edit(task.id,changes,version)} onCancel={close}/></details>}
 {link&&<p>Зарезервировано: {format(link)}{link.taskDeleted?' · задача в корзине':''}</p>}
 {!pending?<><label>Начало<input type="datetime-local" value={start} onChange={e=>setStart(e.target.value)} /></label><label>Конец<input type="datetime-local" value={end} onChange={e=>setEnd(e.target.value)}/></label><label>Часовой пояс<input value={zone} onChange={e=>setZone(e.target.value)}/></label>
 <div className={styles.actions}><Button variant="primary" disabled={busy||cal.failed||cal.loading||!task||!active(task.status)} onClick={()=>void run()}>{link?'Предложить перенос':'Предложить интервал'}</Button>{link&&<Button disabled={busy||cal.failed} onClick={()=>void run(true)}>Освободить интервал</Button>}</div></>:<><p><strong>{pending.preview.title}</strong></p><p>Было: {format(pending.preview.before)}</p><p>Будет: {format(pending.preview.after)}</p><p>Срок, фокус и статус задачи не меняются.</p><div className={styles.actions}><Button variant="primary" disabled={busy} onClick={()=>void run()}>Подтвердить</Button><Button disabled={busy} onClick={()=>setPending(null)}>Отмена</Button></div></>}
 {error&&<p role="alert">{error}</p>}
 </div></div></dialog>;
}
