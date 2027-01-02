import {isDeferred,moscowDay,occurrence} from '../../../shared/gtd/model';
import {TagMenu} from '../features/gtd/components/TagMenu';
import { useState } from 'react';
import { PageHeading } from '../shared/ui/PageHeading';
import { EmptyState } from '../shared/ui/EmptyState';
import { useTasks } from '../features/gtd/model/TaskProvider';
import type { TaskStatus } from '../features/gtd/model/task';
import { calendarGroups, filterNext, DEFAULT_NEXT_FILTER, ENERGY_OPTIONS, localDate, TIME_OPTIONS, STATUS_LABELS } from '../features/gtd/model/processing';
import { ContextManager } from '../features/gtd/components/ContextManager';
import { getContexts } from '../features/gtd/model/workspace';
import { TaskList } from '../features/gtd/components/TaskList';
import styles from '../features/gtd/components/ProcessWizard.module.css';

export type ListStatus = Extract<TaskStatus, 'next' | 'calendar' | 'waiting' | 'someday' | 'reference'>;
const descriptions: Record<ListStatus, string> = {
  next: 'Конкретные действия. Выбирай по контексту, времени и энергии.',
  calendar: 'Дела, жёстко привязанные к датам.',
  waiting: 'То, что поручено другим или ожидает ответа.',
  someday: 'Идеи, к которым можно вернуться позже.',
  reference: 'Полезная информация без обязательного действия.',
};
export function TaskStatusPage({ status, icon }: { status: ListStatus; icon: string }) {
  const state = useTasks();
  const { tasks } = state;
  const [filter, setFilter] = useState(DEFAULT_NEXT_FILTER);
  const all = tasks.filter(task => task.status === status);
  const contexts = [...new Set([...getContexts(state), ...all.flatMap(task => task.context ? [task.context] : [])])];
  const effectiveFilter = filter.context === 'all' || filter.context === 'none' || contexts.includes(filter.context) ? filter : { ...filter, context: 'all' };
  const visible = status === 'next' ? filterNext(all, effectiveFilter) : [...all].sort((a, b) => status === 'reference' ? b.createdAt - a.createdAt : a.createdAt - b.createdAt);
  return <section>
    <PageHeading title={STATUS_LABELS[status]} icon={icon} description={descriptions[status]} />
    {status === 'next' && <div className={styles.wizard}>
      <div className={styles.body}>
        <label className={styles.field}>Где я сейчас<select value={effectiveFilter.context} onChange={e => setFilter({ ...filter, context: e.target.value })}><option value="all">Везде</option><option value="none">Без контекста</option>{contexts.map(c => <option key={c}>{c}</option>)}</select></label>
        <label className={styles.field}>Есть времени<select value={filter.time} onChange={e => setFilter({ ...filter, time: e.target.value })}><option value="any">Сколько угодно</option>{TIME_OPTIONS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
        <label className={styles.field}>Сил<select value={filter.energy} onChange={e => setFilter({ ...filter, energy: e.target.value })}><option value="any">Любые</option>{ENERGY_OPTIONS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
        <details><summary>Поиск и дополнительные фильтры</summary>
          <label className={styles.field}>Поиск<input type="search" value={filter.query??''} onChange={e=>setFilter({...filter,query:e.target.value})}/></label>
          <label className={styles.field}>Важность<select value={filter.importance??'all'} onChange={e=>setFilter({...filter,importance:e.target.value})}><option value="all">Любая</option><option value="high">Высокая</option><option value="normal">Обычная</option><option value="low">Низкая</option></select></label>
          <label className={styles.field}>Срочность<select value={filter.urgent??'all'} onChange={e=>setFilter({...filter,urgent:e.target.value})}><option value="all">Любая</option><option value="yes">Срочно</option><option value="no">Не срочно</option></select></label>
          <label className={styles.field}>Показать<select value={filter.deferred??'active'} onChange={e=>setFilter({...filter,deferred:e.target.value})}><option value="active">Доступные сейчас</option><option value="only">Отложенные</option><option value="all">Все, включая будущие повторы</option></select></label>
          <label className={styles.field}>Сортировка<select value={filter.order??'due'} onChange={e=>setFilter({...filter,order:e.target.value})}><option value="due">По сроку</option><option value="focus">По фокусу</option><option value="importance">По важности</option></select></label>
          <TagMenu label="Теги" selected={filter.tagIds??[]} onChange={tagIds=>setFilter({...filter,tagIds})} selectOnCreate={false}/>
          <button type="button" onClick={()=>setFilter(DEFAULT_NEXT_FILTER)}>Сбросить фильтры</button>
        </details><ContextManager />
      </div>
    </div>}
    {status==='next'&&(!filter.deferred||filter.deferred==='active')&&all.some(t=>isDeferred(t.gtd)||t.gtd?.repeat&&occurrence(t.gtd.repeat,t.gtd.repeat.index)>moscowDay())&&<p><button type="button" onClick={()=>setFilter({...filter,deferred:'all'})}>Показать отложенные и будущие повторы</button></p>}
    {status === 'calendar' ? (all.length ? calendarGroups(all, localDate()).map(group => <section key={group.label}><h2>{group.label}</h2><TaskList tasks={group.tasks} emptyText="" /></section>) : <EmptyState icon="📅">Нет дел, привязанных к датам.</EmptyState>) : <TaskList tasks={visible} emptyText={all.length ? 'Под эти условия ничего не подходит.' : 'Пока нет записей в этом разделе.'} />}
  </section>;
}
