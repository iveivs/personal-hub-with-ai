import { describe, expect, it } from 'vitest';
import { createInboxTask } from './taskOperations';
import { processTask, filterNext, calendarGroups, DEFAULT_NEXT_FILTER, isDate } from './processing';

const task = { ...createInboxTask('Задача', { id: 'one', now: 1 }), tagIds: ['tag'], notes: 'Заметка' };
describe('GTD processing', () => {
  it('moves an inbox item without losing tags, notes or identity', () => {
    expect(processTask(task, ' Позвонить ', { status: 'waiting', waitingFor: ' Ответ ' }, 2)).toMatchObject({ id: 'one', title: 'Позвонить', tagIds: ['tag'], notes: 'Заметка', status: 'waiting', waitingFor: 'Ответ' });
    expect(task.status).toBe('inbox');
  });
  it('rejects invalid date, missing person and non-inbox source', () => {
    expect(isDate('2026-02-30')).toBe(false);
    expect(isDate('2028-02-29')).toBe(true);
    expect(() => processTask(task, 'Задача', { status: 'calendar', due: '2026-02-30' }, 2)).toThrow();
    expect(() => processTask(task, 'Задача', { status: 'waiting', waitingFor: ' ' }, 2)).toThrow();
    expect(() => processTask({ ...task, status: 'next' }, 'Задача', { status: 'done' }, 2)).toThrow();
  });
  it('filters next actions by time, context and energy', () => {
    const next = processTask(task, task.title, { status: 'next', context: '@везде', time: '15', energy: 'low' }, 2);
    expect(filterNext([next], { context: '@дом', time: '15', energy: 'mid' })).toEqual([next]);
    expect(filterNext([next], { ...DEFAULT_NEXT_FILTER, time: '5' })).toEqual([]);
  });
  it('groups due dates without timezone conversion', () => {
    const tasks = ['2026-11-29', '2026-11-30', '2026-12-01', '2026-12-04', '2026-12-20'].map((due, i) => processTask({ ...task, id: String(i) }, task.title, { status: 'calendar', due }, 2));
    expect(calendarGroups(tasks, '2026-11-30').map(g => g.label)).toEqual(['Просрочено', 'Сегодня', 'Завтра', 'Ближайшие 7 дней', 'Позже']);
  });
});
