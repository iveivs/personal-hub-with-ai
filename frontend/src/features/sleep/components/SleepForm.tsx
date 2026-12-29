import {useState,type FormEvent} from 'react';
import {Button} from '../../../shared/ui/Button';
import {DEFAULT_SLEEP_ZONE,SLEEP_TYPES,makeSleepEntry,overlaps,moscowToday,formatMinutes,sleepMinutes,type SleepDraft,type SleepEntry,type SleepType} from '../model/sleep';
import {useSleep} from '../model/SleepProvider';
import styles from '../../../shared/ui/Diary.module.css';
function initial(day=moscowToday()):SleepDraft{return {type:'night',start:'',end:'',day,timezone:DEFAULT_SLEEP_ZONE,durationMinutes:null,awakeMinutes:null,approximate:false,quality:null,notes:''};}
export function SleepForm({entry,onDone,day}:{entry?:SleepEntry;onDone?:()=>void;day?:string}){
 const state=useSleep(),[expectedVersion]=useState(()=>entry?state.getVersion(entry.id):undefined);
 const [draft,setDraft]=useState<SleepDraft>(()=>entry??initial(day)),[durationOnly,setDurationOnly]=useState(entry?.start===null);
 const [error,setError]=useState(''),[busy,setBusy]=useState(false),[startOffset,setStartOffset]=useState(''),[endOffset,setEndOffset]=useState('');
 const patch=(p:Partial<SleepDraft>)=>setDraft(d=>({...d,...p}));
 async function submit(e:FormEvent){
  e.preventDefault();if(busy)return;setError('');
  try{
   const next={...draft,start:durationOnly?null:(draft.start??'')+startOffset,end:durationOnly?null:(draft.end??'')+endOffset,durationMinutes:durationOnly?draft.durationMinutes:null};
   const candidate=makeSleepEntry(next,entry?.id??'draft',entry);
   if(state.data.entries.some(s=>s.id!==entry?.id&&overlaps(s,candidate)))throw Error('Этот отрезок пересекается с другой записью сна.');
   if(entry&&(entry.startMs!==candidate.startMs||entry.endMs!==candidate.endMs||entry.day!==candidate.day||entry.timezone!==candidate.timezone)&&
    !window.confirm('Перенести запись '+entry.day+' '+(entry.start??formatMinutes(sleepMinutes(entry)))+' → '+candidate.day+' '+(candidate.start??formatMinutes(sleepMinutes(candidate)))+'?'))return;
   setBusy(true);
   if(await state.save(next,entry?.id,expectedVersion)){if(!entry){setDraft(initial(day));setDurationOnly(false);setStartOffset('');setEndOffset('');}onDone?.();}
  }catch(e){setError(e instanceof Error?e.message:'Проверь время сна.');}finally{setBusy(false);}
 }
 return <form className={styles.form} onSubmit={submit}>
  <div className={styles.fields}>
   <label className={styles.field}>Тип сна<select value={draft.type} onChange={e=>patch({type:e.target.value as SleepType})}>{SLEEP_TYPES.map(t=><option key={t.value} value={t.value}>{t.label}</option>)}</select></label>
   <label className={styles.field}>Что известно<select value={durationOnly?'duration':'interval'} onChange={e=>setDurationOnly(e.target.value==='duration')}><option value="interval">Время начала и конца</option><option value="duration">Только длительность</option></select></label>
   {durationOnly?<><label className={styles.field}>Дата пробуждения<input type="date" required value={draft.day??day??moscowToday()} onChange={e=>patch({day:e.target.value})}/></label>
   <label className={styles.field}>Длительность, минуты<input type="number" inputMode="numeric" min="1" required value={draft.durationMinutes??''} onChange={e=>patch({durationMinutes:e.target.value?Number(e.target.value):null})}/></label></>:<>
   <label className={styles.field}>Лёг<input type="datetime-local" required value={draft.start??''} onChange={e=>patch({start:e.target.value})}/></label>
   <label className={styles.field}>Встал<input type="datetime-local" required value={draft.end??''} onChange={e=>patch({end:e.target.value})}/></label></>}
  </div>
  <label><input type="checkbox" checked={draft.approximate??false} onChange={e=>patch({approximate:e.target.checked})}/> Приблизительно</label>
  <details><summary>Часовой пояс, перерывы и заметка</summary><div className={styles.fields}>
   <label className={styles.field}>Часовой пояс<input required value={draft.timezone??DEFAULT_SLEEP_ZONE} onChange={e=>patch({timezone:e.target.value})}/></label>
   {!durationOnly&&<><label className={styles.field}>Смещение начала (если неоднозначно)<input placeholder="+03:00" value={startOffset} onChange={e=>setStartOffset(e.target.value)}/></label><label className={styles.field}>Смещение конца<input placeholder="+03:00" value={endOffset} onChange={e=>setEndOffset(e.target.value)}/></label></>}
   <label className={styles.field}>Бодрствование, мин (если известно)<input type="number" inputMode="numeric" min="0" value={draft.awakeMinutes??''} onChange={e=>patch({awakeMinutes:e.target.value?Number(e.target.value):null})}/></label>
   <label className={styles.field}>Заметка<textarea rows={2} value={draft.notes} onChange={e=>patch({notes:e.target.value})}/></label>
  </div><p className={styles.muted}>Если указан перерыв, длительность до вычитания перерыва. Пустое поле — перерыв неизвестен.</p></details>
  {error&&<p role="alert" className={styles.error}>{error}</p>}
  <div className={styles.actions}><Button type="submit" variant="primary" disabled={busy}>{busy?'Сохранение…':entry?'Сохранить сон':'Добавить сон'}</Button>{entry&&<Button onClick={onDone}>Отмена</Button>}</div>
 </form>;
}
