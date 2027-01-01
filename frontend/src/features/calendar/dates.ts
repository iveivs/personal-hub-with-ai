import { shiftDate, shiftMonth } from '../../shared/lib/dates';
import type { Task } from '../gtd/model/task';

export type CalendarView = 'day' | 'week' | 'fortnight' | 'month';
export function weekDays(day: string): string[] {
  const offset = (new Date(day + 'T12:00:00').getDay() + 6) % 7;
  return Array.from({length: 7}, (_, i) => shiftDate(day, i - offset));
}
export function fortnightDays(day:string){const first=weekDays(day)[0];return Array.from({length:14},(_,i)=>shiftDate(first,i));}
export function monthDays(day: string): string[] {
  const month = day.slice(0,7);
  const first = month + '-01';
  const last = shiftDate(shiftMonth(month, 1) + '-01', -1);
  const start = weekDays(first)[0];
  const end = weekDays(last)[6];
  const result: string[] = [];
  for (let date = start; date <= end; date = shiftDate(date, 1)) result.push(date);
  return result;
}
export function moveDate(day: string, view: CalendarView, direction: -1 | 1): string {
  if (view !== 'month') return shiftDate(day, direction * (view === 'week' ? 7 : view === 'fortnight' ? 14 : 1));
  const month = shiftMonth(day.slice(0,7), direction);
  const last = shiftDate(shiftMonth(month, 1) + '-01', -1);
  return month + '-' + String(Math.min(Number(day.slice(8)), Number(last.slice(8)))).padStart(2,'0');
}
export function scheduledTasks(tasks: readonly Task[], date: string): Task[] {
  return tasks.filter(task => task.due === date && task.status !== 'done' && task.status !== 'reference' && task.status !== 'someday');
}

export function taskSections(tasks:readonly Task[],date:string,linked:ReadonlySet<string>){const available=tasks.filter(t=>!linked.has(t.id)&&!["done","reference","someday"].includes(t.status));return {due:available.filter(t=>t.due===date),focus:available.filter(t=>t.focus===date&&t.due!==date)};}
