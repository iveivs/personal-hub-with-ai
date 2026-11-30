import { Button } from '../../../shared/ui/Button';
import { DEFAULT_INBOX_FILTER, type InboxFilter } from '../model/tags';
import { TagMenu } from './TagMenu';
import styles from './Tags.module.css';

export function InboxFilters({ value, onChange }: { value: InboxFilter; onChange: (filter: InboxFilter) => void }) {
  return <div className={styles.filters}>
    <div className={styles.row}>
      <input className={styles.input} type="search" aria-label="Поиск во Входящих" placeholder="Поиск по задачам и заметкам" value={value.query} onChange={e => onChange({ ...value, query: e.target.value })} />
      <select aria-label="Сортировка входящих" value={value.order} onChange={e => onChange({ ...value, order: e.target.value === 'newest' ? 'newest' : 'oldest' })}>
        <option value="oldest">Сначала старые</option><option value="newest">Сначала новые</option>
      </select>
    </div>
    <TagMenu label="Фильтр и управление тегами" selected={value.tagIds} onChange={tagIds => onChange({ ...value, tagIds, untagged: false })} selectOnCreate={false} />
    <div className={styles.row}>
      <label><input type="checkbox" checked={value.untagged} onChange={e => onChange({ ...value, untagged: e.target.checked, tagIds: [] })} /> Без тегов</label>
      {(value.query || value.tagIds.length || value.untagged || value.order !== 'oldest') ? <Button size="sm" onClick={() => onChange(DEFAULT_INBOX_FILTER)}>Сбросить фильтры</Button> : null}
    </div>
    {value.tagIds.length > 1 && <p className={styles.muted}>Показаны задачи со всеми выбранными тегами.</p>}
  </div>;
}
