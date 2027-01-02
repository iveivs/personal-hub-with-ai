import {defaultGtd,moscowDay,type GtdPatch,type RepeatRule,type History} from '../../../../../shared/gtd/model';
import {remoteWorkspace} from '../data/remoteWorkspace';
import { useState, type FormEvent } from 'react';
import { Button } from '../../../shared/ui/Button';
import type { Task } from '../model/task';
import type { ActionResult, TaskChanges } from '../model/TaskProvider';
import { TaskMetadataFields, initialMetadata } from './TaskMetadataFields';
import { useTasks } from '../model/TaskProvider';
import { TagMenu } from './TagMenu';
import styles from './TaskList.module.css';

export function TaskEditor({ task, onSave, onCancel }: { task: Task; onSave: (changes: TaskChanges, expectedVersion?: number) => ActionResult<boolean>; onCancel: () => void }) {
  const { trashItems, getVersion, mode,busy,tasks,trash } = useTasks();
  const [expectedVersion] = useState(() => getVersion('task', task.id));
  const [metadata, setMetadata] = useState(() => initialMetadata(task));
  const [error, setError] = useState('');
  const [urgent, setUrgent] = useState(task.urgent ?? false);
  const [tagIds, setTagIds] = useState(task.tagIds ?? []);
  const [title, setTitle] = useState(task.title);
  const [notes, setNotes] = useState(task.notes);
  const old=task.gtd??defaultGtd();
  const [gtd,setGtd]=useState(()=>task.gtd??defaultGtd());
  const [repeat,setRepeat]=useState<RepeatRule|null>(()=>old.repeat?{unit:old.repeat.unit,every:old.repeat.every,start:old.repeat.start}:null);
  const [newItem,setNewItem]=useState('');
  const [history,setHistory]=useState<History[]|null>(null);
  const [historyCursor,setHistoryCursor]=useState<string|null>(null);
  const [historyLoading,setHistoryLoading]=useState(false);
  async function loadHistory(more=false){
   setHistoryLoading(true);try{
    if(mode==='preview'){setHistory([...tasks,...(trash??[]).map(t=>t.task)].filter(t=>t.gtd?.seriesId===old.seriesId).flatMap(t=>t.repeatHistory??[]).sort((a,b)=>b.at-a.at));return;}
    const page=await remoteWorkspace.history(task.id,more?historyCursor??undefined:undefined);setHistory(h=>more?[...(h??[]),...page.items]:page.items);setHistoryCursor(page.nextCursor);
   }catch{setError('Не удалось загрузить историю. Повторите запрос.');}finally{setHistoryLoading(false);}
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!title.trim()||busy) return;
    if (metadata.status === 'calendar' && !metadata.due) { setError('Укажи дату для календаря.'); return; }
    if (metadata.status === 'waiting' && !metadata.waitingFor.trim()) { setError('Укажи, от кого ждёшь.'); return; }
    const previousRule=old.repeat?{unit:old.repeat.unit,every:old.repeat.every,start:old.repeat.start}:null;
    const patch:GtdPatch={};
    for(const k of ['importance','deferUntil','waitingResult','waitingReview','checklist'] as const)if(JSON.stringify(gtd[k])!==JSON.stringify(old[k]))Object.assign(patch,{[k]:gtd[k]});
    const ruleChanged=JSON.stringify(previousRule)!==JSON.stringify(repeat);
    if(ruleChanged)patch.repeat=repeat;
    if(repeat&&((metadata.status!=='next'&&!(metadata.status==='done'&&task.status==='next'&&!ruleChanged))||!repeat.start||!Number.isInteger(repeat.every)||repeat.every<1||repeat.every>(repeat.unit==='month'?12:365)||ruleChanged&&repeat.start<moscowDay())){setError('Для повтора выбери «Следующие действия», период и дату первого экземпляра не раньше сегодня.');return;}
    if((old.repeat&&ruleChanged||task.due!==null&&metadata.due!==task.due||task.focus!==null&&metadata.focus!==task.focus)&&!window.confirm('Изменить срок, фокус или расписание повторов? Прошлые факты и выделенное календарное время сохранятся.'))return;
    if(gtd.deferUntil&&metadata.due&&gtd.deferUntil>metadata.due&&!window.confirm('Отсрочка позже срока. Срок останется прежним. Сохранить?'))return;
    setError('');
    await onSave({ title, notes, tagIds, urgent, ...metadata,...(Object.keys(patch).length?{gtdPatch:patch}:{}) }, expectedVersion);
  }
  return <form className={styles.editor} onSubmit={submit}>
    <label>Название задачи<input aria-label="Название задачи" value={title} onChange={e => setTitle(e.target.value)} required /></label>
    <label>Заметки<textarea aria-label="Заметки" value={notes} onChange={e => setNotes(e.target.value)} rows={3} /></label>
    <label>Важность<select aria-label="Важность" value={gtd.importance} onChange={e=>setGtd({...gtd,importance:e.target.value as typeof gtd.importance})}><option value="normal">Обычная</option><option value="high">Высокая</option><option value="low">Низкая</option></select></label>
    <label><span><input type="checkbox" checked={urgent} onChange={e => setUrgent(e.target.checked)} /> 🔥 Срочно — показывать на всех экранах</span></label>
    <TaskMetadataFields value={metadata} onChange={setMetadata} />
    <label>Не предлагать до<input type="date" value={gtd.deferUntil??''} onChange={e=>setGtd({...gtd,deferUntil:e.target.value||null})}/></label>
    {gtd.deferUntil&&metadata.due&&gtd.deferUntil>metadata.due&&<p role="status">Отсрочка позже срока {metadata.due}. Срок не изменится.</p>}
    {metadata.status==='waiting'&&<><label>Что ожидается<input value={gtd.waitingResult} maxLength={500} onChange={e=>setGtd({...gtd,waitingResult:e.target.value})}/></label><label>Проверить ожидание<input type="date" value={gtd.waitingReview??''} onChange={e=>setGtd({...gtd,waitingReview:e.target.value||null})}/></label></>}
    <details open={gtd.checklist.length>0||undefined}><summary>Чек-лист {gtd.checklist.filter(x=>x.done).length}/{gtd.checklist.length}</summary>
      {gtd.checklist.map(x=><div className={styles.actions} key={x.id}><label><span><input type="checkbox" checked={x.done} onChange={e=>setGtd({...gtd,checklist:gtd.checklist.map(y=>y.id===x.id?{...y,done:e.target.checked}:y)})}/> {x.title}</span></label><Button size="sm" onClick={()=>{if(window.confirm('Удалить пункт чек-листа?'))setGtd({...gtd,checklist:gtd.checklist.filter(y=>y.id!==x.id)})}}>Удалить</Button></div>)}
      <label>Новый пункт<input value={newItem} maxLength={500} onChange={e=>setNewItem(e.target.value)}/></label><Button disabled={!newItem.trim()||gtd.checklist.length>=50} onClick={()=>{setGtd({...gtd,checklist:[...gtd.checklist,{id:crypto.randomUUID(),title:newItem.trim(),done:false}]});setNewItem('')}}>Добавить пункт</Button>
    </details>
    <details open={!!repeat||undefined}><summary>Повтор и история</summary>
      <label><span><input type="checkbox" checked={!!repeat} onChange={e=>setRepeat(e.target.checked?{unit:'week',every:1,start:''}:null)}/> Повторять задачу</span></label>
      {repeat&&<><label>Каждые<input type="number" min={1} max={repeat.unit==='month'?12:365} value={repeat.every} onChange={e=>setRepeat({...repeat,every:Number(e.target.value)})}/></label>
      <label>Период<select value={repeat.unit} onChange={e=>setRepeat({...repeat,unit:e.target.value as RepeatRule['unit']})}><option value="day">Дни</option><option value="week">Недели</option><option value="month">Месяцы</option></select></label>
      <label>Первый экземпляр<input type="date" value={repeat.start} onChange={e=>setRepeat({...repeat,start:e.target.value})}/></label><p className={styles.notes}>Дата повтора не является сроком или выделенным временем. Для нового экземпляра пункты чек-листа сбрасываются.</p></>}
      {old.seriesId&&<><Button disabled={historyLoading} onClick={()=>void loadHistory()}>История повторов</Button>{history&&<><div>{history.length?history.map((h,i)=><p key={i}>{h.first}{h.first!==h.last?' – '+h.last:''} · {h.outcome==='done'?'Выполнено':'Пропущено'} ({h.count}) · {h.every} {h.unit==='day'?'дн.':h.unit==='week'?'нед.':'мес.'}</p>):'Истории пока нет.'}</div>{historyCursor&&<Button disabled={historyLoading} onClick={()=>void loadHistory(true)}>Ещё</Button>}</>}</>}
    </details>
    {error && <p role="alert">{error}</p>}
    <TagMenu selected={tagIds} onChange={setTagIds} />
    <div className={styles.actions}><Button type="submit" variant="primary" disabled={!title.trim()}>Сохранить</Button><Button onClick={onCancel}>Отмена</Button><Button variant="danger" onClick={async () => { if (window.confirm('Переместить задачу в корзину? Её можно восстановить в разделе Сделано.')) { if (await trashItems([task.id])) onCancel(); } }}>В корзину</Button></div>
  </form>;
}
