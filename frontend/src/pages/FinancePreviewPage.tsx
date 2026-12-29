import {useState} from 'react';
import {PageHeading} from '../shared/ui/PageHeading';
import {Button} from '../shared/ui/Button';
import {MonthNavigator} from '../shared/ui/MonthNavigator';
import {localDate} from '../shared/lib/dates';
import {useFinance} from '../features/finance/model/FinanceProvider';
import {FinanceForm} from '../features/finance/components/FinanceForm';
import {FinanceSummary,FinanceCategories} from '../features/finance/components/FinanceSummary';
import {financeMonth,formatMoney,categoryKey,type Direction} from '../features/finance/model/finance';
import styles from '../shared/ui/Diary.module.css';
export function FinancePreviewPage(){
 const state=useFinance(),today=localDate(),current=today.slice(0,7);
 const [month,setMonth]=useState(current),[direction,setDirection]=useState<Direction|'all'>('all'),[category,setCategory]=useState(''),[editing,setEditing]=useState<string|null>(null),[limit,setLimit]=useState(40);
 const entries=financeMonth(state.data.entries,month);
 const categories=[...new Map(entries.map(e=>[categoryKey(e.category),e.category])).entries()].sort((a,b)=>a[1].localeCompare(b[1],'ru'));
 const filtered=entries.filter(e=>(direction==='all'||e.direction===direction)&&(!category||categoryKey(e.category)===category));
 function changeMonth(value:string){setMonth(value);setCategory('');setEditing(null);setLimit(40);}
 return <section><PageHeading title="Финансы" icon="💰" description="Доходы, расходы и месячный баланс."/>
 <MonthNavigator month={month} current={current} available={state.data.entries.map(e=>e.date.slice(0,7))} onChange={changeMonth}/>
 <FinanceSummary entries={entries}/><p className={styles.muted}>Баланс — доходы минус расходы за выбранный месяц. Не остаток на счетах.</p>
 <details className={styles.panel} open><summary>Новая операция</summary><FinanceForm day={today} onSaved={day=>changeMonth(day.slice(0,7))}/></details>
 {state.error&&<p role="alert" className={styles.error}>{state.error}</p>}
 <FinanceCategories entries={entries}/>
 <div className={styles.panel}><h3>Операции за месяц</h3><div className={styles.fields}>
 <label className={styles.field}>Тип<select value={direction} onChange={e=>{setDirection(e.target.value as Direction|'all');setLimit(40);}}><option value="all">Все операции</option><option value="income">Доходы</option><option value="expense">Расходы</option></select></label>
 <label className={styles.field}>Категория<select value={category} onChange={e=>{setCategory(e.target.value);setLimit(40);}}><option value="">Все категории</option>{categories.map(([key,name])=><option key={key} value={key}>{name}</option>)}</select></label></div>
 <p className={styles.muted}>Показано {Math.min(limit,filtered.length)} из {filtered.length}</p>
 {!filtered.length&&<p>Нет операций по выбранным фильтрам.</p>}
 {filtered.slice(0,limit).map(e=><div className={styles.record} key={e.id}>{editing===e.id?<FinanceForm entry={e} day={e.date} onDone={()=>setEditing(null)} onSaved={day=>changeMonth(day.slice(0,7))}/>:<>
 <strong>{e.title} · {e.direction==='expense'?'−':'+'}{formatMoney(e.amountMinor)}</strong><p>{e.date} · {e.category}</p>{e.notes&&<p>{e.notes}</p>}
 <div className={styles.actions}><Button size="sm" onClick={()=>setEditing(e.id)}>Изменить операцию</Button><Button size="sm" variant="danger" onClick={()=>state.remove(e.id)}>В корзину</Button></div></>}</div>)}
 {filtered.length>limit&&<Button onClick={()=>setLimit(n=>n+40)}>Показать ещё</Button>}</div>
 {!!state.data.trash.length&&<details className={styles.panel}><summary>Корзина ({state.data.trash.length})</summary>{state.data.trash.map(e=><div className={styles.record} key={e.id}>{e.date} · {e.title} · {formatMoney(e.amountMinor)} <Button size="sm" onClick={()=>state.restore(e.id)}>Восстановить операцию</Button></div>)}</details>}
 </section>;
}
