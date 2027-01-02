import {isDeferred,moscowDay,occurrence} from '../../../../../shared/gtd/model';
import type { Task, TaskEnergy, TaskTime, TaskStatus } from './task';
import { changeTaskStatus, editTask } from './taskOperations';
import { isDate, shiftDate } from '../../../shared/lib/dates';
export { isDate, localDate, shiftDate } from '../../../shared/lib/dates';

export const DEFAULT_CONTEXTS = ['@компьютер', '@телефон', '@дом', '@вне дома', '@везде'] as const;
export const TIME_OPTIONS = [{ value: '5', label: '5 мин' }, { value: '15', label: '15 мин' }, { value: '30', label: '30 мин' }, { value: '60', label: '1 час+' }] as const;
export const ENERGY_OPTIONS = [{ value: 'low', label: 'Мало сил' }, { value: 'mid', label: 'Средне' }, { value: 'high', label: 'Нужна голова' }] as const;
export const STATUS_LABELS: Record<TaskStatus, string> = { inbox: 'Входящие', next: 'Следующие действия', calendar: 'Календарь', waiting: 'Ожидание', someday: 'Когда-нибудь', reference: 'Справка', done: 'Сделано' };

export type ProcessDecision =
  | { status: 'next'; context: string | null; time: TaskTime | null; energy: TaskEnergy | null }
  | { status: 'calendar'; due: string }
  | { status: 'waiting'; waitingFor: string }
  | { status: 'someday' | 'reference' | 'done' };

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
export interface NextFilter { context: string; time: string; energy: string; importance?:string; urgent?:string; deferred?:string; query?:string; tagIds?:readonly string[]; order?:string }
export const DEFAULT_NEXT_FILTER: NextFilter = { context: 'all', time: 'any', energy: 'any' };
export function filterNext(tasks: readonly Task[], filter: NextFilter): Task[] {
  const rank = { low: 1, mid: 2, high: 3 };
  return tasks.filter(task => task.status === 'next'
    && (filter.deferred==='all'||(filter.deferred==='only'?isDeferred(task.gtd):!isDeferred(task.gtd)))
    && (filter.importance===undefined||filter.importance==='all'||(task.gtd?.importance??'normal')===filter.importance)
    && (filter.urgent===undefined||filter.urgent==='all'||!!task.urgent===(filter.urgent==='yes'))
    && (filter.deferred==='all'||filter.deferred==='only'||!task.gtd?.repeat||occurrence(task.gtd.repeat,task.gtd.repeat.index)<=moscowDay())
    && (!filter.query||[task.title,task.notes].join(' ').toLocaleLowerCase('ru-RU').includes(filter.query.toLocaleLowerCase('ru-RU')))
    && (!filter.tagIds||filter.tagIds.every(id=>task.tagIds?.includes(id)))
    && (filter.context === 'all' || (filter.context === 'none' ? !task.context : task.context === filter.context || task.context === '@везде'))
    && (filter.time === 'any' || !task.time || Number(task.time) <= Number(filter.time))
    && (filter.energy === 'any' || !task.energy || rank[task.energy] <= rank[filter.energy as TaskEnergy]))
    .sort((a,b)=>{
     const priority={high:0,normal:1,low:2};
     return (filter.order==='focus'?(a.focus??'9999').localeCompare(b.focus??'9999'):filter.order==='importance'?priority[a.gtd?.importance??'normal']-priority[b.gtd?.importance??'normal']:(a.due??'9999').localeCompare(b.due??'9999'))||Number(!!b.urgent)-Number(!!a.urgent)||priority[a.gtd?.importance??'normal']-priority[b.gtd?.importance??'normal']||a.createdAt-b.createdAt;
    });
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
