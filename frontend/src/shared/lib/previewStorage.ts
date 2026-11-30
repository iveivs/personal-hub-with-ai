import { useEffect, useState } from 'react';
export type StoragePort = Pick<Storage, 'getItem' | 'setItem'>;
export function createPreviewRepository<T>(storage: StoragePort, key: string, empty: () => T, validate: (value: unknown) => value is T) {
  return {
    read(): T {
      const raw = storage.getItem(key);
      if (raw === null) return empty();
      const value: unknown = JSON.parse(raw);
      if (!value || typeof value !== 'object' || !('version' in value) || value.version !== 1 || !('data' in value) || !validate(value.data)) throw new Error('Invalid preview data');
      return value.data;
    },
    write(data: T) { if (!validate(data)) throw new Error('Invalid preview data'); storage.setItem(key, JSON.stringify({ version: 1, data })); },
  };
}
export function usePreviewStorage<T>(key: string, empty: () => T, validate: (value: unknown) => value is T) {
  const repository = () => createPreviewRepository(window.localStorage, key, empty, validate);
  function read() {
    try { return { data: typeof window === 'undefined' ? empty() : repository().read(), error: '' }; }
    catch { return { data: empty(), error: 'Не удалось прочитать данные. Хранилище не перезаписано.' }; }
  }
  const [state, setState] = useState(read);
  useEffect(() => {
    const refresh = (event: StorageEvent) => { if (event.key === key || event.key === null) setState(read()); };
    window.addEventListener('storage', refresh);
    return () => window.removeEventListener('storage', refresh);
  }, [key]);
  function update(transform: (data: T) => T): boolean {
    try {
      const repo = repository();
      const data = transform(repo.read());
      repo.write(data);
      setState({ data, error: '' });
      return true;
    } catch { setState(previous => ({ ...previous, error: 'Не удалось сохранить данные. Изменения не записаны.' })); return false; }
  }
  return { ...state, update };
}
