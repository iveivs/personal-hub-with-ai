import { useState } from 'react';
import { Button } from '../../../shared/ui/Button';
import { useTasks } from '../model/TaskProvider';
import { getContexts, contextName } from '../model/workspace';
import styles from './ProcessWizard.module.css';

export function ContextManager() {
  const state = useTasks();
  const contexts = getContexts(state);
  const [draft, setDraft] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [expectedVersion, setExpectedVersion] = useState<number>();
  const [error, setError] = useState('');
  async function save() {
    try {
      const name = contextName(draft);
      if (contexts.some(c => c !== editing && c.toLocaleLowerCase('ru-RU') === name.toLocaleLowerCase('ru-RU'))) throw new Error();
      if (await state.changeContext(editing, name, expectedVersion)) { setDraft(''); setEditing(null); setError(''); }
    } catch { setError('Укажи уникальное название контекста (до 39 символов).'); }
  }
  return <details><summary>Управление контекстами</summary><div className={styles.body}>
    {contexts.map(c => <div className={styles.actions} key={c}><strong>{c}</strong>{c !== '@везде' && <>
      <Button size="sm" onClick={() => { setEditing(c); setExpectedVersion(state.getVersion('context', c)); setDraft(c); }}>Изменить</Button>
      <Button size="sm" variant="danger" onClick={async () => { if (window.confirm('Удалить контекст? Задачи останутся без этого контекста.')) { if (await state.changeContext(c, null) && editing === c) { setEditing(null); setDraft(''); } } }}>Удалить</Button>
    </>}</div>)}
    <label className={styles.field}>Название контекста<input value={draft} onChange={e => { setDraft(e.target.value); setError(''); }} /></label>
    <div className={styles.actions}><Button onClick={save} disabled={!draft.trim()}>{editing ? 'Сохранить контекст' : 'Создать контекст'}</Button>{editing && <Button onClick={() => { setEditing(null); setDraft(''); }}>Отмена</Button>}</div>
    {error && <p role="alert">{error}</p>}
  </div></details>;
}
