import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { createPreviewTaskRepository, PREVIEW_TASKS_KEY, type TaskRepository } from '../data/taskRepository';
import type { Task } from './task';
import { createInboxTask, editTask, toggleTaskCompletion, changeTaskStatus } from './taskOperations';
import { putTag, removeTag, validTagIds, type TaskSnapshot } from './tags';

import { processTask, type ProcessDecision, localDate } from './processing';

const storageError = 'Не удалось прочитать или сохранить тестовые данные. Проверь хранилище браузера. Записи не перезаписаны.';
type TaskState = TaskSnapshot & { error: string | null };
export type TaskChanges = Pick<Task, 'title' | 'notes'> & { tagIds?: readonly string[] };
interface TaskActions extends TaskState {
  add(title: string, tagIds?: readonly string[]): boolean;
  edit(id: string, changes: TaskChanges): boolean;
  toggle(id: string): boolean;
  process(id: string, title: string, decision: ProcessDecision): boolean;
  returnToInbox(id: string): boolean;
  toggleFocus(id: string): boolean;
  createTag(name: string): string | null;
  renameTag(id: string, name: string): boolean;
  deleteTag(id: string): boolean;
}
const TaskContext = createContext<TaskActions | null>(null);
function browserRepository(): TaskRepository { return createPreviewTaskRepository(window.localStorage); }
function initialState(): TaskState {
  if (typeof window === 'undefined') return { tasks: [], tags: [], error: null };
  try { return { ...browserRepository().read(), error: null }; }
  catch { return { tasks: [], tags: [], error: storageError }; }
}
export function TaskProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState(initialState);
  useEffect(() => {
    const refresh = (event: StorageEvent) => {
      if (event.key === PREVIEW_TASKS_KEY || event.key === null) setState(initialState());
    };
    window.addEventListener('storage', refresh);
    return () => window.removeEventListener('storage', refresh);
  }, []);
  function update(transform: (snapshot: TaskSnapshot) => TaskSnapshot): boolean {
    try {
      const repo = browserRepository();
      const snapshot = transform(repo.read());
      repo.write(snapshot);
      setState({ ...snapshot, error: null });
      return true;
    } catch {
      setState(current => ({ ...current, error: storageError }));
      return false;
    }
  }
  return <TaskContext.Provider value={{
    ...state,
    add: (title, tagIds = []) => update(snapshot => ({ ...snapshot, tasks: [...snapshot.tasks, { ...createInboxTask(title, { id: crypto.randomUUID(), now: Date.now() }), tagIds: validTagIds(tagIds, snapshot.tags) }] })),
    edit: (id, changes) => update(snapshot => {
      if (!snapshot.tasks.some(task => task.id === id)) throw new Error('Task not found');
      return { ...snapshot, tasks: snapshot.tasks.map(task => task.id === id
        ? { ...editTask(task, changes), tagIds: validTagIds(changes.tagIds ?? task.tagIds ?? [], snapshot.tags) } : task) };
    }),
    toggle: id => update(snapshot => {
      if (!snapshot.tasks.some(task => task.id === id)) throw new Error('Task not found');
      return { ...snapshot, tasks: snapshot.tasks.map(task => task.id === id ? toggleTaskCompletion(task, Date.now()) : task) };
    }),
    process: (id, title, decision) => update(snapshot => {
      if (!snapshot.tasks.some(task => task.id === id)) throw new Error('Task not found');
      return { ...snapshot, tasks: snapshot.tasks.map(task => task.id === id ? processTask(task, title, decision, Date.now()) : task) };
    }),
    returnToInbox: id => update(snapshot => ({ ...snapshot, tasks: snapshot.tasks.map(task => task.id === id ? changeTaskStatus(task, 'inbox', Date.now()) : task) })),
    toggleFocus: id => update(snapshot => ({ ...snapshot, tasks: snapshot.tasks.map(task => task.id === id && task.status !== 'done' ? { ...task, focus: task.focus === localDate() ? null : localDate() } : task) })),
    createTag: name => {
      const id = crypto.randomUUID();
      return update(snapshot => putTag(snapshot, id, name)) ? id : null;
    },
    renameTag: (id, name) => update(snapshot => putTag(snapshot, id, name, true)),
    deleteTag: id => update(snapshot => removeTag(snapshot, id)),
  }}>{children}</TaskContext.Provider>;
}
export function useTasks() {
  const context = useContext(TaskContext);
  if (!context) throw new Error('TaskProvider is required');
  return context;
}
