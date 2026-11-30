import {TASK_STATUSES,type Task} from '../model/task';
import {normalizeTagName,type Tag} from '../model/tags';
import type {Project} from '../model/workspace';
import {REVIEW_STEPS,type Review} from '../model/review';
import type {TrashedTask} from '../model/taskLifecycle';
export function isTask(value: unknown): value is Task {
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

export function isTag(value: unknown): value is Tag {
  if (!value || typeof value !== 'object') return false;
  const tag = value as Record<string, unknown>;
  return typeof tag.id === 'string' && !!tag.id && typeof tag.name === 'string' && tag.name.length > 0 && tag.name.length <= 40 && normalizeTagName(tag.name) === tag.name;
}

export function isProject(value: unknown): value is Project {
  if (!value || typeof value !== 'object') return false;
  const p = value as Record<string, unknown>;
  return typeof p.id === 'string' && !!p.id && typeof p.title === 'string' && !!p.title.trim() && typeof p.outcome === 'string' && (p.status === 'active' || p.status === 'done') && typeof p.createdAt === 'number' && Number.isFinite(p.createdAt);
}

export function isReview(value: unknown): value is Review {
  if (!value || typeof value !== 'object') return false;
  const r = value as Record<string, unknown>;
  return (r.lastDone === null || (typeof r.lastDone === 'number' && Number.isFinite(r.lastDone))) && !!r.checks && typeof r.checks === 'object' && !Array.isArray(r.checks) && Object.entries(r.checks).every(([key, checked]) => REVIEW_STEPS.some(step => step.id === key) && typeof checked === 'boolean');
}
export function isTrashedTask(value: unknown): value is TrashedTask {
  if (!value || typeof value !== 'object') return false;
  const r = value as Record<string, unknown>;
  return isTask(r.task) && typeof r.deletedAt === 'number' && Number.isFinite(r.deletedAt);
}
