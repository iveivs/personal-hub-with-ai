import { TASK_STATUSES, type Task } from '../model/task';

import { normalizeTagName, tagKey, type Tag, type TaskSnapshot } from '../model/tags';

import type { Project } from '../model/workspace';

import { REVIEW_STEPS, type Review } from '../model/review';
import type { TrashedTask } from '../model/taskLifecycle';

export const PREVIEW_TASKS_KEY = 'personalhub.react.preview.tasks.v1';
export interface TaskRepository {
  read(): TaskSnapshot;
  write(snapshot: TaskSnapshot): void;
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
    && (t.tagIds === undefined || (Array.isArray(t.tagIds) && t.tagIds.every(id => typeof id === 'string') && new Set(t.tagIds).size === t.tagIds.length))
    && (t.urgent === undefined || typeof t.urgent === 'boolean')
    && (t.prevStatus === undefined || TASK_STATUSES.some(v => v !== 'done' && v === t.prevStatus));
}

function isTag(value: unknown): value is Tag {
  if (!value || typeof value !== 'object') return false;
  const tag = value as Record<string, unknown>;
  return typeof tag.id === 'string' && !!tag.id && typeof tag.name === 'string' && tag.name.length > 0 && tag.name.length <= 40 && normalizeTagName(tag.name) === tag.name;
}

function isProject(value: unknown): value is Project {
  if (!value || typeof value !== 'object') return false;
  const p = value as Record<string, unknown>;
  return typeof p.id === 'string' && !!p.id && typeof p.title === 'string' && !!p.title.trim() && typeof p.outcome === 'string' && (p.status === 'active' || p.status === 'done') && typeof p.createdAt === 'number' && Number.isFinite(p.createdAt);
}

function isReview(value: unknown): value is Review {
  if (!value || typeof value !== 'object') return false;
  const r = value as Record<string, unknown>;
  return (r.lastDone === null || (typeof r.lastDone === 'number' && Number.isFinite(r.lastDone))) && !!r.checks && typeof r.checks === 'object' && !Array.isArray(r.checks) && Object.entries(r.checks).every(([key, checked]) => REVIEW_STEPS.some(step => step.id === key) && typeof checked === 'boolean');
}
function isTrashedTask(value: unknown): value is TrashedTask {
  if (!value || typeof value !== 'object') return false;
  const r = value as Record<string, unknown>;
  return isTask(r.task) && typeof r.deletedAt === 'number' && Number.isFinite(r.deletedAt);
}
export function createPreviewTaskRepository(storage: StoragePort): TaskRepository {
  return {
    read() {
      const raw = storage.getItem(PREVIEW_TASKS_KEY);
      if (raw === null) return { tasks: [], tags: [] };
      const data: unknown = JSON.parse(raw);
      if (!data || typeof data !== 'object' || !('version' in data) || (data.version !== 1 && data.version !== 2 && data.version !== 3 && data.version !== 4) || !('tasks' in data) || !Array.isArray(data.tasks)) throw new Error('Invalid preview storage');
      const tasks: unknown[] = data.tasks;
      if (!tasks.every(isTask) || new Set(tasks.map(task => task.id)).size !== tasks.length) throw new Error('Invalid preview tasks');
      const tags: unknown[] = data.version === 1 ? [] : ('tags' in data && Array.isArray(data.tags) ? data.tags : [null]);
      if (!tags.every(isTag) || new Set(tags.map(tag => tag.id)).size !== tags.length || new Set(tags.map(tag => tagKey(tag.name))).size !== tags.length) throw new Error('Invalid preview tags');
      const ids = new Set(tags.map(tag => tag.id));
      if (tasks.some(task => task.tagIds?.some(id => !ids.has(id)))) throw new Error('Unknown tag reference');
      const projects: unknown = 'projects' in data ? data.projects : undefined;
      const contexts: unknown = 'contexts' in data ? data.contexts : undefined;
      if (projects !== undefined && (!Array.isArray(projects) || !projects.every(isProject) || new Set(projects.map(p => p.id)).size !== projects.length)) throw new Error('Invalid projects');
      if (contexts !== undefined && (!Array.isArray(contexts) || !contexts.every((c: unknown) => typeof c === 'string' && c.startsWith('@') && c.length > 1) || !contexts.includes('@везде') || new Set(contexts.map(c => c.toLocaleLowerCase('ru-RU'))).size !== contexts.length)) throw new Error('Invalid contexts');
      const projectIds = new Set((projects ?? []).map(p => p.id));
      if (tasks.some(task => task.projectId !== null && !projectIds.has(task.projectId))) throw new Error('Unknown project reference');
      const review = 'review' in data ? data.review : undefined;
      const trash = 'trash' in data ? data.trash : undefined;
      if (review !== undefined && !isReview(review)) throw new Error('Invalid review');
      if (trash !== undefined && (!Array.isArray(trash) || !trash.every(isTrashedTask) || new Set([...tasks.map(t => t.id), ...trash.map(t => t.task.id)]).size !== tasks.length + trash.length)) throw new Error('Invalid trash');
      return { tasks, tags, ...(review !== undefined ? { review } : {}), ...(trash !== undefined ? { trash } : {}), ...(projects !== undefined ? { projects } : {}), ...(contexts !== undefined ? { contexts } : {}) };
    },
    write(snapshot) {
      storage.setItem(PREVIEW_TASKS_KEY, JSON.stringify({ version: 4, ...snapshot }));
    },
  };
}
