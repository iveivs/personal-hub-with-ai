import { TASK_STATUSES, type Task } from '../model/task';

export const PREVIEW_TASKS_KEY = 'personalhub.react.preview.tasks.v1';
export interface TaskRepository {
  read(): Task[];
  write(tasks: readonly Task[]): void;
}

type StoragePort = Pick<Storage, 'getItem' | 'setItem'>;

function isTask(value: unknown): value is Task {
  if (!value || typeof value !== 'object') return false;
  const t = value as Record<string, unknown>;
  const nullableText = (v: unknown) => v === null || typeof v === 'string';
  const timestamp = (v: unknown) => typeof v === 'number' && Number.isFinite(v);
  return typeof t.id === 'string' && !!t.id
    && typeof t.title === 'string' && !!t.title.trim()
    && typeof t.notes === 'string' && typeof t.waitingFor === 'string'
    && TASK_STATUSES.some(status => status === t.status)
    && [t.context, t.projectId, t.due, t.focus].every(nullableText)
    && (t.time === null || ['5', '15', '30', '60'].some(v => v === t.time))
    && (t.energy === null || ['low', 'mid', 'high'].some(v => v === t.energy))
    && timestamp(t.createdAt) && (t.doneAt === null || timestamp(t.doneAt))
    && (t.urgent === undefined || typeof t.urgent === 'boolean')
    && (t.prevStatus === undefined || TASK_STATUSES.some(v => v !== 'done' && v === t.prevStatus));
}

export function createPreviewTaskRepository(storage: StoragePort): TaskRepository {
  return {
    read() {
      const raw = storage.getItem(PREVIEW_TASKS_KEY);
      if (raw === null) return [];
      const data: unknown = JSON.parse(raw);
      if (!data || typeof data !== 'object' || !('version' in data) || data.version !== 1 || !('tasks' in data) || !Array.isArray(data.tasks)) {
        throw new Error('Invalid preview storage');
      }
      const tasks: unknown[] = data.tasks;
      if (!tasks.every(isTask) || new Set(tasks.map(task => task.id)).size !== tasks.length) {
        throw new Error('Invalid preview tasks');
      }
      return tasks;
    },
    write(tasks) {
      storage.setItem(PREVIEW_TASKS_KEY, JSON.stringify({ version: 1, tasks }));
    },
  };
}
