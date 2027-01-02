import type {Note} from '../../../../../shared/gtd/notes';
import type { Task } from './task';

import type { Project } from './workspace';

import type { Review } from './review';
import type { TrashedTask } from './taskLifecycle';

export interface Tag { id: string; name: string }
export interface TaskSnapshot { tasks: Task[]; tags: Tag[]; projects?: Project[]; contexts?: string[]; review?: Review; trash?: TrashedTask[]; notes?:Note[] }
export const normalizeTagName = (name: string) => name.trim().replace(/\s+/gu, ' ').normalize('NFC');
export const tagKey = (name: string) => normalizeTagName(name).toLocaleLowerCase('ru-RU');

export function tagNameError(name: string, tags: readonly Tag[], exceptId?: string): string | null {
  const clean = normalizeTagName(name);
  if (!clean || clean.length > 40) return 'Название: от 1 до 40 символов.';
  if (tags.some(tag => tag.id !== exceptId && tagKey(tag.name) === tagKey(clean))) return 'Такой тег уже существует.';
  return null;
}
export function putTag(snapshot: TaskSnapshot, id: string, name: string, rename = false): TaskSnapshot {
  if (rename !== snapshot.tags.some(tag => tag.id === id)) throw new Error('Invalid tag identity');
  const error = tagNameError(name, snapshot.tags, rename ? id : undefined);
  if (error) throw new Error(error);
  const tag = { id, name: normalizeTagName(name) };
  return { ...snapshot, tags: rename ? snapshot.tags.map(item => item.id === id ? tag : item) : [...snapshot.tags, tag] };
}
export function removeTag(snapshot: TaskSnapshot, id: string): TaskSnapshot {
  return {
    ...snapshot,
    tags: snapshot.tags.filter(tag => tag.id !== id),
    tasks: snapshot.tasks.map(task => task.tagIds?.includes(id) ? { ...task, tagIds: task.tagIds.filter(tagId => tagId !== id) } : task),
  };
}
export function validTagIds(ids: readonly string[], tags: readonly Tag[]): string[] {
  const known = new Set(tags.map(tag => tag.id));
  return [...new Set(ids)].filter(id => known.has(id));
}
export interface InboxFilter { query: string; tagIds: readonly string[]; untagged: boolean; order: 'oldest' | 'newest' }
export const DEFAULT_INBOX_FILTER: InboxFilter = { query: '', tagIds: [], untagged: false, order: 'oldest' };
export function filterInbox(tasks: readonly Task[], filter: InboxFilter): Task[] {
  const words = filter.query.trim().toLocaleLowerCase('ru-RU').split(/\s+/u).filter(Boolean);
  return tasks.filter(task => {
    if (task.status !== 'inbox') return false;
    const ids = task.tagIds ?? [];
    const text = (task.title + ' ' + task.notes).toLocaleLowerCase('ru-RU');
    return words.every(word => text.includes(word)) && (filter.untagged ? ids.length === 0 : filter.tagIds.every(id => ids.includes(id)));
  }).sort((a, b) => filter.order === 'oldest' ? a.createdAt - b.createdAt : b.createdAt - a.createdAt);
}
