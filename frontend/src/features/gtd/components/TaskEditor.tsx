import { useState, type FormEvent } from 'react';
import { Button } from '../../../shared/ui/Button';
import type { Task } from '../model/task';
import type { TaskChanges } from '../model/TaskProvider';
import { TagMenu } from './TagMenu';
import styles from './TaskList.module.css';

export function TaskEditor({ task, onSave, onCancel }: { task: Task; onSave: (changes: TaskChanges) => boolean; onCancel: () => void }) {
  const [tagIds, setTagIds] = useState(task.tagIds ?? []);
  const [title, setTitle] = useState(task.title);
  const [notes, setNotes] = useState(task.notes);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (title.trim()) onSave({ title, notes, tagIds });
  }
  return <form className={styles.editor} onSubmit={submit}>
    <label>Название задачи<input aria-label="Название задачи" value={title} onChange={e => setTitle(e.target.value)} required /></label>
    <label>Заметки<textarea aria-label="Заметки" value={notes} onChange={e => setNotes(e.target.value)} rows={3} /></label>
    <TagMenu selected={tagIds} onChange={setTagIds} />
    <div className={styles.actions}><Button type="submit" variant="primary" disabled={!title.trim()}>Сохранить</Button><Button onClick={onCancel}>Отмена</Button></div>
  </form>;
}
