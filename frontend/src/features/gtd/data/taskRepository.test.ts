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
    expect(repo.read()).toEqual([]);
    const task = createInboxTask('Тест', { id: '1', now: 1 });
    repo.write([task]);
    expect(repo.read()).toEqual([task]);
    expect(storage.getItem('hub.ui.v1')).toBe('legacy');
  });
  it('rejects malformed or unknown-version data without overwriting it', () => {
    const storage = memoryStorage();
    for (const raw of ['{', '{"version":2,"tasks":[]}', '{"version":1,"tasks":[{"id":"x"}]}']) {
      storage.setItem(PREVIEW_TASKS_KEY, raw);
      expect(() => createPreviewTaskRepository(storage).read()).toThrow();
      expect(storage.getItem(PREVIEW_TASKS_KEY)).toBe(raw);
    }
  });
  it('propagates storage write failures', () => {
    const repo = createPreviewTaskRepository({ getItem: () => null, setItem: () => { throw new Error('quota'); } });
    expect(() => repo.write([])).toThrow('quota');
  });
});
