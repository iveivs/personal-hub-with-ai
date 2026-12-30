import type {ReactNode} from 'react';
import {PageHeading} from '../shared/ui/PageHeading';
import {Button} from '../shared/ui/Button';
import {localDate} from '../shared/lib/dates';
import {SleepSummary} from '../features/sleep/components/SleepSummary';
import {NutritionSummary} from '../features/nutrition/components/NutritionSummary';
import {SportSummary} from '../features/sport/components/SportSummary';
import {RemoteSleepProvider} from '../features/sleep/model/RemoteSleepProvider';
import {RemoteNutritionProvider} from '../features/nutrition/model/RemoteNutritionProvider';
import {RemoteSportProvider} from '../features/sport/model/RemoteSportProvider';
import {useAddEntry} from '../app/layout/AddEntryContext';
import {ShellIcon} from '../app/layout/ShellIcon';
import styles from './HealthPage.module.css';
function HealthCard({kind,label,children}:{kind:'sleep'|'nutrition'|'sport';label:string;children:ReactNode}){
 const open=useAddEntry();
 return <section className={styles.card}><header><span className={styles.icon}><ShellIcon name={kind}/></span><h2>{label}</h2></header>
  {children}
  <Button className={styles.action} variant="ghost" onClick={()=>open(kind)}><ShellIcon name="plus"/> {kind==='sleep'?'Записать сон':kind==='nutrition'?'Записать питание':'Записать активность'}</Button>
 </section>;
}
export function HealthPage({server}:{server:boolean}){
 const day=localDate();
 return <section><PageHeading title="Здоровье" description="Сегодня"/>
 <div className={styles.grid}>
  <HealthCard kind="sleep" label="Сон">{server?<RemoteSleepProvider><SleepSummary day={day} className={styles.summary}/></RemoteSleepProvider>:<SleepSummary day={day} className={styles.summary}/>}</HealthCard>
  <HealthCard kind="nutrition" label="Питание">{server?<RemoteNutritionProvider><NutritionSummary day={day} className={styles.summary}/></RemoteNutritionProvider>:<NutritionSummary day={day} className={styles.summary}/>}</HealthCard>
  <HealthCard kind="sport" label="Спорт">{server?<RemoteSportProvider><SportSummary day={day} className={styles.summary}/></RemoteSportProvider>:<SportSummary day={day} className={styles.summary}/>}</HealthCard>
 </div></section>;
}
