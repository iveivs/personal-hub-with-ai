import { Link } from 'react-router-dom';
import { Button } from '../shared/ui/Button';
import { PageHeading } from '../shared/ui/PageHeading';
import { useTasks } from '../features/gtd/model/TaskProvider';
import { getReview, reviewCount, reviewCounts, REVIEW_STEPS } from '../features/gtd/model/review';
import styles from './ReviewPage.module.css';
export function ReviewPage() {
  const state = useTasks();
  const review = getReview(state);
  const count = reviewCount(review);
  const counts = reviewCounts(state);
  return <section>
    <PageHeading title="Еженедельный обзор" icon="🔁" description={review.lastDone === null ? 'Обзор ещё не проводился.' : 'Последний обзор: ' + new Date(review.lastDone).toLocaleDateString('ru-RU')} />
    <progress className={styles.progress} value={count} max={REVIEW_STEPS.length} aria-label="Прогресс обзора" />
    {['Очистить', 'Актуализировать', 'Подумать'].map(phase => <section key={phase}>
      <h2>{phase}</h2>
      {REVIEW_STEPS.filter(step => step.phase === phase).map(step => <div className={styles.step} key={step.id}>
        <label className={styles.check}><input type="checkbox" checked={!!review.checks[step.id]} onChange={() => state.reviewCheck(step.id)} /><strong>{step.title}{counts[step.id] !== undefined ? ' (' + counts[step.id] + (step.id === 'projects' ? ' без шага' : '') + ')' : ''}</strong></label>
        <p>{step.text}</p>{'route' in step && <Link to={step.route}>Открыть раздел</Link>}
      </div>)}
    </section>)}
    <div className={styles.actions}><Button variant="primary" disabled={count !== REVIEW_STEPS.length} onClick={state.reviewFinish}>Завершить обзор ({count}/{REVIEW_STEPS.length})</Button><Button variant="ghost" onClick={() => { if (window.confirm('Сбросить отметки текущего обзора?')) state.reviewReset(); }}>Сбросить галочки</Button></div>
  </section>;
}
