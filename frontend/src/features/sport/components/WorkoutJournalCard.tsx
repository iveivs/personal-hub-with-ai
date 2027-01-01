import {useId,useState} from 'react';
import {Button} from '../../../shared/ui/Button';
import {knownVolume,type Exercise,type Workout} from '../model/workouts';
import {metricKeys} from '../../../../../shared/activity/model';
import {journalRows,knownRange,numberLabel,rangeLabel} from './journalRows';
import {WorkoutForm} from './WorkoutForm';
import styles from './WorkoutJournalCard.module.css';

const dateLabel=new Intl.DateTimeFormat('ru-RU',{day:'numeric',month:'long',timeZone:'UTC'});
const labels={minutes:'Длительность',kcal:'Энергия',bpm:'Пульс',distanceKm:'Расстояние'};
function RangeValue({range,prefix='',spokenPrefix='',unit=''}:{range:ReturnType<typeof knownRange>;prefix?:string;spokenPrefix?:string;unit?:string}){
 const value=rangeLabel(range,unit);
 return <><span aria-hidden="true">{prefix}{value.visual}</span>{value.partial&&<small aria-hidden="true" className={styles.coverage}>{range.known} из {range.total}</small>}<span className={styles.srOnly}>{spokenPrefix}{value.spoken}</span></>;
}
export function WorkoutJournalCard({workout:w,catalogue,editing,onEdit,onDone,onTrash}:{workout:Workout;catalogue:readonly Exercise[];editing:boolean;onEdit:()=>void;onDone:()=>void;onTrash:()=>void}){
 const [expanded,setExpanded]=useState(false),id=useId();
 const rows=journalRows(w.sets,catalogue);
 const volume=knownVolume(w.sets),volumeCount=w.sets.filter(s=>s.kg!==null&&s.reps!==null).length;
 const duration=w.minutes===null?'Длительность не указана':(w.provenance?.minutes?.approximate?'≈ ':'')+numberLabel(w.minutes)+' мин';
 const sameType=w.title.trim().toLocaleLowerCase('ru-RU')===w.type.toLocaleLowerCase('ru-RU');
 const metrics=[{key:'kcal',value:w.kcal,unit:' ккал'},{key:'bpm',value:w.bpm,unit:' уд/мин'},{key:'distanceKm',value:w.distanceKm,unit:' км'}] as const;
 return <article className={styles.card} data-workout-journal>
  <button type="button" className={styles.summary} aria-expanded={expanded} aria-controls={id} onClick={()=>setExpanded(v=>!v)}>
   <span className={styles.date}>{dateLabel.format(new Date(w.date+'T00:00:00Z'))}{w.time?' · '+w.time:''}</span>
   <span className={styles.heading}><span>{w.title}</span><span aria-hidden="true" className={styles.chevron}/></span>
   <span className={styles.meta}>{!sameType&&<span>{w.type} · </span>}{duration}</span>
   {!!w.muscleGroups?.length&&<span className={styles.meta}>{w.muscleGroups.join(', ')}</span>}
   {!!rows.length&&<span className={styles.counts}>Упражнений: {rows.length} · Подходов: {w.sets.length}</span>}
  </button>
  <div id={id} hidden={!expanded} className={styles.content}>
   {(expanded||editing)&&(editing?<WorkoutForm day={w.date} entry={w} onDone={onDone}/>:<>
    {!!rows.length&&<div className={styles.tableContainer}><table className={styles.table} role="table" aria-label="Упражнения тренировки">
     <colgroup><col/><col/><col/><col/></colgroup>
     <thead role="rowgroup"><tr role="row"><th scope="col" role="columnheader">Упражнение</th><th scope="col" role="columnheader">Мышцы</th><th scope="col" role="columnheader">Подходы × повт.</th><th scope="col" role="columnheader">Вес</th></tr></thead>
     <tbody role="rowgroup">{rows.map(row=><tr key={row.key} role="row">
      <th scope="row" role="rowheader">{row.name}</th>
      <td role="cell">{row.groups.length?row.groups.join(', '):<><span aria-hidden="true">—</span><span className={styles.srOnly}>Нет данных</span></>}</td>
      <td role="cell"><span className={styles.mobileLabel} aria-hidden="true">Подходы × повт.</span><RangeValue range={row.reps} prefix={row.sets+' × '} spokenPrefix={'Подходов: '+row.sets+', повторения: '}/></td>
      <td role="cell"><span className={styles.mobileLabel} aria-hidden="true">Вес</span><RangeValue range={row.kg} unit=" кг"/></td>
     </tr>)}</tbody>
    </table></div>}
    <div className={styles.metrics}>
     {!!rows.length&&<span>Учтённый объём: {volume===null?'—':numberLabel(volume)+' кг'}{volume!==null&&volumeCount<w.sets.length?' (неполный, '+volumeCount+' из '+w.sets.length+')':''}</span>}
     {metrics.filter(m=>m.value!=null).map(m=><span key={m.key}>{labels[m.key]}: {w.provenance?.[m.key]?.approximate?'≈ ':''}{numberLabel(m.value!)}{m.unit}</span>)}
    </div>
    {w.notes&&<p className={styles.notes}>{w.notes}</p>}
    <details className={styles.recordDetails}><summary>Сведения о записи</summary>
     <p>Источник записи: {w.source==='apple_health'?'Apple Health':'Ручной ввод'}</p>
     {w.timezone&&<p>Часовой пояс: {w.timezone}</p>}
     {metricKeys.filter(k=>w.provenance?.[k]).map(k=><p key={k}>{labels[k]}: источник — {w.provenance![k]!.source||'не указан'}{w.provenance![k]!.approximate?' · приблизительно':''}{w.provenance![k]!.reason?' · '+w.provenance![k]!.reason:''}</p>)}
    </details>
    <div className={styles.actions}><Button size="sm" onClick={onEdit}>Изменить тренировку</Button><Button size="sm" variant="danger" onClick={onTrash}>В корзину</Button></div>
   </>)}
  </div>
 </article>;
}
