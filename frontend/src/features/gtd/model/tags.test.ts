import { describe, expect, it } from 'vitest';
import { createInboxTask, toggleTaskCompletion } from './taskOperations';
import { filterInbox, putTag, removeTag, tagNameError, validTagIds, DEFAULT_INBOX_FILTER, type TaskSnapshot } from './tags';

const make = (id: string, title: string, now: number, tagIds: string[] = []) => ({ ...createInboxTask(title, { id, now }), tagIds });
const base: TaskSnapshot = {
  tags: [{ id: 'buy', name: 'Купить' }, { id: 'work', name: 'Школа' }],
  tasks: [make('1', 'Кабель', 1, ['buy', 'work']), make('2', 'Кофе', 2, ['buy']), { ...make('3', 'Видео', 3), notes: 'Урок ритма' }],
};
describe('user tags and inbox triage', () => {
  it('creates a normalized custom tag and rejects case-insensitive duplicates', () => {
    const next = putTag(base, 'lang', ' Болгарский   язык ');
    expect(next.tags.at(-1)).toEqual({ id: 'lang', name: 'Болгарский язык' });
    expect(tagNameError('болгарский язык', next.tags)).not.toBeNull();
    expect(base.tags).toHaveLength(2);
  });
  it('renames without changing linked tasks', () => {
    const next = putTag(base, 'buy', 'Покупки', true);
    expect(next.tasks).toBe(base.tasks);
    expect(next.tags[0]).toEqual({ id: 'buy', name: 'Покупки' });
  });
  it('deletes only the tag, not tasks, including completed tasks', () => {
    const snapshot = { ...base, tasks: [...base.tasks, toggleTaskCompletion(make('4', 'Готово', 4, ['buy']), 5)] };
    const next = removeTag(snapshot, 'buy');
    expect(next.tasks).toHaveLength(4);
    expect(next.tasks[0].tagIds).toEqual(['work']);
    expect(next.tasks[3]).toMatchObject({ status: 'done', tagIds: [] });
  });
  it('combines tags, search, untagged and sort without mutating input', () => {
    expect(filterInbox(base.tasks, { ...DEFAULT_INBOX_FILTER, tagIds: ['buy', 'work'] }).map(t => t.id)).toEqual(['1']);
    expect(filterInbox(base.tasks, { ...DEFAULT_INBOX_FILTER, query: 'РИТМА' }).map(t => t.id)).toEqual(['3']);
    expect(filterInbox(base.tasks, { ...DEFAULT_INBOX_FILTER, untagged: true }).map(t => t.id)).toEqual(['3']);
    expect(filterInbox(base.tasks, { ...DEFAULT_INBOX_FILTER, order: 'newest' }).map(t => t.id)).toEqual(['3', '2', '1']);
    expect(base.tasks[0].id).toBe('1');
  });
  it('ignores deleted and duplicate selected tag ids', () => {
    expect(validTagIds(['buy', 'missing', 'buy'], base.tags)).toEqual(['buy']);
  });
  it('keeps tags through completion and restoration', () => {
    expect(toggleTaskCompletion(toggleTaskCompletion(base.tasks[0], 10), 11).tagIds).toEqual(['buy', 'work']);
  });
});
