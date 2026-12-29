import {useState} from 'react';
import {PageHeading} from '../shared/ui/PageHeading';
import {Button} from '../shared/ui/Button';
import {DayNavigator} from '../shared/ui/DayNavigator';
import {StackedBars} from '../shared/ui/StackedBars';
import {useNutrition} from '../features/nutrition/model/NutritionProvider';
import {MEALS,SOURCES,NUTRIENTS,mealsOf,nutrientTotal,formatTotal,formatAmount} from '../features/nutrition/model/nutrition';
import {MealForm} from '../features/nutrition/components/MealForm';
import {NutritionSettings} from '../features/nutrition/components/NutritionSettings';
import {groups,defaultGoal,summarize,periodRange,type Range} from '../../../shared/nutrition/model';
import {wallAt} from '../../../shared/sleep/model';
import styles from '../shared/ui/Diary.module.css';
const ranges:[Range,string][]=[['day','День'],['rolling7','Последние 7 дней'],['rolling30','Последние 30 дней'],['rolling90','Последние 90 дней'],['rolling180','Последние 180 дней'],['rolling365','Последние 365 дней'],['week','Календарная неделя'],['month','Календарный месяц'],['quarter','Квартал'],['halfyear','Полугодие'],['year','Год'],['all','Весь период']];
export function NutritionPage(){
 const state=useNutrition(),today=wallAt(Date.now(),'Europe/Moscow').slice(0,10),[day,setDay]=useState(today),[editing,setEditing]=useState<string|null>(null),[range,setRange]=useState<Range>('rolling7');
 const entries=mealsOf(state.data.entries,day),goal=state.data.goal??defaultGoal(),complete=state.data.days?.find(d=>d.day===day)?.complete===true;
 const {summary,days}=summarize(state.data.entries,state.data.days??[],goal,periodRange(range,day)),chart=days.slice(-31);
 function changeDay(value:string){setEditing(null);setDay(value);}
 return <section><PageHeading title="Питание" icon="🍽" description="Дневник приёмов пищи и КБЖУ."/>
 <DayNavigator day={day} today={today} onChange={changeDay}/>
 <div className={styles.tiles}>{NUTRIENTS.map(n=>{const total=nutrientTotal(entries,n.key);return <div key={n.key} className={styles.tile}><div className={styles.label}>{n.label}</div><div className={styles.value}>{formatTotal(total)}{total.value!==null?' '+n.unit:''}</div><div className={styles.muted}>Заполнено: {total.known} из {total.total}</div>{goal[n.key]!==null&&<div>Ориентир: {formatAmount(goal[n.key])}{complete&&total.known===total.total&&total.value!==null?' · разница '+formatAmount(total.value-goal[n.key]!):' · сравнение после полной записи'}</div>}</div>;})}</div>
 <p className={styles.muted}>{complete?'День отмечен полным.':'Записанная часть дня, полнота не подтверждена.'} ≥ означает сумму известных показателей.</p>
 <div className={styles.panel}><h3>Приёмы пищи</h3>{!entries.length&&<p>За этот день записей нет.</p>}
 {groups(entries).map((group,i)=><section key={group[0].mealNo??group[0].id}><h4>Приём №{group[0].mealNo??i+1} · {formatTotal(nutrientTotal(group,'kcal'))} ккал</h4><p>Б {formatTotal(nutrientTotal(group,'protein'))} · Ж {formatTotal(nutrientTotal(group,'fat'))} · У {formatTotal(nutrientTotal(group,'carbs'))} г</p>
 {group.map(m=><div key={m.id} className={styles.record}>{editing===m.id?<MealForm key={m.id} day={day} entry={m} onDone={()=>setEditing(null)}/>:<>
 <strong>{m.title}</strong><p>{MEALS.find(t=>t.value===m.meal)?.label}{m.time?' · '+m.time:''}{m.timezone?' · '+m.timezone:''}{m.grams!==null?' · '+formatAmount(m.grams)+' г':''}</p>
 <p>{m.details?.approximate?'≈ ':''}{formatAmount(m.kcal)} ккал · Б {formatAmount(m.protein)} · Ж {formatAmount(m.fat)} · У {formatAmount(m.carbs)} г</p>
 <p className={styles.muted}>{SOURCES.find(s=>s.value===m.source)?.label}{m.details?.quantity!=null?' · '+m.details.quantity+' '+m.details.unit:''}{m.details?.reason?' · '+m.details.reason:''}</p>{m.notes&&<p>{m.notes}</p>}
 <div className={styles.actions}><Button size="sm" onClick={()=>setEditing(m.id)}>Изменить приём пищи</Button><Button size="sm" variant="danger" onClick={()=>{if(window.confirm('В корзину: '+m.title+' · '+m.date+' №'+(m.mealNo??'—')+'?'))void state.remove(m.id);}}>В корзину</Button></div></>}</div>)}</section>)}</div>
 <div className={styles.panel}><h3>Добавить позицию</h3><MealForm key={day} day={day}/>{state.error&&<p role="alert" className={styles.error}>{state.error}</p>}</div>
 <NutritionSettings key={day} day={day}/>
 <div className={styles.panel}><h3>Статистика</h3><label className={styles.field}>Период<select value={range} onChange={e=>setRange(e.target.value as Range)}>{ranges.map(([k,l])=><option key={k} value={k}>{l}</option>)}</select></label>
 <p>Дней с записями: {summary.days} · отмечено полными: {summary.completeDays} · с оценками: {summary.approximateDays}</p>
 <div className={styles.tiles}>{NUTRIENTS.map(n=>{const x=summary.nutrients[n.key];return <div className={styles.tile} key={n.key}><strong>{n.label}</strong><p>Среднее по известной части: {formatAmount(x.averageKnown)} {n.unit} ({x.knownDays} дней)</p><p>Среднее по полным дням и показателям: {formatAmount(x.averageComplete)} {n.unit} ({x.completeDays} дней)</p><p>Средняя разница с ориентиром: {formatAmount(x.averageDeviation)}</p></div>;})}</div>
 {chart.length>0&&<><StackedBars title="Записанные калории по последним 31 учтённым дням" labels={chart.map(d=>d.day.slice(5))} unit="ккал" series={[{label:'Известные калории',color:'var(--warn)',values:chart.map(d=>d.totals.kcal.value)}]}/><details><summary>Динамика и охват КБЖУ</summary>{days.map(d=><div key={d.day} className={styles.record}>{d.day} · {d.complete?'отмечен полным':'неполный/не проверен'}{d.approximate?' · ≈':''}<p>{NUTRIENTS.map(n=>n.label+': '+formatTotal(d.totals[n.key])+' ('+d.totals[n.key].known+'/'+d.positions+')').join(' · ')}</p></div>)}</details></>}
 </div>
 {!!state.data.trash.length&&<details><summary>Корзина ({state.data.trash.length})</summary>{state.data.trash.map(m=><div key={m.id} className={styles.record}>{m.date} · {m.title} <Button size="sm" onClick={()=>state.restore(m.id)}>Восстановить приём пищи</Button></div>)}</details>}
 </section>;
}
