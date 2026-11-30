import { describe, expect, it } from 'vitest';
import { createInboxTask } from '../model/taskOperations';
import { createPreviewTaskRepository, PREVIEW_TASKS_KEY } from './taskRepository';

function memoryStorage() {
  const values = new Map<string, string>();
  return { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value); } };
}

describe('isolated preview storage', () => {
  it('round-trips tasks without reading or changing the old application key', () => {
    const storage = memoryStorage();
    storage.setItem('hub.ui.v1', 'legacy');
    const repo = createPreviewTaskRepository(storage);
    expect(repo.read()).toEqual({ tasks: [], tags: [] });
    const task = createInboxTask('Тест', { id: '1', now: 1 });
    repo.write({ tasks: [task], tags: [] });
    expect(repo.read()).toEqual({ tasks: [task], tags: [] });
    expect(storage.getItem('hub.ui.v1')).toBe('legacy');
  });
  it('rejects malformed or unknown-version data without overwriting it', () => {
    const storage = memoryStorage();
    for (const raw of ['{', '{"version":5,"tasks":[]}', '{"version":1,"tasks":[{"id":"x"}]}']) {
      storage.setItem(PREVIEW_TASKS_KEY, raw);
      expect(() => createPreviewTaskRepository(storage).read()).toThrow();
      expect(storage.getItem(PREVIEW_TASKS_KEY)).toBe(raw);
    }
  });
  it('propagates storage write failures', () => {
    const repo = createPreviewTaskRepository({ getItem: () => null, setItem: () => { throw new Error('quota'); } });
    expect(() => repo.write({ tasks: [], tags: [] })).toThrow('quota');
  });
});

it('reads v1 preview records without changing the existing payload', () => {
  const storage = memoryStorage();
  const task = createInboxTask('Тест', { id: '1', now: 1 });
  const raw = JSON.stringify({ version: 1, tasks: [task] });
  storage.setItem(PREVIEW_TASKS_KEY, raw);
  expect(createPreviewTaskRepository(storage).read()).toEqual({ tasks: [task], tags: [] });
  expect(storage.getItem(PREVIEW_TASKS_KEY)).toBe(raw);
});
it('round trips linked tags and rejects dangling references', () => {
  const storage = memoryStorage();
  const repo = createPreviewTaskRepository(storage);
  const task = { ...createInboxTask('Тест', { id: '1', now: 1 }), tagIds: ['a'] };
  const snapshot = { tasks: [task], tags: [{ id: 'a', name: 'Купить' }] };
  repo.write(snapshot);
  expect(repo.read()).toEqual(snapshot);
  repo.write({ ...snapshot, tags: [] });
  expect(() => repo.read()).toThrow('Unknown tag reference');
});
