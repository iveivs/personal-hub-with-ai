import { describe, expect, it } from 'vitest';
import { changeTaskStatus, createInboxTask, editTask, selectInboxTasks, toggleTaskCompletion } from './taskOperations';

const identity = { id: 'test-1', now: 1000 };

describe('GTD task rules', () => {
  it('creates an inbox task with legacy-compatible defaults', () => {
    expect(createInboxTask('  Пример задачи  ', identity)).toEqual({
      id: 'test-1', title: 'Пример задачи', notes: '', status: 'inbox',
      context: null, time: null, energy: null, projectId: null, waitingFor: '',
      due: null, focus: null, createdAt: 1000, doneAt: null, urgent: false,
    });
  });
  it('rejects whitespace-only titles', () => {
    expect(() => createInboxTask('  ', identity)).toThrow();
  });
  it('selects only inbox tasks without mutating input', () => {
    const first = createInboxTask('Первая', identity);
    const second = changeTaskStatus(createInboxTask('Вторая', { id: 'test-2', now: 1001 }), 'next', 1002);
    const tasks = Object.freeze([Object.freeze(first), Object.freeze(second)]);
    expect(selectInboxTasks(tasks)).toEqual([first]);
    expect(tasks).toHaveLength(2);
  });
  it('restores previous status and preserves domain fields', () => {
    const task = { ...createInboxTask('Задача', identity), status: 'waiting' as const, waitingFor: 'Ответ', urgent: true };
    const completed = toggleTaskCompletion(task, 2000);
    expect(completed).toMatchObject({ status: 'done', prevStatus: 'waiting', doneAt: 2000, urgent: true });
    expect(toggleTaskCompletion(completed, 3000)).toEqual({ ...task, prevStatus: 'waiting' });
    expect(task.status).toBe('waiting');
  });
  it('does not reset completion timestamp when repeated', () => {
    const done = changeTaskStatus(createInboxTask('Задача', identity), 'done', 2000);
    expect(changeTaskStatus(done, 'done', 3000)).toBe(done);
  });
  it('restores legacy completed tasks without a previous status to next', () => {
    const task = { ...createInboxTask('Задача', identity), status: 'done' as const, doneAt: 2000 };
    expect(toggleTaskCompletion(task, 3000)).toMatchObject({ status: 'next', doneAt: null });
  });
});

it('edits title and notes without altering task metadata', () => {
  const task = Object.freeze(createInboxTask('Старая', identity));
  expect(editTask(task, { title: ' Новая ', notes: 'Заметка' })).toEqual({ ...task, title: 'Новая', notes: 'Заметка' });
  expect(() => editTask(task, { title: ' ', notes: '' })).toThrow();
});
