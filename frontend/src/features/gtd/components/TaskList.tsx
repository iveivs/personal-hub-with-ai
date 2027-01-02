import {advance,moscowDay,occurrence} from '../../../../../shared/gtd/model';
import { useState } from 'react';
import { Button } from '../../../shared/ui/Button';
import { EmptyState } from '../../../shared/ui/EmptyState';
import type { Task } from '../model/task';
import { useTasks } from '../model/TaskProvider';
import { TaskEditor } from './TaskEditor';
import { TaskTags } from './TagMenu';
import { localDate, ENERGY_OPTIONS, TIME_OPTIONS } from '../model/processing';
import styles from './TaskList.module.css';
import {TaskIntervalDialog,type IntervalTarget} from '../../calendar/TaskIntervalDialog';

export function TaskList({ tasks, emptyText, onProcess, intervalDay }: { tasks: readonly Task[]; emptyText: string; onProcess?: (id: string) => void; intervalDay?:string }) {
  const { edit, toggle, tags, returnToInbox, toggleFocus } = useTasks();
  const [editing, setEditing] = useState<string | null>(null);
  const [interval,setInterval]=useState<IntervalTarget|null>(null);
  if (!tasks.length) return <EmptyState icon="🎉">{emptyText}</EmptyState>;

  return <><ul className={styles.list}>
    {tasks.map(task => <li className={styles.item} key={task.id}>
      {task.status !== 'someday' && task.status !== 'reference' && <button type="button" className={styles.check} aria-label={task.status === 'done' ? 'Восстановить задачу' : 'Отметить сделанным'} aria-pressed={task.status === 'done'} onClick={() => toggle(task.id)}><span aria-hidden="true">{task.status === 'done' ? '✓' : ''}</span></button>}
      <div className={styles.body}>
        {editing === task.id ? <TaskEditor task={task} onCancel={() => setEditing(null)} onSave={async (changes, expectedVersion) => {
          const saved = await edit(task.id, changes, expectedVersion);
          if (saved) setEditing(null);
          return saved;
        }} /> : <>
          <button type="button" className={styles.title} onClick={() => setEditing(task.id)}>{task.title}</button>
          {task.notes && <p className={styles.notes}>{task.notes}</p>}
          <div className={styles.meta}>{task.urgent && <span>🔥 Срочно</span>}{task.gtd?.importance&&task.gtd.importance!=='normal'&&<span>{task.gtd.importance==='high'?'Высокая важность':'Низкая важность'}</span>}{task.gtd?.deferUntil&&task.gtd.deferUntil>moscowDay()&&<span>Отложено до {task.gtd.deferUntil}{task.due&&task.due<task.gtd.deferUntil?' · после срока':''}</span>}{task.gtd?.checklist.length? <span>Чек-лист {task.gtd.checklist.filter(x=>x.done).length}/{task.gtd.checklist.length}</span>:null}{task.gtd?.repeat&&<span>Повтор · {occurrence(task.gtd.repeat,advance(task.gtd.repeat,moscowDay(),Date.now()).repeat.index)}</span>}{task.status==='waiting'&&task.gtd?.waitingReview&&<span>Проверить {task.gtd.waitingReview}</span>}{task.status==='waiting'&&task.gtd?.waitingResult&&<span>{task.gtd.waitingResult}</span>}{task.due && <span>Срок {task.due}</span>}{task.focus&&<span>Фокус {task.focus}</span>}{task.waitingFor && task.status === 'waiting' && <span>Ожидание: {task.waitingFor}</span>}{task.context && <span>{task.context}</span>}{task.time && <span>{TIME_OPTIONS.find(option => option.value === task.time)?.label}</span>}{task.energy && <span>{ENERGY_OPTIONS.find(option => option.value === task.energy)?.label}</span>}</div>
          <TaskTags tags={tags.filter(tag => task.tagIds?.includes(tag.id))} />
        </>}
      </div>
      {editing !== task.id && <div className={styles.rowActions}>
        <Button variant="ghost" size="sm" onClick={() => setEditing(task.id)}>Изменить</Button>
        {!["done","someday","reference"].includes(task.status)&&<Button size="sm" variant="ghost" onClick={()=>setInterval({day:intervalDay??localDate(),taskId:task.id})}>Выделить время</Button>}
        {task.status === 'inbox' && onProcess && <Button size="sm" onClick={() => onProcess(task.id)}>Разобрать</Button>}
        {task.status !== 'inbox' && task.status !== 'done' && !task.gtd?.repeat && <Button size="sm" variant="ghost" onClick={() => returnToInbox(task.id)}>{task.status === 'someday' ? 'Пора делать' : 'Во Входящие'}</Button>}
        {(task.status === 'next' || task.status === 'calendar') && <Button size="sm" variant="ghost" aria-label="Фокус на сегодня" aria-pressed={task.focus === localDate()} onClick={() => toggleFocus(task.id)}>{task.focus === localDate() ? '★' : '☆'}</Button>}
      </div>}
    </li>)}
  </ul>{interval&&<TaskIntervalDialog target={interval} close={()=>setInterval(null)}/>}</>;
}
