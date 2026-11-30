import type { TaskSnapshot } from './tags';
import { createInboxTask, changeTaskStatus } from './taskOperations';
import { DEFAULT_CONTEXTS } from './processing';

export interface Project { id: string; title: string; outcome: string; status: 'active' | 'done'; createdAt: number }
export const getProjects = (snapshot: TaskSnapshot): Project[] => snapshot.projects ?? [];
export const getContexts = (snapshot: TaskSnapshot): string[] => snapshot.contexts ?? [...DEFAULT_CONTEXTS];
export const projectMoving = (snapshot: TaskSnapshot, id: string) => snapshot.tasks.some(task => task.projectId === id && ['next', 'calendar', 'waiting'].includes(task.status));

export function createProject(snapshot: TaskSnapshot, id: string, title: string, outcome: string, now: number): TaskSnapshot {
  if (!title.trim() || getProjects(snapshot).some(project => project.id === id)) throw new Error('Invalid project');
  return { ...snapshot, projects: [...getProjects(snapshot), { id, title: title.trim(), outcome: outcome.trim(), status: 'active', createdAt: now }] };
}
export function editProject(snapshot: TaskSnapshot, id: string, title: string, outcome: string): TaskSnapshot {
  if (!title.trim() || !getProjects(snapshot).some(project => project.id === id)) throw new Error('Invalid project');
  return { ...snapshot, projects: getProjects(snapshot).map(project => project.id === id ? { ...project, title: title.trim(), outcome: outcome.trim() } : project) };
}
export function addProjectStep(snapshot: TaskSnapshot, projectId: string, taskId: string, title: string, now: number): TaskSnapshot {
  if (!getProjects(snapshot).some(project => project.id === projectId && project.status === 'active')) throw new Error('Active project required');
  if (snapshot.tasks.some(task => task.id === taskId)) throw new Error('Duplicate task');
  const task = { ...createInboxTask(title, { id: taskId, now }), projectId, status: 'next' as const };
  return { ...snapshot, tasks: [...snapshot.tasks, task] };
}
export function convertInboxToProject(snapshot: TaskSnapshot, taskId: string, projectId: string, title: string, outcome: string, first: string, now: number): TaskSnapshot {
  const task = snapshot.tasks.find(item => item.id === taskId && item.status === 'inbox');
  if (!task || !first.trim()) throw new Error('Inbox task and first action required');
  const next = createProject(snapshot, projectId, title, outcome, now);
  return { ...next, tasks: next.tasks.map(item => item.id === taskId ? { ...changeTaskStatus(item, 'next', now), title: first.trim(), projectId } : item) };
}
export function setProjectStatus(snapshot: TaskSnapshot, id: string, status: Project['status']): TaskSnapshot {
  if (!getProjects(snapshot).some(project => project.id === id)) throw new Error('Project not found');
  if (status === 'done' && snapshot.tasks.some(task => task.projectId === id && task.status !== 'done' && task.status !== 'reference')) throw new Error('Complete or move outstanding tasks first');
  return { ...snapshot, projects: getProjects(snapshot).map(project => project.id === id ? { ...project, status } : project) };
}
export function contextName(input: string): string {
  const value = input.trim().replace(/^@+/, '').trim();
  if (!value || value.length > 39) throw new Error('Invalid context');
  return '@' + value;
}
export function changeContext(snapshot: TaskSnapshot, old: string | null, input: string | null): TaskSnapshot {
  const contexts = getContexts(snapshot);
  if (old === '@везде' || (old !== null && !contexts.includes(old))) throw new Error('Protected or missing context');
  if (old === null && input === null) throw new Error('Invalid context operation');
  const value = input === null ? null : contextName(input);
  if (value && contexts.some(c => c !== old && c.toLocaleLowerCase('ru-RU') === value.toLocaleLowerCase('ru-RU'))) throw new Error('Duplicate context');
  return { ...snapshot, contexts: old === null ? [...contexts, value!] : contexts.flatMap(c => c === old ? value ? [value] : [] : [c]), tasks: old === null ? snapshot.tasks : snapshot.tasks.map(task => task.context === old ? { ...task, context: value } : task) };
}
