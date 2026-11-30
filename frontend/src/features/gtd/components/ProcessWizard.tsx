import { useState } from 'react';
import { Button } from '../../../shared/ui/Button';
import { useTasks } from '../model/TaskProvider';
import type { Task, TaskEnergy, TaskTime } from '../model/task';
import { DEFAULT_CONTEXTS, ENERGY_OPTIONS, TIME_OPTIONS, localDate, shiftDate, isDate, type ProcessDecision } from '../model/processing';
import styles from './ProcessWizard.module.css';

type Step = 'project' | 'action' | 'idea' | 'multi' | 'two' | 'now' | 'who' | 'when' | 'date' | 'delegate' | 'context';
function ProcessItem({ task, onNext, onSkip }: { task: Task; onNext: () => void; onSkip: () => void }) {
  const { process, convertToProject, contexts, trashItems, getVersion } = useTasks();
  const [expectedVersion] = useState(() => getVersion('task', task.id));
  const [outcome, setOutcome] = useState('');
  const [first, setFirst] = useState('');
  const [history, setHistory] = useState<Step[]>(['action']);
  const step = history[history.length - 1];
  const [title, setTitle] = useState(task.title);
  const [due, setDue] = useState(localDate);
  const [person, setPerson] = useState('');
  const [context, setContext] = useState('');
  const [time, setTime] = useState<TaskTime | ''>('');
  const [energy, setEnergy] = useState<TaskEnergy | ''>('');
  const go = (next: Step) => setHistory(previous => [...previous, next]);
  async function commit(decision: ProcessDecision) { if (title.trim() && await process(task.id, title, decision, expectedVersion)) onNext(); }
  const choice = (label: string, action: () => void, description?: string) => <button type="button" className={styles.choice} onClick={action} disabled={!title.trim()}><strong>{label}</strong>{description && <span>{description}</span>}</button>;
  return <div className={styles.body}>
    <label className={styles.field}>Формулировка<input value={title} onChange={e => setTitle(e.target.value)} aria-label="Формулировка при разборе" /></label>
    {step === 'action' && <><h3>Нужно ли с этим что-то делать?</h3>{choice('Да, нужно действовать', () => go('multi'))}{choice('Нет', () => go('idea'), 'Идея или информация')}</>}
    {step === 'idea' && <><h3>Что это?</h3>{choice('Когда-нибудь', () => commit({ status: 'someday' }))}{choice('Справка', () => commit({ status: 'reference' }))}{choice('Неактуально — в корзину', async () => { if (window.confirm('Переместить запись в корзину?')) { if (await trashItems([task.id])) onNext(); } })}</>}
    {step === 'multi' && <><h3>Сколько шагов потребуется?</h3>{choice('Один шаг', () => go('two'))}{choice('Несколько шагов: это проект', () => go('project'))}</>}
    {step === 'project' && <><h3>Создаём проект</h3><label className={styles.field}>Как выглядит «готово»?<input value={outcome} onChange={e => setOutcome(e.target.value)} /></label><label className={styles.field}>Первое действие<input value={first} onChange={e => setFirst(e.target.value)} /></label><Button variant="primary" disabled={!title.trim() || !first.trim()} onClick={async () => { if (await convertToProject(task.id, title, outcome, first, expectedVersion)) onNext(); }}>Создать проект и действие</Button></>}
    {step === 'two' && <><h3>Это займёт меньше двух минут?</h3>{choice('Да, сделаю сейчас', () => go('now'))}{choice('Нет, дольше', () => go('who'))}</>}
    {step === 'now' && <><h3>Сделай прямо сейчас</h3>{choice('Сделал!', () => commit({ status: 'done' }))}{choice('Не получилось сейчас', () => go('who'))}</>}
    {step === 'who' && <><h3>Кто должен это сделать?</h3>{choice('Я сам', () => go('when'))}{choice('Кто-то другой', () => go('delegate'))}</>}
    {step === 'delegate' && <><h3>От кого ждёшь?</h3><label className={styles.field}>Кто<input value={person} onChange={e => setPerson(e.target.value)} /></label><Button variant="primary" disabled={!title.trim() || !person.trim()} onClick={() => commit({ status: 'waiting', waitingFor: person })}>В Ожидание</Button></>}
    {step === 'when' && <><h3>Это жёстко привязано к дате?</h3>{choice('Да, к конкретному дню', () => go('date'))}{choice('Нет, как можно скорее', () => go('context'))}</>}
    {step === 'date' && <><h3>Какого числа?</h3><div className={styles.actions}>{[0, 1, 7].map((days, i) => <Button key={days} size="sm" onClick={() => setDue(shiftDate(localDate(), days))}>{['Сегодня', 'Завтра', 'Через неделю'][i]}</Button>)}</div><label className={styles.field}>Дата<input type="date" value={due} onChange={e => setDue(e.target.value)} /></label><Button variant="primary" disabled={!title.trim() || !isDate(due)} onClick={() => commit({ status: 'calendar', due })}>В Календарь</Button></>}
    {step === 'context' && <><h3>Где и в каком состоянии это можно сделать?</h3>
      <label className={styles.field}>Контекст<select value={context} onChange={e => setContext(e.target.value)}><option value="">Не указан</option>{(contexts ?? DEFAULT_CONTEXTS).map(value => <option key={value}>{value}</option>)}</select></label>
      <label className={styles.field}>Время<select value={time} onChange={e => setTime(e.target.value as TaskTime | '')}><option value="">Не указано</option>{TIME_OPTIONS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
      <label className={styles.field}>Энергия<select value={energy} onChange={e => setEnergy(e.target.value as TaskEnergy | '')}><option value="">Не указана</option>{ENERGY_OPTIONS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
      <Button variant="primary" disabled={!title.trim()} onClick={() => commit({ status: 'next', context: context || null, time: time || null, energy: energy || null })}>В Следующие действия</Button></>}
    <div className={styles.actions}>
      {history.length > 1 && <Button variant="ghost" onClick={() => setHistory(previous => previous.slice(0, -1))}>← Назад</Button>}
      <Button variant="ghost" onClick={onSkip}>Пропустить</Button>
    </div>
  </div>;
}

export function ProcessWizard({ ids, onClose }: { ids: readonly string[]; onClose: () => void }) {
  const { tasks } = useTasks();
  const [position, setPosition] = useState(0);
  const [processed, setProcessed] = useState(0);
  const remaining = ids.slice(position).map(id => tasks.find(task => task.id === id && task.status === 'inbox')).find(Boolean);
  const index = remaining ? ids.indexOf(remaining.id) : ids.length;
  return <section className={styles.wizard} aria-label="Разбор Входящих">
    <div className={styles.actions}><strong>Разбор Входящих · {remaining ? index + 1 + ' из ' + ids.length : 'завершён'}</strong><Button size="sm" onClick={onClose}>Закрыть разбор</Button></div>
    <progress max={Math.max(ids.length, 1)} value={index} aria-label="Прогресс разбора" />
    {remaining ? <ProcessItem key={remaining.id} task={remaining} onNext={() => { setProcessed(count => count + 1); setPosition(index + 1); }} onSkip={() => setPosition(index + 1)} /> : <p>Разобрано: {processed}. Пропущенные записи остаются во Входящих.</p>}
  </section>;
}
