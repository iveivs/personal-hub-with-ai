import {useState,type FormEvent} from 'react';
import {Link,useSearchParams} from 'react-router-dom';
import {useQuery} from '@tanstack/react-query';
import {Button} from '../shared/ui/Button';
import {PageHeading} from '../shared/ui/PageHeading';
import {Actions,Field,TextInput,Select,Panel,Stack,Notice} from '../shared/ui/Primitives';
import {useTasks} from '../features/gtd/model/TaskProvider';
import {useCalendar} from '../features/calendar/CalendarProvider';
import {TaskIntervalDialog,type IntervalTarget} from '../features/calendar/TaskIntervalDialog';
import {readBrief} from '../features/gtd/notes/briefApi';
import {addDays,validDay,wallAt} from '../../../shared/calendar/model';
import {moscowDay} from '../../../shared/gtd/model';
import {briefRange,buildBrief,schedules,validBrief,slotText,zone,type BriefRequest,type BriefTask,type BriefMode,type BriefResult} from '../../../shared/gtd/brief';
import styles from './GtdStageC.module.css';
const modes:{id:BriefMode;label:string}[]=[{id:'dashboard',label:'Сводка GTD'},{id:'morning',label:'Утренний план'},{id:'evening',label:'Вечерний обзор'},{id:'weekly',label:'Недельный обзор'}];
const source=(status:string)=>status==='calendar'?'/tasks/calendar':status==='next'?'/next':status==='waiting'?'/waiting':status==='someday'?'/someday':status==='reference'?'/reference':status==='done'?'/done':'/inbox';
type Short=BriefResult['active'][number];
function Records({items,empty}:{items:Short[];empty:string}){
 return items.length?<ul className={styles.detail}>{items.map(t=><li key={t.id}><Link to={source(t.status)}>{t.title}</Link>{t.due&&<> · срок {t.due}</>}{t.focus&&<> · фокус {t.focus}</>}{t.waitingFor&&<> · от кого: {t.waitingFor}</>}{t.waitingResult&&<> · ожидаем: {t.waitingResult}</>}{t.waitingReview&&<> · проверить {t.waitingReview}</>}{t.deletedAt!==null&&' · в корзине'}{t.reserved&&' · есть календарный интервал'}</li>)}</ul>:<p>{empty}</p>;
}
function requestFrom(params:URLSearchParams):BriefRequest{
 const today=moscowDay(),anchor=params.get('date')??today,mode=modes.some(m=>m.id===params.get('mode'))?params.get('mode') as BriefMode:'dashboard';
 const a=validDay(anchor)?anchor:today,from=params.get('from')??(mode==='evening'?a:addDays(a,-6)),to=params.get('to')??a;
 const windowStart=params.get('windowStart')??undefined,windowEnd=params.get('windowEnd')??undefined,energy=params.get('energy') as BriefRequest['energy']|null,context=params.get('context')??undefined,maxMinutes=params.has('maxMinutes')?Number(params.get('maxMinutes')):undefined;
 const q:BriefRequest={mode,anchor:a,from,to,...(windowStart&&windowEnd?{windowStart,windowEnd}:{}),...(energy&&['low','mid','high'].includes(energy)?{energy}:{}),...(context?{context}:{}),...(maxMinutes&&Number.isInteger(maxMinutes)&&maxMinutes>0&&maxMinutes<=1440?{maxMinutes}:{})};
 return validBrief(q)?q:{mode:'dashboard',anchor:today,from:addDays(today,-6),to:today};
}
export function GtdSummaryPage(){
 const state=useTasks(),cal=useCalendar(),[params,setParams]=useSearchParams(),q=requestFrom(params);
 const [draft,setDraft]=useState<BriefRequest>(q),[error,setError]=useState(''),[detail,setDetail]=useState<'active'|'overdue'|'waiting'|'completed'|null>(null),[trend,setTrend]=useState<{from:string;to:string}|null>(null),[interval,setInterval]=useState<IntervalTarget|null>(null);
 const remote=useQuery({queryKey:['gtd-brief',q],queryFn:({signal})=>readBrief(q,signal),enabled:state.mode==='server',retry:false,networkMode:'always',staleTime:0});
 const [at,setAt]=useState(Date.now);
 const preview=()=>{
  if(state.error||cal.failed||cal.loading)return null;
  const task=(t:typeof state.tasks[number],deletedAt:number|null):BriefTask=>({id:t.id,title:t.title,status:t.status,due:t.due,focus:t.focus,urgent:!!t.urgent,importance:t.gtd?.importance??'normal',deferUntil:t.gtd?.deferUntil??null,waitingReview:t.gtd?.waitingReview??null,waitingFor:t.waitingFor,waitingResult:t.gtd?.waitingResult??'',timeEstimate:t.time,energy:t.energy,context:t.context,projectId:t.projectId,createdAt:t.createdAt,doneAt:t.doneAt,deletedAt,repeat:t.gtd?.repeat??null,reserved:cal.series.some(s=>s.deletedAt===null&&s.taskLink?.taskId===t.id)});
  const range=briefRange(q);return buildBrief([...state.tasks.map(t=>task(t,null)),...(state.trash??[]).map(t=>task(t.task,t.deletedAt))],state.projects??[],q,at,q.mode==='dashboard'?null:schedules(cal.series,range.from,range.to));
 };
 const r=state.mode==='server'?remote.data:preview();
 function submit(e:FormEvent){e.preventDefault();if(!validBrief(draft)){setError('Проверь даты (не более 366 дней) и оба времени доступности.');return;}setError('');setDetail(null);setTrend(null);setAt(Date.now());const next=new URLSearchParams({mode:draft.mode,date:draft.anchor,from:draft.from,to:draft.to});for(const k of ['context','energy','maxMinutes','windowStart','windowEnd'] as const)if(draft[k]!==undefined&&draft[k]!=='')next.set(k,String(draft[k]));if(next.toString()===params.toString()&&state.mode==='server')void remote.refetch();else setParams(next);}
 const labels={active:'Активные · сейчас',overdue:'Просроченные · сейчас',waiting:'Ожидание · сейчас',completed:'Сохранённые завершения · период'} as const;
 return <section><PageHeading title="Сводка GTD" icon="📊"/><Stack>
 <Panel><form onSubmit={submit}><Stack>
 <Field label="Вид сводки">{p=><Select {...p} aria-label="Вид сводки" value={draft.mode} onChange={e=>{const mode=e.target.value as BriefMode;setDraft({...draft,mode,...(mode==='evening'?{from:draft.anchor,to:draft.anchor}:mode==='weekly'?{from:addDays(draft.anchor,-6),to:draft.anchor}:{})});}}>{modes.map(m=><option key={m.id} value={m.id}>{m.label}</option>)}</Select>}</Field>
 <div className={styles.fields}><Field label="Период с">{p=><TextInput {...p} type="date" value={draft.from} onChange={e=>setDraft({...draft,from:e.target.value})}/>}</Field><Field label="По включительно">{p=><TextInput {...p} type="date" value={draft.to} onChange={e=>setDraft({...draft,to:e.target.value})}/>}</Field></div>
 {draft.mode!=='dashboard'&&<><Field label="Дата обзора">{p=><TextInput {...p} type="date" value={draft.anchor} onChange={e=>setDraft({...draft,anchor:e.target.value})}/>}</Field>
 <div className={styles.fields}><Field label="Я доступен с (МСК)">{p=><TextInput {...p} type="time" value={draft.windowStart??''} onChange={e=>setDraft({...draft,windowStart:e.target.value||undefined})}/>}</Field><Field label="До (МСК)">{p=><TextInput {...p} type="time" value={draft.windowEnd??''} onChange={e=>setDraft({...draft,windowEnd:e.target.value||undefined})}/>}</Field></div>
 <Field label="Контекст">{p=><Select {...p} value={draft.context??''} onChange={e=>setDraft({...draft,context:e.target.value||undefined})}><option value="">Не указан</option>{state.contexts?.map(c=><option key={c}>{c}</option>)}</Select>}</Field>
 <Field label="Доступная энергия">{p=><Select {...p} value={draft.energy??''} onChange={e=>setDraft({...draft,energy:e.target.value as BriefRequest['energy']||undefined})}><option value="">Не указана</option><option value="low">Мало сил</option><option value="mid">Средне</option><option value="high">Высокая</option></Select>}</Field>
 <Field label="Не более минут на задачу">{p=><TextInput {...p} type="number" min={1} max={1440} value={draft.maxMinutes??''} onChange={e=>setDraft({...draft,maxMinutes:e.target.value?Number(e.target.value):undefined})}/>}</Field>
 </>}
 <Actions><Button variant="primary" type="submit">{draft.mode==='dashboard'?'Показать сводку':'Предложить план'}</Button></Actions>{error&&<Notice tone="failure">{error}</Notice>}
 </Stack></form></Panel>
 {state.mode==='server'&&remote.isFetching&&<p role="status">Обновляем сводку…</p>}
 {state.mode==='server'&&remote.isError?<Notice tone="failure">Сводка недоступна. Данные не считаются пустыми. <Button onClick={()=>void remote.refetch()}>Повторить</Button></Notice>:!r?<Notice tone="info">Сводка пока недоступна.</Notice>:<>
 <p>{r.period.from} — {r.period.to} · {r.today}, МСК</p>
 <div className={styles.metrics}>{(Object.keys(labels) as (keyof typeof labels)[]).map(k=><button key={k} className={styles.metric} aria-pressed={detail===k} onClick={()=>{setDetail(detail===k?null:k);setTrend(null);}}><strong>{r.counts[k]}</strong><span>{labels[k]}</span></button>)}</div>
 {detail&&<Panel><h2>{labels[detail]}</h2><Records items={r[detail]} empty="Нет сохранённых записей этого вида."/></Panel>}
 <Panel><h2>Динамика завершений</h2><p>Только сохранённые факты, не оценка продуктивности. История до текущих состояний (включая повторное открытие) неполна. «—» — нет сохранённых фактов или будущая дата.</p><div className={styles.trend} role="group" aria-label="Завершения по периоду">{r.trend.map(t=><button key={t.from} aria-pressed={trend?.from===t.from} onClick={()=>{setTrend(t);setDetail(null);}}><span>{t.from}{t.to!==t.from?' — '+t.to:''}</span><span className={styles.bar} style={{width:((t.count??0)/Math.max(1,...r.trend.map(x=>x.count??0))*100)+'%'}} aria-hidden="true"/><strong>{t.count??'—'}</strong></button>)}</div>
 {trend&&<><h3>{trend.from} — {trend.to}</h3><Records items={r.completed.filter(t=>t.day>=trend.from&&t.day<=trend.to)} empty="Нет сохранённых фактов за этот интервал."/></>}</Panel>
 <Panel><h2>Активные проекты</h2>{r.projects.length?<ul className={styles.detail}>{r.projects.map(p=><li key={p.id}><Link to="/projects">{p.title}</Link> · {p.done}/{p.total} шагов<br/>{p.next?'Следующее: '+p.next.title:'Нет доступного следующего действия'}</li>)}</ul>:<p>Нет активных проектов.</p>}</Panel>
 {r.mode==='evening'&&<Panel><h2>Факты за {r.anchor}</h2><Records items={r.eveningDone} empty="Нет сохранённых завершений."/><h3>Остались дела дня и сроки</h3><Records items={r.remaining} empty="Нет оставшихся датированных дел."/></Panel>}
 {r.mode==='weekly'&&<Panel><h2>Еженедельная проверка</h2><h3>Просроченные</h3><Records items={r.overdue} empty="Нет просроченных."/><h3>Ожидание</h3><Records items={r.waiting} empty="Нет ожиданий."/><h3>Входящие</h3><Records items={r.inbox} empty="Входящие пусты."/><h3>Идеи</h3><Records items={r.ideas} empty="Нет идей в «Когда-нибудь»."/><Link to="/review">Открыть еженедельный обзор</Link></Panel>}
 {r.mode!=='dashboard'&&<Panel><h2>Предложение плана · {r.range.from}{r.range.to!==r.range.from?' — '+r.range.to:''}</h2><p>Это расчёт по фактам, не ответ ИИ и не бронь. Утверждай каждый интервал отдельно. Неизвестные данные не заполняются.</p>
 {!r.scheduleComplete&&<Notice tone="warning">Полная занятость не подтверждена. Временные интервалы не предлагаются. <Link to="/calendar">Открыть календарь</Link></Notice>}{r.schedule.length>0&&<details><summary>{r.scheduleComplete?"Расписание и свободные интервалы (МСК)":"Известные записи календаря (МСК, неполные данные)"}</summary>{r.schedule.map(s=><section key={s.day}><h3>{s.day}</h3>{s.busy.map((b,i)=><p key={i}>{slotText(b)} · {b.title}</p>)}{r.scheduleComplete&&<p>Свободно по календарю: {s.free.length?s.free.map(slotText).join(', '):'нет свободных интервалов'}</p>}</section>)}</details>}
 {!q.windowStart&&<p>Укажи часы доступности, чтобы предложить конкретное время.</p>}
 {r.warnings.map(x=><Notice key={x.id} tone="warning">{x.title}: отсрочка {x.deferUntil} позже срока {x.due}. Срок не переносится.</Notice>)}
 {r.proposals.length?r.proposals.map(p=><article className={styles.proposal} key={p.id}><strong>{p.day} · {p.title}</strong><p>{p.reason}{p.minutes?' · около '+p.minutes+' мин':' · длительность не определена'}</p>{p.uncertain&&<p>Нужно уточнить длительность, контекст или энергию.</p>}{p.slot?<><p>Возможное время {slotText(p.slot)} МСК</p><Button disabled={remote.isFetching||cal.loading||cal.failed||state.busy||!state.tasks.some(t=>t.id===p.id)} onClick={()=>setInterval({day:p.day,taskId:p.id,start:wallAt(p.slot!.start,zone),end:wallAt(p.slot!.end,zone),zone})}>Проверить и утвердить интервал</Button></>:<p>Без выделенного времени.</p>}</article>):<p>Нет подходящих действий по выбранным условиям.</p>}
 </Panel>}
 </>}
 </Stack>{interval&&<TaskIntervalDialog target={interval} close={()=>{setInterval(null);if(state.mode==='server')void remote.refetch();else setAt(Date.now());}}/>}</section>;
}
