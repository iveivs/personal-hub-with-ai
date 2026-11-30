import { useState } from 'react';
import { Button } from '../../../shared/ui/Button';
import { EmptyState } from '../../../shared/ui/EmptyState';
import type { Task } from '../model/task';
import { useTasks } from '../model/TaskProvider';
import { TaskEditor } from './TaskEditor';
import { TaskTags } from './TagMenu';
import styles from './TaskList.module.css';

export function TaskList({ tasks, emptyText }: { tasks: readonly Task[]; emptyText: string }) {
  const { edit, toggle, tags } = useTasks();
  const [editing, setEditing] = useState<string | null>(null);
  if (!tasks.length) return <EmptyState icon="🎉">{emptyText}</EmptyState>;

  return <ul className={styles.list}>
    {tasks.map(task => <li className={styles.item} key={task.id}>
      <button type="button" className={styles.check} aria-label={task.status === 'done' ? 'Восстановить задачу' : 'Отметить сделанным'} aria-pressed={task.status === 'done'} onClick={() => toggle(task.id)}><span aria-hidden="true">{task.status === 'done' ? '✓' : ''}</span></button>
      <div className={styles.body}>
        {editing === task.id ? <TaskEditor task={task} onCancel={() => setEditing(null)} onSave={changes => {
          const saved = edit(task.id, changes);
          if (saved) setEditing(null);
          return saved;
        }} /> : <>
          <button type="button" className={styles.title} onClick={() => setEditing(task.id)}>{task.title}</button>
          {task.notes && <p className={styles.notes}>{task.notes}</p>}
          <TaskTags tags={tags.filter(tag => task.tagIds?.includes(tag.id))} />
        </>}
      </div>
      {editing !== task.id && <Button variant="ghost" size="sm" onClick={() => setEditing(task.id)}>Изменить</Button>}
    </li>)}
  </ul>;
}
