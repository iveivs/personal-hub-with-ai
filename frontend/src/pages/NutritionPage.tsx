import {useState} from 'react';
import {PageHeading} from '../shared/ui/PageHeading';
import {Button} from '../shared/ui/Button';
import {DayNavigator} from '../shared/ui/DayNavigator';
import {StackedBars} from '../shared/ui/StackedBars';
import {localDate,recentDays} from '../shared/lib/dates';
import {useNutrition} from '../features/nutrition/model/NutritionProvider';
import {MEALS,SOURCES,NUTRIENTS,mealsOf,nutrientTotal,formatTotal,formatAmount} from '../features/nutrition/model/nutrition';
import {MealForm} from '../features/nutrition/components/MealForm';
import styles from '../shared/ui/Diary.module.css';
export function NutritionPage(){
 const state=useNutrition();const today=localDate();const [day,setDay]=useState(today),[editing,setEditing]=useState<string|null>(null);
 const entries=mealsOf(state.data.entries,day),days=recentDays(today,14);
 function changeDay(value:string){setEditing(null);setDay(value);}
 return <section><PageHeading title="Питание" icon="🍽" description="Дневник приёмов пищи и КБЖУ."/>
 <DayNavigator day={day} today={today} onChange={changeDay}/>
 <div className={styles.tiles}>{NUTRIENTS.map(n=>{const total=nutrientTotal(entries,n.key);return <div key={n.key} className={styles.tile}><div className={styles.label}>{n.label}</div><div className={styles.value}>{formatTotal(total)}{total.value!==null?' '+n.unit:''}</div><div className={styles.muted}>Заполнено: {total.known} из {total.total}</div></div>;})}</div>
 {entries.some(m=>NUTRIENTS.some(n=>m[n.key]===null))&&<p className={styles.muted}>Итоги неполные: ≥ означает сумму известных значений.</p>}
 <div className={styles.panel}><h3>Приёмы пищи</h3>{!entries.length&&<p>За этот день записей нет.</p>}
 {entries.map(m=><div key={m.id} className={styles.record}>{editing===m.id?<MealForm key={m.id} day={day} entry={m} onDone={()=>setEditing(null)}/>:<>
 <strong>{m.title}</strong><p>{MEALS.find(t=>t.value===m.meal)?.label}{m.time?' · '+m.time:''}{m.grams!==null?' · '+formatAmount(m.grams)+' г':''}</p>
 <p>{formatAmount(m.kcal)} ккал · Б {formatAmount(m.protein)} · Ж {formatAmount(m.fat)} · У {formatAmount(m.carbs)} г</p>
 <p className={styles.muted}>{SOURCES.find(s=>s.value===m.source)?.label}</p>{m.notes&&<p>{m.notes}</p>}
 <div className={styles.actions}><Button size="sm" onClick={()=>setEditing(m.id)}>Изменить приём пищи</Button><Button size="sm" variant="danger" onClick={()=>state.remove(m.id)}>В корзину</Button></div></>}</div>)}</div>
 <div className={styles.panel}><h3>Добавить приём пищи</h3><MealForm key={day} day={day}/>{state.error&&<p role="alert" className={styles.error}>{state.error}</p>}</div>
 <div className={styles.panel}><h3>Калории за последние 14 дней</h3><StackedBars title="Записанные калории по дням" labels={days.map(d=>d.slice(5).replace('-','.'))} unit="ккал" series={[{label:'Известные калории',color:'var(--warn)',values:days.map(d=>nutrientTotal(mealsOf(state.data.entries,d),'kcal').value)}]}/><p className={styles.muted}>График показывает только введённые значения, не фактическую суточную калорийность. Пустые дни — нет данных.</p></div>
 <div className={styles.panel}><h3>Белки, жиры, углеводы за 14 дней</h3><StackedBars title="Записанные БЖУ по дням" labels={days.map(d=>d.slice(5).replace('-','.'))} unit="г" series={NUTRIENTS.filter(n=>n.key!=='kcal').map((n,i)=>({label:n.label,color:['var(--accent)','var(--warn)','var(--ok)'][i],values:days.map(d=>nutrientTotal(mealsOf(state.data.entries,d),n.key).value)}))}/></div>
 {!!state.data.trash.length&&<details><summary>Корзина ({state.data.trash.length})</summary>{state.data.trash.map(m=><div key={m.id} className={styles.record}>{m.date} · {m.title} <Button size="sm" onClick={()=>state.restore(m.id)}>Восстановить приём пищи</Button></div>)}</details>}
 </section>;
}
