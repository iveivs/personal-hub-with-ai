import { useState, type FormEvent } from 'react';
import { Button } from '../../../shared/ui/Button';
import type { Task } from '../model/task';
import type { ActionResult, TaskChanges } from '../model/TaskProvider';
import { TaskMetadataFields, initialMetadata } from './TaskMetadataFields';
import { useTasks } from '../model/TaskProvider';
import { TagMenu } from './TagMenu';
import styles from './TaskList.module.css';

export function TaskEditor({ task, onSave, onCancel }: { task: Task; onSave: (changes: TaskChanges, expectedVersion?: number) => ActionResult<boolean>; onCancel: () => void }) {
  const { trashItems, getVersion } = useTasks();
  const [expectedVersion] = useState(() => getVersion('task', task.id));
  const [metadata, setMetadata] = useState(() => initialMetadata(task));
  const [error, setError] = useState('');
  const [urgent, setUrgent] = useState(task.urgent ?? false);
  const [tagIds, setTagIds] = useState(task.tagIds ?? []);
  const [title, setTitle] = useState(task.title);
  const [notes, setNotes] = useState(task.notes);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!title.trim()) return;
    if (metadata.status === 'calendar' && !metadata.due) { setError('Укажи дату для календаря.'); return; }
    if (metadata.status === 'waiting' && !metadata.waitingFor.trim()) { setError('Укажи, от кого ждёшь.'); return; }
    setError('');
    await onSave({ title, notes, tagIds, urgent, ...metadata }, expectedVersion);
  }
  return <form className={styles.editor} onSubmit={submit}>
    <label>Название задачи<input aria-label="Название задачи" value={title} onChange={e => setTitle(e.target.value)} required /></label>
    <label>Заметки<textarea aria-label="Заметки" value={notes} onChange={e => setNotes(e.target.value)} rows={3} /></label>
    <label><span><input type="checkbox" checked={urgent} onChange={e => setUrgent(e.target.checked)} /> 🔥 Срочно — показывать на всех экранах</span></label>
    <TaskMetadataFields value={metadata} onChange={setMetadata} />
    {error && <p role="alert">{error}</p>}
    <TagMenu selected={tagIds} onChange={setTagIds} />
    <div className={styles.actions}><Button type="submit" variant="primary" disabled={!title.trim()}>Сохранить</Button><Button onClick={onCancel}>Отмена</Button><Button variant="danger" onClick={async () => { if (window.confirm('Переместить задачу в корзину? Её можно восстановить в разделе Сделано.')) { if (await trashItems([task.id])) onCancel(); } }}>В корзину</Button></div>
  </form>;
}
