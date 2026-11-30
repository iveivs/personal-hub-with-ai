import {RemoteFinanceProvider} from '../features/finance/model/RemoteFinanceProvider';
import {FinanceTodaySummary} from '../features/finance/components/FinanceSummary';
import {localDate} from '../shared/lib/dates';
import {RemoteSleepProvider} from '../features/sleep/model/RemoteSleepProvider';
import {RemoteNutritionProvider} from '../features/nutrition/model/RemoteNutritionProvider';
import {RemoteSportProvider} from '../features/sport/model/RemoteSportProvider';
import {RemoteMetricsProvider} from '../features/metrics/model/RemoteMetricsProvider';
import {SleepSummary} from '../features/sleep/components/SleepSummary';
import {NutritionSummary} from '../features/nutrition/components/NutritionSummary';
import {SportSummary} from '../features/sport/components/SportSummary';
import {DailyCheckIn} from '../features/metrics/components/DailyCheckIn';
import styles from '../shared/ui/Diary.module.css';
export function ServerTodayDiaries(){
 const day=localDate();
 return <><div className={styles.tiles}>
  <RemoteSleepProvider><SleepSummary day={day}/></RemoteSleepProvider>
  <RemoteNutritionProvider><NutritionSummary day={day}/></RemoteNutritionProvider>
  <RemoteSportProvider><SportSummary day={day}/></RemoteSportProvider>
  <RemoteFinanceProvider><FinanceTodaySummary day={day}/></RemoteFinanceProvider>
 </div><RemoteMetricsProvider key={day} day={day}><DailyCheckIn day={day}/></RemoteMetricsProvider></>;
}
