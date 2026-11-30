import { describe, expect, it } from 'vitest';
import { REVIEW_STEPS, getReview, toggleReviewStep, finishReview, reviewOverdue, reviewCount } from './review';
import { createInboxTask } from './taskOperations';
import { trashTasks, restoreTrash, updateTask } from './taskLifecycle';
import type { TaskSnapshot } from './tags';
const task = createInboxTask('Тест', { id: 'a', now: 1 });
const base: TaskSnapshot = { tasks: [task], tags: [] };
describe('review and task lifecycle', () => {
  it('requires all nine steps, then resets checks and records completion', () => {
    const initial = getReview(base);
    expect(reviewOverdue(initial, 10)).toBe(true);
    expect(() => finishReview(initial, 10)).toThrow();
    const done = REVIEW_STEPS.reduce((review, step) => toggleReviewStep(review, step.id), initial);
    expect(reviewCount(done)).toBe(9);
    const finished = finishReview(done, 10);
    expect(finished).toEqual({ checks: {}, lastDone: 10 });
    expect(reviewOverdue(finished, 10 + 7 * 86400000)).toBe(true);
    expect(reviewOverdue(finished, 11)).toBe(false);
  });
  it('moves a task to trash and restores without duplicates', () => {
    const deleted = trashTasks(base, ['a'], 2);
    expect(deleted.tasks).toEqual([]);
    expect(deleted.trash?.[0].task).toEqual(task);
    const restored = restoreTrash(deleted, 'a');
    expect(restored.tasks[0]).toMatchObject(task);
    expect(restored.trash).toEqual([]);
    expect(() => restoreTrash(restored, 'a')).toThrow();
  });
  it('validates metadata and retains task identity', () => {
    expect(() => updateTask(base, task, { title: 'Тест', notes: '', status: 'calendar' }, 2)).toThrow();
    expect(updateTask(base, task, { title: 'Новая', notes: 'Заметка', status: 'calendar', due: '2026-12-01' }, 2)).toMatchObject({ id: 'a', title: 'Новая', status: 'calendar', due: '2026-12-01' });
  });
});
