import type { Task, TaskStatus } from './task';

export interface TaskIdentity {
  id: string;
  now: number;
}

/** Pure creation: the caller supplies the identity and clock. */
export function createInboxTask(title: string, identity: TaskIdentity): Task {
  const cleanTitle = title.trim();
  if (!cleanTitle) throw new Error('Task title must not be empty');
  return {
    id: identity.id,
    title: cleanTitle,
    notes: '',
    status: 'inbox',
    context: null,
    time: null,
    energy: null,
    projectId: null,
    waitingFor: '',
    due: null,
    focus: null,
    createdAt: identity.now,
    doneAt: null,
    urgent: false,
  };
}

/** Preserve existing fields; repeat completion must not reset its timestamp. */
export function changeTaskStatus(task: Task, status: TaskStatus, now: number): Task {
  if (task.status === status) return task;
  if (status === 'done' && task.status !== 'done') {
    return { ...task, status, prevStatus: task.status, doneAt: now };
  }
  return { ...task, status, doneAt: null };
}

export function toggleTaskCompletion(task: Task, now: number): Task {
  return changeTaskStatus(task, task.status === 'done' ? task.prevStatus ?? 'next' : 'done', now);
}

export function selectInboxTasks(tasks: readonly Task[]): Task[] {
  return tasks.filter(task => task.status === 'inbox');
}

export function editTask(task: Task, changes: Pick<Task, 'title' | 'notes'>): Task {
  const title = changes.title.trim();
  if (!title) throw new Error('Task title must not be empty');
  return { ...task, title, notes: changes.notes };
}
