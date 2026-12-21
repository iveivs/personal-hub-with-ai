import type {ReactNode} from 'react';
import { Link } from 'react-router-dom';
import { getReview, reviewOverdue } from '../features/gtd/model/review';
import { PageHeading } from '../shared/ui/PageHeading';
import { TaskList } from '../features/gtd/components/TaskList';
import { useTasks } from '../features/gtd/model/TaskProvider';
import { localDate } from '../shared/lib/dates';
import { NutritionSummary } from '../features/nutrition/components/NutritionSummary';
import { SportSummary } from '../features/sport/components/SportSummary';
import { SleepSummary } from '../features/sleep/components/SleepSummary';
import {FinanceTodaySummary} from '../features/finance/components/FinanceSummary';
import { DailyCheckIn } from '../features/metrics/components/DailyCheckIn';
import {TodayEvents} from '../features/calendar/TodayEvents';
import styles from '../shared/ui/Diary.module.css';

export function TodayPage({diaries}:{diaries?:ReactNode}={}) {
  const state = useTasks();
  const { tasks } = state;
  const today = localDate();
  const focus = tasks.filter(task => task.status !== 'done' && task.focus === today);
  const due = tasks.filter(task => task.status !== 'done' && task.due && task.due <= today && !focus.some(item => item.id === task.id));
  return <section>
    <PageHeading title="Сегодня" icon="☀️" description="Задачи в фокусе и дела на сегодня." />
    {reviewOverdue(getReview(state), Date.now()) && <p><Link to="/review">Пора провести еженедельный обзор →</Link></p>}
    {diaries??<><div className={styles.tiles}><SleepSummary day={today}/><NutritionSummary day={today}/><SportSummary day={today}/><FinanceTodaySummary day={today}/></div>
    <DailyCheckIn key={today} day={today}/></>}
    <TodayEvents day={today}/>
    <h2>Фокус дня</h2><TaskList tasks={focus} emptyText="Выбери задачу в Следующих действиях или Календаре и нажми ☆." />
    <h2>Сегодня и просрочено</h2><TaskList tasks={due} emptyText="Нет дел с наступившим сроком." />
  </section>;
}
