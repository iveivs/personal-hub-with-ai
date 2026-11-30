import { PageHeading } from '../shared/ui/PageHeading';
import { Button } from '../shared/ui/Button';
import { useTasks } from '../features/gtd/model/TaskProvider';
import { TaskList } from '../features/gtd/components/TaskList';
import { oldDoneIds } from '../features/gtd/model/taskLifecycle';
export function DonePage() {
  const { tasks, trash, trashItems, restore } = useTasks();
  const done = tasks.filter(task => task.status === 'done').sort((a, b) => (b.doneAt ?? 0) - (a.doneAt ?? 0));
  const old = oldDoneIds(done, Date.now());
  return <section>
    <PageHeading title="Сделано" icon="✅" description="Завершённые задачи. Нажми на отметку, чтобы восстановить задачу." />
    <TaskList tasks={done} emptyText="Пока нет завершённых задач." />
    {old.length > 0 && <Button onClick={() => { if (window.confirm('Переместить старые выполненные задачи в корзину?')) trashItems(old); }}>В корзину: сделанное старше 30 дней ({old.length})</Button>}
    <details><summary>Корзина ({trash?.length ?? 0})</summary>
      {!trash?.length && <p>Корзина пуста.</p>}
      {trash?.map(({ task }) => <div key={task.id}><p style={{ overflowWrap: 'anywhere' }}>{task.title}</p><Button size="sm" onClick={() => restore(task.id)}>Восстановить из корзины</Button></div>)}
      <p>Записи можно восстановить. Безвозвратное удаление пока недоступно.</p>
    </details>
  </section>;
}
