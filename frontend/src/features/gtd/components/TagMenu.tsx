import { useState } from 'react';
import { Button } from '../../../shared/ui/Button';
import { useTasks } from '../model/TaskProvider';
import { tagNameError, validTagIds, type Tag } from '../model/tags';
import styles from './Tags.module.css';

export function TagMenu({ selected, onChange, label = 'Теги', selectOnCreate = true }: {
  selected: readonly string[];
  onChange: (ids: string[]) => void;
  label?: string;
  selectOnCreate?: boolean;
}) {
  const { tags, tasks, createTag, renameTag, deleteTag, getVersion } = useTasks();
  const ids = validTagIds(selected, tags);
  const [name, setName] = useState('');
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [expectedVersion, setExpectedVersion] = useState<number>();
  const [deleting, setDeleting] = useState<string | null>(null);
  const [error, setError] = useState('');
  const visible = [...tags].sort((a, b) => a.name.localeCompare(b.name, 'ru')).filter(tag => tag.name.toLocaleLowerCase('ru-RU').includes(query.trim().toLocaleLowerCase('ru-RU')));
  function clearDraft() { setName(''); setEditing(null); setError(''); }
  async function save() {
    const validation = tagNameError(name, tags, editing ?? undefined);
    if (validation) { setError(validation); return; }
    if (editing) { if (await renameTag(editing, name, expectedVersion)) clearDraft(); }
    else {
      const id = await createTag(name);
      if (id) { if (selectOnCreate) onChange([...ids, id]); clearDraft(); setQuery(''); }
    }
  }
  return <details className={styles.menu}>
    <summary>{label}{ids.length ? ': ' + tags.filter(tag => ids.includes(tag.id)).map(tag => tag.name).join(', ') : ''}</summary>
    <div className={styles.panel}>
      {tags.length > 5 && <input className={styles.input} type="search" aria-label="Найти тег" placeholder="Найти тег" value={query} onChange={event => setQuery(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') event.preventDefault(); }} />}
      {!visible.length && <p className={styles.muted}>{tags.length ? 'Теги не найдены.' : 'Тегов пока нет. Создай свой.'}</p>}
      <div className={styles.options} role="group" aria-label={label + ' — список'}>
        {visible.map(tag => <div key={tag.id} className={styles.option}>
          <label className={styles.choice}><input type="checkbox" checked={ids.includes(tag.id)} onChange={e => onChange(e.target.checked ? [...ids, tag.id] : ids.filter(id => id !== tag.id))} /><span>{tag.name}</span></label>
          {deleting === tag.id ? <div className={styles.confirm}>
            <span>Убрать тег из {tasks.filter(task => task.tagIds?.includes(tag.id)).length} задач? Задачи останутся.</span>
            <Button size="sm" variant="danger" onClick={async () => { if (await deleteTag(tag.id)) { onChange(ids.filter(id => id !== tag.id)); setDeleting(null); if (editing === tag.id) clearDraft(); } }}>Удалить тег</Button>
            <Button size="sm" onClick={() => setDeleting(null)}>Отмена</Button>
          </div> : <div className={styles.actions}>
            <Button size="sm" aria-label={'Переименовать ' + tag.name} onClick={() => { setEditing(tag.id); setExpectedVersion(getVersion('tag', tag.id)); setName(tag.name); setError(''); }}>✎</Button>
            <Button size="sm" variant="danger" aria-label={'Удалить ' + tag.name} onClick={() => setDeleting(tag.id)}>×</Button>
          </div>}
        </div>)}
      </div>
      <div className={styles.row}>
        <input className={styles.input} aria-label="Название тега" placeholder="Например, Болгарский язык" value={name} onChange={event => { setName(event.target.value); setError(''); }} maxLength={40} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); save(); } }} />
        <Button onClick={save} disabled={!name.trim()}>{editing ? 'Сохранить тег' : 'Создать тег'}</Button>
        {editing && <Button onClick={clearDraft}>Отмена</Button>}
      </div>
      {error && <p className={styles.error} role="alert">{error}</p>}
    </div>
  </details>;
}
export function TaskTags({ tags }: { tags: readonly Tag[] }) {
  return tags.length ? <div className={styles.chips} aria-label="Теги">{tags.map(tag => <span className={styles.badge} key={tag.id}>{tag.name}</span>)}</div> : null;
}
