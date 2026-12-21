import {useEffect,useRef,useState,type FormEvent} from 'react';
import {activeFields,isDraft,remainingDraft,type EventDraft,type Frequency,type Scope,type Series} from '../../../../shared/calendar/model';
import {Button} from '../../shared/ui/Button';
import {Field,TextInput,TextArea,Select,Checkbox,Notice} from '../../shared/ui/Primitives';
import {useCalendar} from './CalendarProvider';
import styles from './EventForm.module.css';

export const deviceZone=()=>Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC';
const frequencies=[['none','Не повторять'],['daily','Каждый день'],['weekly','Каждую неделю'],['monthly','Каждый месяц'],['yearly','Каждый год']] as const;
const scopes=[['one','Только это событие'],['future','Это и следующие'],['series','Вся серия']] as const;
export type EditTarget={series:Series;ordinal:number};
function initial(day:string):EventDraft{return {title:'',notes:'',allDay:false,start:day+'T09:00',end:day+'T10:00',timezone:deviceZone(),recurrence:{frequency:'none',until:null,count:null}};}
function forScope(target:EditTarget,scope:Scope):EventDraft {
 if(scope==='series'||target.series.draft.recurrence.frequency==='none')return target.series.draft;
 const {series,ordinal}=target;
 if(scope==='future')return remainingDraft(series,ordinal);
 const fields=activeFields(series,ordinal)!;
 return {...fields,recurrence:{frequency:'none',until:null,count:null}};
}
export function EventForm({day,target,onDone}:{day:string;target?:EditTarget;onDone:()=>void}){
 const state=useCalendar(),recurring=!!target&&target.series.draft.recurrence.frequency!=='none';
 const [scope,setScope]=useState<Scope>(recurring?'one':'series');
 const [draft,setDraft]=useState(()=>target?forScope(target,recurring?'one':'series'):initial(day));
 const [ending,setEnding]=useState<'never'|'until'|'count'>(()=>draft.recurrence.until?'until':draft.recurrence.count!==null?'count':'never');
 const [error,setError]=useState(''),[confirm,setConfirm]=useState(false);
 const [requestId]=useState(()=>typeof window==='undefined'?'':crypto.randomUUID());
 const busy=state.busy||state.loading||state.failed;
 function chooseScope(next:Scope){
  if(!target)return;const d=forScope(target,next);setScope(next);setDraft(d);setEnding(d.recurrence.until?'until':d.recurrence.count!==null?'count':'never');setConfirm(false);setError('');
 }
 function toggleAllDay(value:boolean){
  setDraft(d=>({...d,allDay:value,start:value?d.start.slice(0,10):d.start+'T09:00',end:value?d.end.slice(0,10):d.end+'T10:00'}));
 }
 async function submit(e:FormEvent){
  e.preventDefault();if(busy)return;setError('');
  const value={...draft,title:draft.title.trim(),notes:draft.notes.trim(),recurrence:draft.recurrence.frequency==='none'?{frequency:'none' as const,until:null,count:null}:{...draft.recurrence,until:ending==='until'?draft.recurrence.until:null,count:ending==='count'?draft.recurrence.count:null}};
  if((value.recurrence.frequency!=='none'&&((ending==='until'&&!value.recurrence.until)||(ending==='count'&&value.recurrence.count===null)))||!isDraft(value)){setError('Проверь название, даты, время окончания, часовой пояс и условия повтора.');return;}
  if(await (target?state.change(target.series,{kind:'edit',scope,ordinal:target.ordinal,draft:value}):state.create(requestId,value)))onDone();
 }
 async function remove(){if(!target||busy)return;if(await state.change(target.series,{kind:'trash',scope,ordinal:target.ordinal}))onDone();}
 return <form className={styles.form} onSubmit={submit}>
  <fieldset className={styles.fields} disabled={busy}>
   {recurring&&<Field label="Область изменения" hint="При изменении серии отдельные ранее изменённые события сохраняются.">{props=><Select {...props} value={scope} onChange={e=>chooseScope(e.target.value as Scope)}>{scopes.map(([id,label])=><option key={id} value={id}>{label}</option>)}</Select>}</Field>}
   <Field label="Название">{props=><TextInput {...props} autoFocus required maxLength={250} value={draft.title} onChange={e=>setDraft({...draft,title:e.target.value})}/>}</Field>
   <Checkbox label="Весь день" checked={draft.allDay} onChange={e=>toggleAllDay(e.target.checked)}/>
   <div className={styles.dates}>
    <Field label="Начало">{props=><TextInput {...props} required type={draft.allDay?'date':'datetime-local'} value={draft.start} onChange={e=>{const start=e.target.value;setDraft({...draft,start,end:draft.end<start?draft.allDay?start:start.slice(0,10)+'T23:59':draft.end});}}/>}</Field>
    <Field label="Окончание">{props=><TextInput {...props} required type={draft.allDay?'date':'datetime-local'} value={draft.end} onChange={e=>setDraft({...draft,end:e.target.value})}/>}</Field>
   </div>
   {!draft.allDay&&<Field label="Часовой пояс события" hint="Время в календаре отображается в часовом поясе устройства.">{props=><TextInput {...props} required value={draft.timezone} onChange={e=>setDraft({...draft,timezone:e.target.value})}/>}</Field>}
   {(!recurring||scope!=='one')&&<>
    <Field label="Повтор">{props=><Select {...props} value={draft.recurrence.frequency} onChange={e=>setDraft({...draft,recurrence:{...draft.recurrence,frequency:e.target.value as Frequency}})}>{frequencies.map(([id,label])=><option key={id} value={id}>{label}</option>)}</Select>}</Field>
    {draft.recurrence.frequency!=='none'&&<>
     <Field label="Окончание повторов">{props=><Select {...props} value={ending} onChange={e=>setEnding(e.target.value as typeof ending)}><option value="never">Без окончания</option><option value="until">До даты включительно</option><option value="count">После числа событий</option></Select>}</Field>
     {ending==='until'&&<Field label="Последняя дата">{props=><TextInput {...props} type="date" required min={draft.start.slice(0,10)} value={draft.recurrence.until??''} onChange={e=>setDraft({...draft,recurrence:{...draft.recurrence,until:e.target.value||null}})}/>}</Field>}
     {ending==='count'&&<Field label="Количество событий">{props=><TextInput {...props} type="number" required min={1} step={1} max={3660000} value={draft.recurrence.count??''} onChange={e=>setDraft({...draft,recurrence:{...draft.recurrence,count:e.target.value?Number(e.target.value):null}})}/>}</Field>}
    </>}
   </>}
   <Field label="Заметка">{props=><TextArea {...props} rows={3} maxLength={10000} value={draft.notes} onChange={e=>setDraft({...draft,notes:e.target.value})}/>}</Field>
  </fieldset>
  {error&&<Notice tone="failure">{error}</Notice>}
  {state.error&&<Notice tone="failure">{state.error}{state.failed&&<Button onClick={state.retry}>Повторить</Button>}</Notice>}
  {state.loading&&<p role="status">Загрузка календаря…</p>}
  {confirm&&<Notice tone="warning">Переместить {scopes.find(([id])=>id===scope)?.[1].toLowerCase()} в корзину? <Button variant="danger" disabled={busy} onClick={remove}>Подтвердить удаление</Button><Button disabled={busy} onClick={()=>setConfirm(false)}>Не удалять</Button></Notice>}
  <div className={styles.actions}><Button type="submit" variant="primary" disabled={busy||confirm}>{state.busy?'Сохраняем…':'Сохранить событие'}</Button><Button disabled={state.busy} onClick={onDone}>Отмена</Button>{target&&<Button variant="danger" disabled={busy||confirm} onClick={()=>setConfirm(true)}>Удалить</Button>}</div>
 </form>;
}
export function EventDialog({day,target,close}:{day:string;target?:EditTarget;close:()=>void}){
 const ref=useRef<HTMLDialogElement>(null),{busy}=useCalendar();
 useEffect(()=>{const dialog=ref.current;dialog?.showModal();return()=>dialog?.close();},[]);
 return <dialog ref={ref} className={styles.dialog} aria-labelledby="event-dialog-heading" onCancel={e=>{e.preventDefault();if(!busy)close();}} onClick={e=>{if(e.target===e.currentTarget&&!busy)close();}}>
  <div className={styles.body}><header className={styles.header}><h2 id="event-dialog-heading">{target?'Событие':'Новое событие'}</h2><Button disabled={busy} aria-label="Закрыть" onClick={close}>✕</Button></header><EventForm day={day} target={target} onDone={close}/></div>
 </dialog>;
}
