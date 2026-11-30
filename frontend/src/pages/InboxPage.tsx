import { useState } from 'react';
import { PageHeading } from '../shared/ui/PageHeading';
import { useTasks } from '../features/gtd/model/TaskProvider';
import { selectInboxTasks } from '../features/gtd/model/taskOperations';
import { filterInbox, validTagIds, DEFAULT_INBOX_FILTER, type InboxFilter } from '../features/gtd/model/tags';
import { TaskList } from '../features/gtd/components/TaskList';
import { Button } from '../shared/ui/Button';
import { ProcessWizard } from '../features/gtd/components/ProcessWizard';
import { InboxFilters } from '../features/gtd/components/InboxFilters';

export function InboxPage() {
  const { tasks, tags } = useTasks();
  const [processingIds, setProcessingIds] = useState<string[] | null>(null);
  const [filter, setFilter] = useState<InboxFilter>(DEFAULT_INBOX_FILTER);
  const inbox = selectInboxTasks(tasks);
  const currentFilter = { ...filter, tagIds: validTagIds(filter.tagIds, tags) };
  const visible = filterInbox(inbox, currentFilter);
  const filtered = !!currentFilter.query.trim() || currentFilter.untagged || currentFilter.tagIds.length > 0;
  return <section>
    <PageHeading title="Входящие" icon="📥" description="Сюда падает всё подряд: задачи, идеи, просьбы. Цель — пустые Входящие." />
    <InboxFilters value={currentFilter} onChange={setFilter} />
    <p role="status">Показано: {visible.length} из {inbox.length}. Без тегов: {inbox.filter(task => !task.tagIds?.length).length}.</p>
    {visible.length > 0 && !processingIds && <Button variant="primary" onClick={() => setProcessingIds(visible.map(task => task.id))}>Разобрать {filtered ? 'выбранное' : 'входящие'}</Button>}
    {processingIds && <ProcessWizard ids={processingIds} onClose={() => setProcessingIds(null)} />}
    <TaskList tasks={visible} onProcess={id => setProcessingIds([id])} emptyText={filtered ? 'По выбранным фильтрам ничего не найдено.' : 'Входящие пусты. Как только что-то придёт в голову, запиши в поле сверху.'} />
  </section>;
}
