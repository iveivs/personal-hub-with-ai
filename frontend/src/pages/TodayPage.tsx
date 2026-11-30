import { Link } from 'react-router-dom';
import { getReview, reviewOverdue } from '../features/gtd/model/review';
import { PageHeading } from '../shared/ui/PageHeading';
import { TaskList } from '../features/gtd/components/TaskList';
import { useTasks } from '../features/gtd/model/TaskProvider';
import { localDate } from '../features/gtd/model/processing';

export function TodayPage() {
  const state = useTasks();
  const { tasks } = state;
  const today = localDate();
  const focus = tasks.filter(task => task.status !== 'done' && task.focus === today);
  const due = tasks.filter(task => task.status === 'calendar' && task.due && task.due <= today && !focus.some(item => item.id === task.id));
  return <section>
    <PageHeading title="Сегодня" icon="☀️" description="Задачи в фокусе и дела на сегодня." />
    {reviewOverdue(getReview(state), Date.now()) && <p><Link to="/review">Пора провести еженедельный обзор →</Link></p>}
    <h2>Фокус дня</h2><TaskList tasks={focus} emptyText="Выбери задачу в Следующих действиях или Календаре и нажми ☆." />
    <h2>Сегодня и просрочено</h2><TaskList tasks={due} emptyText="Нет дел с наступившим сроком." />
    <p>Сон, питание и самочувствие будут добавлены после переноса этих модулей.</p>
  </section>;
}
