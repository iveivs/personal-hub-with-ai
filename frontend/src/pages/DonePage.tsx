import { PageHeading } from '../shared/ui/PageHeading';
import { useTasks } from '../features/gtd/model/TaskProvider';
import { TaskList } from '../features/gtd/components/TaskList';

export function DonePage() {
  const { tasks } = useTasks();
  const done = tasks.filter(task => task.status === 'done').sort((a, b) => (b.doneAt ?? 0) - (a.doneAt ?? 0));
  return <section>
    <PageHeading title="Сделано" icon="✅" description="Завершённые задачи. Нажми на отметку, чтобы восстановить задачу." />
    <TaskList tasks={done} emptyText="Пока нет завершённых задач." />
  </section>;
}
