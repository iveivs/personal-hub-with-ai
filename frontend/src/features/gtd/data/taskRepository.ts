import {isNote} from '../../../../../shared/gtd/notes';
import { isTask,isTag,isProject,isReview,isTrashedTask } from './validators';

import { tagKey, type TaskSnapshot } from '../model/tags';






export const PREVIEW_TASKS_KEY = 'personalhub.react.preview.tasks.v1';
export interface TaskRepository {
  read(): TaskSnapshot;
  write(snapshot: TaskSnapshot): void;
}

type StoragePort = Pick<Storage, 'getItem' | 'setItem'>;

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
      const notes='notes' in data?data.notes:undefined;
      if(notes!==undefined&&(!Array.isArray(notes)||!notes.every(isNote)||new Set(notes.map(n=>n.id)).size!==notes.length))throw Error('Invalid preview notes');
      return { tasks, tags,...(notes===undefined?{}:{notes}), ...(review !== undefined ? { review } : {}), ...(trash !== undefined ? { trash } : {}), ...(projects !== undefined ? { projects } : {}), ...(contexts !== undefined ? { contexts } : {}) };
    },
    write(snapshot) {
      storage.setItem(PREVIEW_TASKS_KEY, JSON.stringify({ version: 4, ...snapshot }));
    },
  };
}
