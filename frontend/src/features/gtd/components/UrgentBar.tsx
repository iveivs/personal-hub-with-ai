import {isDeferred} from '../../../../../shared/gtd/model';
import { Link } from 'react-router-dom';
import { useTasks } from '../model/TaskProvider';
import { Button } from '../../../shared/ui/Button';
import styles from './UrgentBar.module.css';
export function UrgentBar() {
  const { tasks, toggle, edit } = useTasks();
  const urgent = tasks.filter(task => task.urgent && task.status !== 'done'&&!isDeferred(task.gtd)).sort((a, b) => (a.due ?? '9999').localeCompare(b.due ?? '9999') || a.createdAt - b.createdAt);
  return urgent.length ? <section className={styles.bar} aria-label="Срочные задачи">
    {urgent.map(task => <div className={styles.row} key={task.id}>
      <div className={styles.title}><strong>🔥 Срочно</strong> {task.title}{task.due && <small> · {task.due}</small>}</div>
      <Link to={task.status === 'calendar' ? '/tasks/calendar' : '/' + task.status}>Открыть</Link>
      <Button size="sm" onClick={() => toggle(task.id)}>Готово</Button>
      <Button variant="ghost" size="sm" aria-label="Снять срочность" onClick={() => edit(task.id, { title: task.title, notes: task.notes, urgent: false })}>×</Button>
    </div>)}
  </section> : null;
}
