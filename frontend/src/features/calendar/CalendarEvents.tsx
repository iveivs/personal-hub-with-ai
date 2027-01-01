import {useEffect,useRef} from 'react';
import {occurrences,wallAt,instant,type Occurrence,type Series,type Scope} from '../../../../shared/calendar/model';
import {Button} from '../../shared/ui/Button';
import {Notice} from '../../shared/ui/Primitives';
import {localDate} from '../../shared/lib/dates';
import {useTasks} from '../gtd/model/TaskProvider';
import {useCalendar} from './CalendarProvider';
import {deviceZone,type EditTarget} from './EventForm';
import styles from './CalendarEvents.module.css';

export function useRangeEvents(from:string,to:string){
 const state=useCalendar(),zone=deviceZone(),tasks=useTasks();
 return state.series.flatMap(s=>occurrences(s,from,to,zone)).map(e=>{if(!e.taskLink)return e;const t=tasks.tasks.find(t=>t.id===e.taskLink?.taskId);return t?{...e,fields:{...e.fields,title:"Задача · "+t.title},taskLink:{...e.taskLink,done:t.status==="done",taskDeleted:false}}:e;}).sort((a,b)=>Number(b.fields.allDay)-Number(a.fields.allDay)||(a.startMs??0)-(b.startMs??0)||a.fields.title.localeCompare(b.fields.title));
}
export function eventTime(item:Occurrence,day:string){
 if(item.fields.allDay)return 'Весь день';
 const zone=deviceZone(),start=item.startDay<day?'00:00':wallAt(item.startMs!,zone).slice(11),end=item.endDay>day?'24:00':wallAt(item.endMs!,zone).slice(11);
 return start+'–'+(end==='00:00'&&item.endDay===day?'24:00':end);
}
export function CalendarStatus(){
 const state=useCalendar();
 if(state.loading)return <p role="status">Загрузка событий…</p>;
 if(state.failed)return <Notice tone="failure">{state.error} <Button onClick={state.retry}>Повторить</Button></Notice>;
 return state.error?<Notice tone="failure">{state.error}</Notice>:null;
}
export function groupEvents(items:Occurrence[]):Occurrence[][]{
 const groups:Occurrence[][]=[],index=new Map<string,Occurrence[]>();
 for(const item of items){
  const src=item.source,key=src?.groupSessionId?JSON.stringify(['group',src.workspaceId,src.groupSessionId,item.startMs,item.endMs]):src?.doubleLessonId?JSON.stringify(['double',src.workspaceId,src.doubleLessonId,item.startDay]):null;
  const prior=key?index.get(key):undefined;if(prior)prior.push(item);else{const group=[item];groups.push(group);if(key)index.set(key,group);}
 }
 return groups;
}
export function externalTitle(group:Occurrence[]){
 const s=group[0].source!;
 return [...new Set(group.map(e=>e.source!.studentName))].join(', ')+(s.lessonType==='trial'?' · пробный':'')+(s.groupSessionId?' · группа':'')+(s.doubleLessonId?' · двойной урок':'');
}
export function ExternalEvent({group,day}:{group:Occurrence[];day:string;compact?:boolean}){
 const item=group[0];
 return <details className={styles.external}><summary><span className={styles.time}>{[...new Set(group.map(e=>eventTime(e,day)))].join(' / ')}</span> <strong>{externalTitle(group)}</strong> <span className={styles.repeat} aria-label="Из Tyuttori" title="Из Tyuttori">↗</span></summary>
 {group.map(e=><div key={e.seriesId} className={styles.externalDetail}><strong>{e.source!.studentName} · {eventTime(e,day)}</strong><div>{e.source!.status==='completed'?'Завершён':'Запланирован'} · {e.source!.lessonType==='trial'?'пробный':'обычный'}</div>{e.source!.location&&<div>{e.source!.location}</div>}<div>{e.source!.timezone}</div></div>)}
 <p>Изменить урок можно только в Tyuttori.</p></details>;
}
export function EventList({items,day,onEdit}:{items:Occurrence[];day:string;onEdit:(item:Occurrence)=>void}){
 return <ul className={styles.list}>{groupEvents(items).map(group=>{const item=group[0];return <li key={item.seriesId+':'+item.ordinal}>{item.source?<ExternalEvent group={group} day={day}/>:<button type="button" className={styles.event} data-linked={!!item.taskLink} onClick={()=>onEdit(item)}>
  <span className={styles.time}>{eventTime(item,day)}</span><strong>{item.taskLink&&"■ "}{item.fields.title}{item.taskLink?.done&&" ✓"}</strong>{item.recurring&&<span className={styles.repeat} aria-label="Повторяющееся событие">↻ Повтор</span>}
 </button>}</li>;})}</ul>;
}
export function DayTimeline({items,day,onEdit,onSlot}:{items:Occurrence[];day:string;onEdit:(item:Occurrence)=>void;onSlot?:(hour:number)=>void}){
 const ref=useRef<HTMLDivElement>(null),now=new Date(),today=day===localDate(),hour=today?now.getHours():items.length?Math.max(0,Number(eventTime(items[0],day).slice(0,2))):8;
 useEffect(()=>{const el=ref.current,row=el?.querySelector<HTMLElement>('[data-hour="'+hour+'"]');if(el&&row)el.scrollTop=row.offsetTop;},[day,hour]);
 return <div ref={ref} className={styles.timeline} tabIndex={0} role="region" aria-label="Расписание по часам">
  {Array.from({length:24},(_,h)=>{
   const list=items.filter(item=>Number(eventTime(item,day).slice(0,2))===h);
   const hourStart=instant(day+"T"+String(h).padStart(2,"0")+":00",deviceZone());
   const occupied=items.some(i=>i.startMs!==null&&i.endMs!==null&&i.startMs<hourStart+3600000&&i.endMs>hourStart);
   return <div key={h} className={styles.hour} data-hour={h}><span className={styles.time}>{String(h).padStart(2,'0')}:00</span><div>{today&&h===now.getHours()&&<div className={styles.now}>Сейчас {String(now.getHours()).padStart(2,'0')}:{String(now.getMinutes()).padStart(2,'0')}</div>}{list.length>0?<EventList items={list} day={day} onEdit={onEdit}/>:onSlot&&!occupied&&<button type="button" className={styles.slot} aria-label={"Выбрать время "+String(h).padStart(2,"0")+":00"} onClick={()=>onSlot(h)}>＋</button>}</div></div>;
  })}
 </div>;
}
export function CalendarTrash(){
 const state=useCalendar(),rows=state.series.flatMap<{series:Series;scope:Scope;ordinal:number;label:string}>(s=>s.deletedAt!==null?[{series:s,scope:'series' as const,ordinal:0,label:s.draft.title}]:[
  ...s.deletedTails.map(ordinal=>({series:s,scope:'future' as const,ordinal,label:s.draft.title+' — с события №'+(ordinal+1)})),
  ...s.exceptions.filter(e=>e.deleted).map(e=>({series:s,scope:'one' as const,ordinal:e.ordinal,label:(e.fields?.title??s.draft.title)+' — событие №'+(e.ordinal+1)}))
 ]);
 if((state.loading||state.failed)&&!state.series.length)return null;
 return <details className={styles.trash}><summary>Корзина событий ({rows.length})</summary>{rows.length===0?<p>Нет удалённых событий.</p>:<ul className={styles.list}>{rows.map(row=><li key={row.series.id+row.scope+row.ordinal} className={styles.trashItem}><span>{row.label}</span><Button disabled={state.busy||state.failed} onClick={()=>void state.change(row.series,{kind:'restore',scope:row.scope,ordinal:row.ordinal})}>Восстановить</Button></li>)}</ul>}</details>;
}
export function targetFor(series:ReturnType<typeof useCalendar>['series'],item:Occurrence):EditTarget|undefined{
 const row=series.find(s=>s.id===item.seriesId);return row&&!row.source&&!row.taskLink?{series:row,ordinal:item.ordinal}:undefined;
}
