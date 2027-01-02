import {previewNoteChange} from '../notes/preview';
import type {NoteCommand,NoteReceipt,NotePreview} from '../../../../../shared/gtd/notes';
import {defaultGtd,planMeta,type GtdPatch} from '../../../../../shared/gtd/model';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { createPreviewTaskRepository, PREVIEW_TASKS_KEY, type TaskRepository } from '../data/taskRepository';
import type { Task,TaskStatus } from './task';
import { createInboxTask, toggleTaskCompletion, changeTaskStatus } from './taskOperations';
import { putTag, removeTag, validTagIds, type TaskSnapshot } from './tags';

import { processTask, type ProcessDecision, localDate } from './processing';

import { createProject, editProject, addProjectStep, convertInboxToProject, setProjectStatus, changeContext, getProjects, getContexts, type Project } from './workspace';

const storageError = 'Не удалось прочитать или сохранить тестовые данные. Проверь хранилище браузера. Записи не перезаписаны.';
type TaskState = TaskSnapshot & { error: string | null };
import { updateTask, trashTasks, restoreTrash, type TaskChanges } from './taskLifecycle';
import { getReview, toggleReviewStep, finishReview, type ReviewStepId } from './review';
export type { TaskChanges } from './taskLifecycle';
export type ActionResult<T> = T | Promise<T>;
export type VersionKind = 'task'|'project'|'tag'|'context';
export interface TaskActions extends TaskState {
  mode: 'preview'|'server';
  noteChange?:(cmd:NoteCommand)=>NoteReceipt|NotePreview|null;
  busy: boolean;
  getVersion(kind: VersionKind, id: string): number | undefined;
  trashItems(ids: readonly string[]): ActionResult<boolean>;
  restore(id: string): ActionResult<boolean>;
  reviewCheck(id: ReviewStepId): ActionResult<boolean>;
  reviewReset(): ActionResult<boolean>;
  reviewFinish(): ActionResult<boolean>;
  createProject(title: string, outcome: string): ActionResult<boolean>;
  editProject(id: string, title: string, outcome: string, expectedVersion?: number): ActionResult<boolean>;
  addProjectStep(id: string, title: string): ActionResult<boolean>;
  convertToProject(taskId: string, title: string, outcome: string, first: string, expectedVersion?: number): ActionResult<boolean>;
  setProjectStatus(id: string, status: Project['status']): ActionResult<boolean>;
  changeContext(old: string | null, name: string | null, expectedVersion?: number): ActionResult<boolean>;
  add(title: string, tagIds?: readonly string[], status?: TaskStatus, operationId?:string): ActionResult<boolean>;
  edit(id: string, changes: TaskChanges, expectedVersion?: number): ActionResult<boolean>;
  toggle(id: string): ActionResult<boolean>;
  process(id: string, title: string, decision: ProcessDecision, expectedVersion?: number): ActionResult<boolean>;
  returnToInbox(id: string): ActionResult<boolean>;
  toggleFocus(id: string): ActionResult<boolean>;
  createTag(name: string): ActionResult<string | null>;
  renameTag(id: string, name: string, expectedVersion?: number): ActionResult<boolean>;
  deleteTag(id: string): ActionResult<boolean>;
}
export const TaskContext = createContext<TaskActions | null>(null);
function browserRepository(): TaskRepository { return createPreviewTaskRepository(window.localStorage); }
function initialState(): TaskState {
  if (typeof window === 'undefined') return { tasks: [], tags: [], error: null };
  try { return { ...browserRepository().read(), error: null }; }
  catch { return { tasks: [], tags: [], error: storageError }; }
}
function previewChange(snapshot:TaskSnapshot,id:string,change:(t:Task)=>Task,patch?:GtdPatch):TaskSnapshot{
 const task=snapshot.tasks.find(t=>t.id===id);if(!task)throw Error('Missing task');
 const updated=change(task),now=Date.now();
 if(!patch&&!task.gtd?.repeat)return {...snapshot,tasks:snapshot.tasks.map(t=>t.id===id?updated:t)};
 const p=planMeta(task.gtd??defaultGtd(),patch,updated.status==='done'&&task.status!=='done',now,crypto.randomUUID());
 const current={...updated,gtd:p.meta,repeatHistory:[...(task.repeatHistory??[]),...p.history.map(x=>x.entry)]};
 const next=p.next?{...updated,id:crypto.randomUUID(),status:'next' as const,createdAt:now,doneAt:null,prevStatus:undefined,due:null,focus:null,waitingFor:'',gtd:p.next,repeatHistory:[]}:null;
 return {...snapshot,tasks:[...snapshot.tasks.map(t=>t.id===id?current:t),...(next?[next]:[])]};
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
    ...state, mode: 'preview', busy: false, getVersion: () => undefined,
    projects: getProjects(state), contexts: getContexts(state),
    noteChange:cmd=>{let result:NoteReceipt|NotePreview|null=null;return update(snapshot=>{const changed=previewNoteChange(snapshot,cmd,Date.now());result=changed.result;return changed.snapshot;})?result:null;},
    add: (title, tagIds = [],status='inbox',operationId) => update(snapshot => ({ ...snapshot, tasks: [...snapshot.tasks, { ...createInboxTask(title, { id: operationId??crypto.randomUUID(), now: Date.now() }), status, tagIds: validTagIds(tagIds, snapshot.tags) }] })),
    edit: (id, changes) => update(snapshot => {
      if (!snapshot.tasks.some(task => task.id === id)) throw new Error('Task not found');
      return previewChange(snapshot,id,t=>updateTask(snapshot,t,changes,Date.now()),changes.gtdPatch);
    }),
    toggle: id => update(snapshot => {
      if (!snapshot.tasks.some(task => task.id === id)) throw new Error('Task not found');
      return previewChange(snapshot,id,t=>toggleTaskCompletion(t,Date.now()));
    }),
    process: (id, title, decision) => update(snapshot => {
      if (!snapshot.tasks.some(task => task.id === id)) throw new Error('Task not found');
      return { ...snapshot, tasks: snapshot.tasks.map(task => task.id === id ? processTask(task, title, decision, Date.now()) : task) };
    }),
    returnToInbox: id => update(snapshot => ({ ...snapshot, tasks: snapshot.tasks.map(task => task.id === id ? changeTaskStatus(task, 'inbox', Date.now()) : task) })),
    toggleFocus: id => update(snapshot => ({ ...snapshot, tasks: snapshot.tasks.map(task => task.id === id && task.status !== 'done' ? { ...task, focus: task.focus === localDate() ? null : localDate() } : task) })),
    trashItems: ids => update(snapshot => trashTasks(snapshot, ids, Date.now())),
    restore: id => update(snapshot => restoreTrash(snapshot, id)),
    reviewCheck: id => update(snapshot => ({ ...snapshot, review: toggleReviewStep(getReview(snapshot), id) })),
    reviewReset: () => update(snapshot => ({ ...snapshot, review: { ...getReview(snapshot), checks: {} } })),
    reviewFinish: () => update(snapshot => ({ ...snapshot, review: finishReview(getReview(snapshot), Date.now()) })),
    createProject: (title, outcome) => update(snapshot => createProject(snapshot, crypto.randomUUID(), title, outcome, Date.now())),
    editProject: (id, title, outcome) => update(snapshot => editProject(snapshot, id, title, outcome)),
    addProjectStep: (id, title) => update(snapshot => addProjectStep(snapshot, id, crypto.randomUUID(), title, Date.now())),
    convertToProject: (id, title, outcome, first) => update(snapshot => convertInboxToProject(snapshot, id, crypto.randomUUID(), title, outcome, first, Date.now())),
    setProjectStatus: (id, status) => update(snapshot => setProjectStatus(snapshot, id, status)),
    changeContext: (old, name) => update(snapshot => changeContext(snapshot, old, name)),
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
