import type { Task, TaskStatus, TaskTime, TaskEnergy } from '../model/task';
import { TASK_STATUSES } from '../model/task';
import { STATUS_LABELS, TIME_OPTIONS, ENERGY_OPTIONS, localDate } from '../model/processing';
import { useTasks } from '../model/TaskProvider';
import { getContexts, getProjects } from '../model/workspace';
import type { TaskChanges } from '../model/taskLifecycle';
import styles from './TaskList.module.css';

export type Metadata = Required<Pick<TaskChanges, 'status' | 'context' | 'time' | 'energy' | 'projectId' | 'waitingFor' | 'due' | 'focus' | 'focusToday'>>;
export function initialMetadata(task: Task): Metadata {
  return { status: task.status, context: task.context, time: task.time, energy: task.energy, projectId: task.projectId, waitingFor: task.waitingFor, due: task.due,focus:task.focus, focusToday: task.focus === localDate() };
}
export function TaskMetadataFields({ value, onChange }: { value: Metadata; onChange: (value: Metadata) => void }) {
  const state = useTasks();
  const projects = getProjects(state).filter(p => p.status === 'active' || p.id === value.projectId);
  return <details><summary>Статус, контекст, сроки и проект</summary><div className={styles.editor}>
    <label>Статус<select value={value.status} onChange={e => onChange({ ...value, status: e.target.value as TaskStatus })}>{TASK_STATUSES.map(s => <option key={s} value={s}>{STATUS_LABELS[s]}</option>)}</select></label>
    <label>Контекст<select value={value.context ?? ''} onChange={e => onChange({ ...value, context: e.target.value || null })}><option value="">Без контекста</option>{getContexts(state).map(c => <option key={c}>{c}</option>)}</select></label>
    <label>Проект<select value={value.projectId ?? ''} onChange={e => onChange({ ...value, projectId: e.target.value || null })}><option value="">Без проекта</option>{projects.map(p => <option key={p.id} value={p.id}>{p.title}</option>)}</select></label>
    <label>Срок<input type="date" value={value.due ?? ''} onChange={e => onChange({ ...value, due: e.target.value || null })} /></label>
    <label>От кого ждём<input value={value.waitingFor} onChange={e => onChange({ ...value, waitingFor: e.target.value })} /></label>
    <label>Время<select value={value.time ?? ''} onChange={e => onChange({ ...value, time: (e.target.value || null) as TaskTime | null })}><option value="">Не указано</option>{TIME_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</select></label>
    <label>Энергия<select value={value.energy ?? ''} onChange={e => onChange({ ...value, energy: (e.target.value || null) as TaskEnergy | null })}><option value="">Не указана</option>{ENERGY_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</select></label>
    <label>Дата фокуса<input type="date" value={value.focus??''} onChange={e=>onChange({...value,focus:e.target.value||null,focusToday:e.target.value===localDate()})}/></label>
    <label><span><input type="checkbox" checked={value.focusToday} onChange={e => onChange({ ...value, focusToday: e.target.checked,focus:e.target.checked?localDate():null })} /> Фокус на сегодня</span></label>
  </div></details>;
}
