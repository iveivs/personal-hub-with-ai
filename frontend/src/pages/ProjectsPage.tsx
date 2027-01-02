import { useState } from 'react';
import { PageHeading } from '../shared/ui/PageHeading';
import { EmptyState } from '../shared/ui/EmptyState';
import { Button } from '../shared/ui/Button';
import { useTasks } from '../features/gtd/model/TaskProvider';
import { getProjects, projectMoving, type Project } from '../features/gtd/model/workspace';
import { TaskList } from '../features/gtd/components/TaskList';
import styles from '../features/gtd/components/ProcessWizard.module.css';

function ProjectCard({ project }: { project: Project }) {
  const state = useTasks();
  const [editing, setEditing] = useState(false);
  const [expectedVersion, setExpectedVersion] = useState<number>();
  const [title, setTitle] = useState(project.title);
  const [outcome, setOutcome] = useState(project.outcome);
  const [step, setStep] = useState('');
  const linked = state.tasks.filter(task => task.projectId === project.id);
  const open = linked.filter(task => task.status !== 'done' && task.status !== 'reference');
  return <section className={styles.wizard}>
    <h2>{project.title}</h2>
    {project.outcome && <p>🎯 {project.outcome}</p>}
    <p>Шагов выполнено: {linked.filter(t=>t.status==='done').length} из {linked.filter(t=>t.status!=='reference').length} · Осталось: {open.length}</p>
    {open.find(t=>t.status==='next')&&<p>Следующее действие: {open.find(t=>t.status==='next')!.title}</p>}
    {project.status === 'active' && !projectMoving(state, project.id) && <p role="status">⚠️ Нет следующего действия. Определи ближайший шаг.</p>}
    {editing ? <form className={styles.body} onSubmit={async e => { e.preventDefault(); if (await state.editProject(project.id, title, outcome, expectedVersion)) setEditing(false); }}>
      <label className={styles.field}>Название проекта<input value={title} onChange={e => setTitle(e.target.value)} /></label>
      <label className={styles.field}>Результат<input value={outcome} onChange={e => setOutcome(e.target.value)} /></label>
      <div className={styles.actions}><Button type="submit" disabled={!title.trim()}>Сохранить проект</Button><Button onClick={() => setEditing(false)}>Отмена</Button></div>
    </form> : <div className={styles.actions}><Button onClick={() => { setTitle(project.title); setOutcome(project.outcome); setExpectedVersion(state.getVersion('project', project.id)); setEditing(true); }}>Изменить проект</Button>
      {project.status === 'active' ? <Button disabled={open.length > 0} onClick={() => state.setProjectStatus(project.id, 'done')}>Завершить проект</Button> : <Button onClick={() => state.setProjectStatus(project.id, 'active')}>Возобновить</Button>}
    </div>}
    {project.status === 'active' && open.length > 0 && <p className={styles.hint}>Перед завершением проекта закончи или перенеси открытые задачи.</p>}
    <TaskList tasks={linked} emptyText="У проекта пока нет действий." />
    {project.status === 'active' && <form className={styles.body} onSubmit={async e => { e.preventDefault(); if (step.trim() && await state.addProjectStep(project.id, step)) setStep(''); }}>
      <label className={styles.field}>Новое действие<input value={step} onChange={e => setStep(e.target.value)} /></label><Button type="submit" disabled={!step.trim()} variant="primary">Добавить действие</Button>
    </form>}
  </section>;
}
export function ProjectsPage() {
  const state = useTasks();
  const [title, setTitle] = useState('');
  const [outcome, setOutcome] = useState('');
  const projects = getProjects(state);
  return <section>
    <PageHeading title="Проекты" icon="📁" description="Результаты, для которых нужно несколько действий." />
    <form className={styles.wizard} onSubmit={async e => { e.preventDefault(); if (title.trim() && await state.createProject(title, outcome)) { setTitle(''); setOutcome(''); } }}>
      <div className={styles.body}><label className={styles.field}>Название нового проекта<input value={title} onChange={e => setTitle(e.target.value)} /></label>
      <label className={styles.field}>Желаемый результат<input value={outcome} onChange={e => setOutcome(e.target.value)} /></label>
      <Button type="submit" variant="primary" disabled={!title.trim()}>Создать проект</Button></div>
    </form>
    {!projects.length && <EmptyState icon="📁">Активных проектов пока нет.</EmptyState>}
    {projects.filter(p => p.status === 'active').map(project => <ProjectCard key={project.id} project={project} />)}
    {projects.some(p => p.status === 'done') && <details><summary>Завершённые проекты</summary>{projects.filter(p => p.status === 'done').map(project => <ProjectCard key={project.id} project={project} />)}</details>}
  </section>;
}
