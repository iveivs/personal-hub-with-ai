import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Button } from '../../../shared/ui/Button';
import { useTasks } from '../model/TaskProvider';
import styles from './QuickCapture.module.css';
import type {TaskStatus} from '../model/task';
import {STATUS_LABELS} from '../model/processing';
import { TagMenu } from './TagMenu';

export function QuickCapture({ onDone, keyboardShortcut = true }: { onDone?: () => void; keyboardShortcut?: boolean } = {}) {
  const { add, error, mode, busy } = useTasks();
  const [tagIds, setTagIds] = useState<string[]>([]);
  const [title, setTitle] = useState('');
  const [status,setStatus]=useState<TaskStatus>('inbox');
  const operation=useRef<string|null>(null);
  const [notice, setNotice] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!keyboardShortcut) return;
    function focusCapture(event: KeyboardEvent) {
      if (event.key.toLowerCase() !== 'n' || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
      const target = event.target;
      if (target instanceof HTMLElement && (target.isContentEditable || target.closest('input, textarea, select, button, [role="dialog"]'))) return;
      if (!inputRef.current?.getClientRects().length || document.querySelector('dialog[open]')) return;
      event.preventDefault();
      inputRef.current.focus();
    }
    window.addEventListener('keydown', focusCapture);
    return () => window.removeEventListener('keydown', focusCapture);
  }, [keyboardShortcut]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!title.trim() || busy) return;
    operation.current??=crypto.randomUUID();
    if (await add(title, tagIds,status,operation.current)) {
      setTagIds([]);
      setTitle('');
      operation.current=null;setNotice('Задача добавлена: '+STATUS_LABELS[status]);
      onDone?.();
    } else setNotice('');
  }

  return <div className={styles.captureArea}>
    <form className={styles.capture} onSubmit={submit} autoComplete="off">
      <input autoFocus={!keyboardShortcut} ref={inputRef} value={title} onChange={event => { setTitle(event.target.value); operation.current=null;setNotice(''); }} placeholder="Что у тебя в голове? Запиши и нажми Enter…" aria-label="Быстрый ввод во Входящие" />
      <Button type="submit" disabled={!title.trim() || busy} variant="primary">{status==='inbox'?'Во Входящие':'Добавить'}</Button>
    </form>
    <label>Список <select aria-label="Список быстрого ввода" value={status} onChange={e=>{setStatus(e.target.value as TaskStatus);operation.current=null;}}>{(['inbox','next','someday','reference'] as const).map(s=><option key={s} value={s}>{STATUS_LABELS[s]}</option>)}</select></label>
    <TagMenu label="Теги быстрого ввода (необязательно)" selected={tagIds} onChange={ids=>{setTagIds(ids);operation.current=null;}} />
    <p className={styles.hint}>Не думай, куда положить, просто запиши. Разберёшь потом.<span className={styles.desktop}> Клавиша N ставит курсор сюда.</span></p>
    <div className={styles.preview}>{mode === 'server' ? 'Серверный режим GTD. Данные синхронизируются после подтверждения записи.' : 'Тестовая версия: данные только в этом браузере, отдельно от рабочего приложения. Не вводи личные записи.'}</div>
    {error ? <p role="alert" className={styles.error}>{error}</p> : <p className={styles.notice} role="status">{notice}</p>}
  </div>;
}
