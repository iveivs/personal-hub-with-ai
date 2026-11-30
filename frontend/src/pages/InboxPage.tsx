import { PageHeading } from '../shared/ui/PageHeading';
import { useTasks } from '../features/gtd/model/TaskProvider';
import { selectInboxTasks } from '../features/gtd/model/taskOperations';
import { TaskList } from '../features/gtd/components/TaskList';

export function InboxPage() {
  const { tasks } = useTasks();
  const inbox = selectInboxTasks(tasks).sort((a, b) => a.createdAt - b.createdAt);
  return <section>
    <PageHeading title="Входящие" icon="📥" description="Сюда падает всё подряд: задачи, идеи, просьбы. Цель — пустые Входящие." />
    {inbox.length > 0 && <p>Пунктов во Входящих: {inbox.length}. Мастер разбора будет перенесён отдельно.</p>}
    <TaskList tasks={inbox} emptyText="Входящие пусты. Как только что-то придёт в голову, запиши в поле сверху." />
  </section>;
}
