import { useState, type FormEvent } from 'react';
import { Button } from '../../../shared/ui/Button';
import { localDate, localDateTime, shiftDate } from '../../../shared/lib/dates';
import { SLEEP_TYPES, makeSleepEntry, overlaps, type SleepDraft, type SleepEntry, type Rating, type SleepType } from '../model/sleep';
import { useSleep } from '../model/SleepProvider';
import styles from '../../../shared/ui/Diary.module.css';
function initial(day=localDate()): SleepDraft { return {type:'night',start:shiftDate(day,-1)+'T23:30',end:day===localDate()?localDateTime(new Date()):day+'T07:00',quality:null,notes:''}; }
export function SleepForm({ entry, onDone, day }: { entry?: SleepEntry; onDone?: () => void; day?: string }) {
  const state=useSleep();const [expectedVersion]=useState(()=>entry?state.getVersion(entry.id):undefined);
  const [draft,setDraft]=useState<SleepDraft>(()=>entry ?? initial(day));
  const [error,setError]=useState('');
  async function submit(e: FormEvent) {
    e.preventDefault(); setError('');
    try {
      const candidate=makeSleepEntry(draft,entry?.id ?? 'draft',entry);
      if (state.data.entries.some(s=>s.id!==entry?.id && overlaps(s,candidate))) throw new Error('Этот отрезок пересекается с другой записью сна.');
      if(await state.save(draft,entry?.id,expectedVersion)){ if(!entry)setDraft(initial(day)); onDone?.(); }
    } catch(e){setError(e instanceof Error ? e.message : 'Проверь время сна.');}
  }
  return <form className={styles.form} onSubmit={submit}>
    <div className={styles.fields}>
      <label className={styles.field}>Тип сна<select value={draft.type} onChange={e=>setDraft({...draft,type:e.target.value as SleepType})}>{SLEEP_TYPES.map(t=><option key={t.value} value={t.value}>{t.label}</option>)}</select></label>
      <label className={styles.field}>Лёг<input aria-label="Лёг" required type="datetime-local" value={draft.start} onChange={e=>setDraft({...draft,start:e.target.value})}/></label>
      <label className={styles.field}>Встал<input aria-label="Встал" required type="datetime-local" value={draft.end} onChange={e=>setDraft({...draft,end:e.target.value})}/></label>
      <label className={styles.field}>Качество сна<select value={draft.quality ?? ''} onChange={e=>setDraft({...draft,quality:e.target.value ? Number(e.target.value) as Rating : null})}><option value="">Не оценено</option>{[1,2,3,4,5].map(n=><option key={n} value={n}>{n}/5</option>)}</select></label>
    </div>
    <label className={styles.field}>Заметка<textarea rows={2} value={draft.notes} onChange={e=>setDraft({...draft,notes:e.target.value})}/></label>
    {error && <p role="alert" className={styles.error}>{error}</p>}
    <div className={styles.actions}><Button type="submit" variant="primary">{entry?'Сохранить сон':'Добавить сон'}</Button>{entry&&<Button onClick={onDone}>Отмена</Button>}</div>
  </form>;
}
