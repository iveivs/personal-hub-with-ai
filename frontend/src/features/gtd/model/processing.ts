import type { Task, TaskEnergy, TaskTime, TaskStatus } from './task';
import { changeTaskStatus, editTask } from './taskOperations';

export const DEFAULT_CONTEXTS = ['@компьютер', '@телефон', '@дом', '@вне дома', '@везде'] as const;
export const TIME_OPTIONS = [{ value: '5', label: '5 мин' }, { value: '15', label: '15 мин' }, { value: '30', label: '30 мин' }, { value: '60', label: '1 час+' }] as const;
export const ENERGY_OPTIONS = [{ value: 'low', label: 'Мало сил' }, { value: 'mid', label: 'Средне' }, { value: 'high', label: 'Нужна голова' }] as const;
export const STATUS_LABELS: Record<TaskStatus, string> = { inbox: 'Входящие', next: 'Следующие действия', calendar: 'Календарь', waiting: 'Ожидание', someday: 'Когда-нибудь', reference: 'Справка', done: 'Сделано' };

export type ProcessDecision =
  | { status: 'next'; context: string | null; time: TaskTime | null; energy: TaskEnergy | null }
  | { status: 'calendar'; due: string }
  | { status: 'waiting'; waitingFor: string }
  | { status: 'someday' | 'reference' | 'done' };

export function isDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value + 'T00:00:00Z');
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function processTask(task: Task, title: string, decision: ProcessDecision, now: number): Task {
  if (task.status !== 'inbox') throw new Error('Only inbox tasks can be processed');
  const next = changeTaskStatus(editTask(task, { title, notes: task.notes }), decision.status, now);
  switch (decision.status) {
    case 'next': return { ...next, context: decision.context, time: decision.time, energy: decision.energy, waitingFor: '', due: null };
    case 'calendar':
      if (!isDate(decision.due)) throw new Error('Valid calendar date required');
      return { ...next, due: decision.due, waitingFor: '' };
    case 'waiting':
      if (!decision.waitingFor.trim()) throw new Error('Waiting contact required');
      return { ...next, waitingFor: decision.waitingFor.trim(), due: null };
    default: return next;
  }
}
export function localDate(date = new Date()): string {
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
}
export function shiftDate(date: string, days: number): string {
  const d = new Date(date + 'T12:00:00');
  d.setDate(d.getDate() + days);
  return localDate(d);
}

export interface NextFilter { context: string; time: string; energy: string }
export const DEFAULT_NEXT_FILTER: NextFilter = { context: 'all', time: 'any', energy: 'any' };
export function filterNext(tasks: readonly Task[], filter: NextFilter): Task[] {
  const rank = { low: 1, mid: 2, high: 3 };
  return tasks.filter(task => task.status === 'next'
    && (filter.context === 'all' || (filter.context === 'none' ? !task.context : task.context === filter.context || task.context === '@везде'))
    && (filter.time === 'any' || !task.time || Number(task.time) <= Number(filter.time))
    && (filter.energy === 'any' || !task.energy || rank[task.energy] <= rank[filter.energy as TaskEnergy]))
    .sort((a, b) => (a.due ?? '9999').localeCompare(b.due ?? '9999') || a.createdAt - b.createdAt);
}
export function calendarGroups(tasks: readonly Task[], today: string) {
  const tomorrow = shiftDate(today, 1), week = shiftDate(today, 7);
  const groups = [
    { label: 'Просрочено', match: (d: string) => d < today },
    { label: 'Сегодня', match: (d: string) => d === today },
    { label: 'Завтра', match: (d: string) => d === tomorrow },
    { label: 'Ближайшие 7 дней', match: (d: string) => d > tomorrow && d <= week },
    { label: 'Позже', match: (d: string) => d > week },
  ];
  const dated = tasks.filter(task => task.status === 'calendar').sort((a, b) => (a.due ?? '').localeCompare(b.due ?? ''));
  return [...groups.map(group => ({ label: group.label, tasks: dated.filter(task => task.due && group.match(task.due)) })), { label: 'Без даты', tasks: dated.filter(task => !task.due) }].filter(group => group.tasks.length);
}
