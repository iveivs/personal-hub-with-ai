import type {GtdPatch} from '../../../../../shared/gtd/model';
import type { Task } from './task';
import type { TaskSnapshot } from './tags';
import { validTagIds } from './tags';
import { changeTaskStatus, editTask } from './taskOperations';
import { isDate, localDate } from './processing';
import { getProjects, getContexts } from './workspace';

export interface TrashedTask { task: Task; deletedAt: number }
export type TaskChanges = Pick<Task, 'title' | 'notes'> & Partial<Pick<Task, 'status' | 'context' | 'time' | 'energy' | 'projectId' | 'waitingFor' | 'due' | 'focus' | 'urgent'>> & { tagIds?: readonly string[]; focusToday?: boolean; gtdPatch?: GtdPatch };
export function updateTask(snapshot: TaskSnapshot, task: Task, changes: TaskChanges, now: number): Task {
  const status = changes.status ?? task.status;
  const projectId = changes.projectId === undefined ? task.projectId : changes.projectId;
  const context = changes.context === undefined ? task.context : changes.context;
  const due = changes.due === undefined ? task.due : changes.due;
  const waitingFor = (changes.waitingFor ?? task.waitingFor).trim();
  if (due && !isDate(due)) throw new Error('Invalid date');
  if (changes.status !== undefined && status === 'calendar' && !due) throw new Error('Date required');
  if (changes.status !== undefined && status === 'waiting' && !waitingFor) throw new Error('Contact required');
  if (context && !getContexts(snapshot).includes(context)) throw new Error('Unknown context');
  if (projectId && !getProjects(snapshot).some(p => p.id === projectId && (p.status === 'active' || status === 'done' || status === 'reference'))) throw new Error('Active project required');
  const next = changeTaskStatus(editTask(task, changes), status, now);
  const today = localDate(new Date(now));
  return { ...next, projectId, context, due, waitingFor, time: changes.time === undefined ? task.time : changes.time, energy: changes.energy === undefined ? task.energy : changes.energy, urgent: changes.urgent ?? task.urgent, tagIds: validTagIds(changes.tagIds ?? task.tagIds ?? [], snapshot.tags), focus: changes.focus!==undefined?changes.focus:changes.focusToday === undefined ? task.focus : changes.focusToday ? today : task.focus === today ? null : task.focus };
}
export function trashTasks(snapshot: TaskSnapshot, ids: readonly string[], now: number): TaskSnapshot {
  const selected = new Set(ids);
  return { ...snapshot, tasks: snapshot.tasks.filter(t => !selected.has(t.id)), trash: [...(snapshot.trash ?? []), ...snapshot.tasks.filter(t => selected.has(t.id)).map(task => ({ task, deletedAt: now }))] };
}
export function restoreTrash(snapshot: TaskSnapshot, id: string): TaskSnapshot {
  const entry = snapshot.trash?.find(item => item.task.id === id);
  if (!entry || snapshot.tasks.some(task => task.id === id)) throw new Error('Trash item not available');
  const task = entry.task;
  const projectId = getProjects(snapshot).some(p => p.id === task.projectId && (p.status === 'active' || task.status === 'done' || task.status === 'reference')) ? task.projectId : null;
  return { ...snapshot, trash: snapshot.trash?.filter(item => item.task.id !== id), tasks: [...snapshot.tasks, { ...task, projectId, context: task.context && getContexts(snapshot).includes(task.context) ? task.context : null, tagIds: validTagIds(task.tagIds ?? [], snapshot.tags) }] };
}
export function oldDoneIds(tasks: readonly Task[], now: number): string[] {
  return tasks.filter(t => t.status === 'done' && t.doneAt !== null && now - t.doneAt >= 31 * 86400000).map(t => t.id);
}
