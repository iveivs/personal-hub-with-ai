import {stats} from '../../../../../shared/finance/model';
import {Link} from 'react-router-dom';
import {useFinance} from '../model/FinanceProvider';
import {financeTotals,formatMoney,financeMonth,categoryTotals,type FinanceEntry} from '../model/finance';
import styles from '../../../shared/ui/Diary.module.css';
export function FinanceSummary({entries}:{entries:readonly FinanceEntry[]}){
 const t=financeTotals(entries);
 return <div className={styles.tiles}>{[{label:'Доходы',value:t.income},{label:'Расходы',value:t.expense},{label:'Баланс периода',value:t.balance}].map(s=><div key={s.label} className={styles.tile}><div className={styles.label}>{s.label}</div><div className={styles.value}>{formatMoney(s.value)}</div></div>)}</div>;
}
export function FinanceCategories({entries}:{entries:readonly FinanceEntry[]}){
 return <div className={styles.panel}><h3>По категориям</h3>{(['expense','income'] as const).map(direction=><section key={direction}><h4>{direction==='expense'?'Расходы':'Доходы'}</h4>{categoryTotals(entries,direction).map(c=><div className={styles.record} key={c.name}>{c.name} · {c.count} оп. <strong>{formatMoney(c.amountMinor)}</strong></div>)}{!entries.some(e=>e.direction===direction)&&<p className={styles.muted}>Нет записей</p>}</section>)}</div>;
}
export function FinanceTodaySummary({day}:{day:string}){
 const {data,error,ledger,status}=useFinance();
 if(status&&status!=='active')return <p>Финансы заблокированы.</p>;
 const t=ledger?(()=>{const q=stats({...ledger,receipts:{}},'day',day);return {income:q.income,expense:q.expense,balance:q.net};})():financeTotals(data.entries.filter(e=>e.date===day)),m=ledger?stats({...ledger,receipts:{}},'month',day):null,month=m?{balance:m.net}:financeTotals(financeMonth(data.entries,day.slice(0,7)));
 return <div className={styles.tile}><div className={styles.label}>Финансы за день</div><div className={styles.value}>{formatMoney(t.balance)}</div><p className={styles.muted}>Доходы {formatMoney(t.income)} · расходы {formatMoney(t.expense)}</p><p className={styles.muted}>Баланс месяца: {formatMoney(month.balance)}</p><Link to="/finance">Финансовый дневник</Link>{error&&<p role="alert">{error}</p>}</div>;
}
