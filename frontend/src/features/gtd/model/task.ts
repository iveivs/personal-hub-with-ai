import type {GtdMeta,History} from '../../../../../shared/gtd/model';
// Legacy-compatible domain model. Persistence and API mapping are separate.
export const TASK_STATUSES = ['inbox', 'next', 'waiting', 'calendar', 'someday', 'reference', 'done'] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];
export type OpenTaskStatus = Exclude<TaskStatus, 'done'>;
export type TaskEnergy = 'low' | 'mid' | 'high';
export type TaskTime = '5' | '15' | '30' | '60';

export interface Task {
  id: string;
  gtd?: GtdMeta;
  repeatHistory?: History[]; // isolated preview only
  title: string;
  notes: string;
  status: TaskStatus;
  context: string | null;
  time: TaskTime | null;
  energy: TaskEnergy | null;
  projectId: string | null;
  waitingFor: string;
  due: string | null;
  focus: string | null;
  createdAt: number;
  doneAt: number | null;
  tagIds?: string[];
  urgent?: boolean;
  prevStatus?: OpenTaskStatus;
}
