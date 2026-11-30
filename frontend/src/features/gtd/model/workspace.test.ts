import { describe, expect, it } from 'vitest';
import { createInboxTask, changeTaskStatus } from './taskOperations';
import { convertInboxToProject, addProjectStep, projectMoving, setProjectStatus, changeContext, getContexts } from './workspace';
import { removeTag, type TaskSnapshot } from './tags';
const base: TaskSnapshot = { tasks: [{ ...createInboxTask('Курс', { id: 'a', now: 1 }), tagIds: ['t'], notes: 'Заметка' }], tags: [{ id: 't', name: 'Школа' }] };
describe('workspace', () => {
  it('converts an inbox item atomically and preserves its data', () => {
    const next = convertInboxToProject(base, 'a', 'p', 'Курс', 'Готовый курс', 'Написать план', 2);
    expect(next.projects?.[0]).toMatchObject({ title: 'Курс', status: 'active' });
    expect(next.tasks[0]).toMatchObject({ id: 'a', title: 'Написать план', projectId: 'p', status: 'next', tagIds: ['t'], notes: 'Заметка' });
    expect(projectMoving(next, 'p')).toBe(true);
    expect(removeTag(next, 't').projects).toEqual(next.projects);
    expect(base.tasks[0].status).toBe('inbox');
  });
  it('requires a first action and prevents closing a project with open tasks', () => {
    expect(() => convertInboxToProject(base, 'a', 'p', 'Курс', '', ' ', 2)).toThrow();
    const next = convertInboxToProject(base, 'a', 'p', 'Курс', '', 'План', 2);
    expect(() => setProjectStatus(next, 'p', 'done')).toThrow();
    const done = { ...next, tasks: next.tasks.map(t => changeTaskStatus(t, 'done', 3)) };
    const closed = setProjectStatus(done, 'p', 'done');
    expect(closed.projects?.[0].status).toBe('done');
    expect(() => addProjectStep(closed, 'p', 'b', 'Шаг', 4)).toThrow();
  });
  it('renames and deletes contexts without losing tasks', () => {
    const state = { ...base, tasks: [{ ...base.tasks[0], context: '@дом' }] };
    const renamed = changeContext(state, '@дом', 'студия');
    expect(renamed.tasks[0].context).toBe('@студия');
    const removed = changeContext(renamed, '@студия', null);
    expect(removed.tasks[0].context).toBeNull();
    expect(getContexts(removed)).not.toContain('@студия');
    expect(() => changeContext(state, '@везде', null)).toThrow();
    expect(() => changeContext(state, null, 'ДОМ')).toThrow();
  });
});
