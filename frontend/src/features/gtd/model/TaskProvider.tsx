import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { createPreviewTaskRepository, PREVIEW_TASKS_KEY, type TaskRepository } from '../data/taskRepository';
import type { Task } from './task';
import { createInboxTask, editTask, toggleTaskCompletion } from './taskOperations';

const storageError = 'Не удалось прочитать или сохранить тестовые задачи. Проверь доступ к хранилищу браузера. Записи не перезаписаны.';
type TaskState = { tasks: Task[]; error: string | null };
interface TaskActions extends TaskState {
  add(title: string): boolean;
  edit(id: string, changes: Pick<Task, 'title' | 'notes'>): boolean;
  toggle(id: string): boolean;
}
const TaskContext = createContext<TaskActions | null>(null);
function browserRepository(): TaskRepository {
  return createPreviewTaskRepository(window.localStorage);
}
function initialState(): TaskState {
  if (typeof window === 'undefined') return { tasks: [], error: null };
  try { return { tasks: browserRepository().read(), error: null }; }
  catch { return { tasks: [], error: storageError }; }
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

  function update(transform: (tasks: Task[]) => Task[]): boolean {
    try {
      const repo = browserRepository();
      // Re-read before every mutation; never overwrite malformed stored records.
      const tasks = transform(repo.read());
      repo.write(tasks);
      setState({ tasks, error: null });
      return true;
    } catch {
      setState(current => ({ ...current, error: storageError }));
      return false;
    }
  }

  return <TaskContext.Provider value={{
    ...state,
    add: title => update(tasks => [...tasks, createInboxTask(title, { id: crypto.randomUUID(), now: Date.now() })]),
    edit: (id, changes) => update(tasks => {
      if (!tasks.some(task => task.id === id)) throw new Error('Task not found');
      return tasks.map(task => task.id === id ? editTask(task, changes) : task);
    }),
    toggle: id => update(tasks => {
      if (!tasks.some(task => task.id === id)) throw new Error('Task not found');
      return tasks.map(task => task.id === id ? toggleTaskCompletion(task, Date.now()) : task);
    }),
  }}>{children}</TaskContext.Provider>;
}

export function useTasks() {
  const context = useContext(TaskContext);
  if (!context) throw new Error('TaskProvider is required');
  return context;
}
