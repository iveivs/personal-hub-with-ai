import {NotesPage} from '../pages/NotesPage';
import {GtdSummaryPage} from '../pages/GtdSummaryPage';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AppLayout } from './layout/AppLayout';
import { ModulePlaceholder } from '../pages/ModulePlaceholder';
import { InboxPage } from '../pages/InboxPage';
import { TodayPage } from '../pages/TodayPage';
import { TaskStatusPage } from '../pages/TaskStatusPage';
import { ProjectsPage } from '../pages/ProjectsPage';
import { ReviewPage } from '../pages/ReviewPage';
import { HelpPage } from '../pages/HelpPage';
import { SleepPage } from '../pages/SleepPage';
import { SleepProvider } from '../features/sleep/model/SleepProvider';
import { MetricsProvider } from '../features/metrics/model/MetricsProvider';
import { NutritionPage } from '../pages/NutritionPage';
import { NutritionProvider } from '../features/nutrition/model/NutritionProvider';
import { SportPage } from '../pages/SportPage';
import { SportProvider } from '../features/sport/model/SportProvider';
import { DonePage } from '../pages/DonePage';
import { TaskProvider } from '../features/gtd/model/TaskProvider';
import { RemoteTaskProvider } from '../features/gtd/model/RemoteTaskProvider';
import { SessionGate } from '../features/auth/components/SessionGate';
import { RemoteNutritionProvider } from '../features/nutrition/model/RemoteNutritionProvider';
import { RemoteSleepProvider } from '../features/sleep/model/RemoteSleepProvider';
import { RemoteSportProvider } from '../features/sport/model/RemoteSportProvider';
import { ServerTodayDiaries } from './ServerTodayDiaries';
import {FinancePage} from '../pages/FinancePage';
import {FinanceProvider} from '../features/finance/model/FinanceProvider';
import {RemoteFinanceProvider} from '../features/finance/model/RemoteFinanceProvider';
import { PreviewCalendarProvider, RemoteCalendarProvider } from '../features/calendar/CalendarProvider';
import { CalendarPage } from '../pages/CalendarPage';
import { routes } from './routes';
import { HealthPage } from '../pages/HealthPage';
import { MorePage } from '../pages/MorePage';

function AppRoutes({server=false}:{server?:boolean}) {
  const {search}=useLocation();
  return <AppLayout server={server}>
      <Routes>
        {routes.map(({ path, label, icon }) => (
          <Route key={path} path={path} element={
            path === '/today' ? <TodayPage diaries={server?<ServerTodayDiaries/>:undefined}/> : path === '/inbox' ? <InboxPage /> : path === '/done' ? <DonePage />
              : path === '/health' ? <HealthPage server={server}/> : path === '/more' ? <MorePage server={server}/> : path === '/finance' ? server ? <RemoteFinanceProvider><FinancePage/></RemoteFinanceProvider> : <FinancePage/>
              : path === '/sport' ? server ? <RemoteSportProvider><SportPage/></RemoteSportProvider> : <SportPage />
              : path === '/nutrition' ? server ? <RemoteNutritionProvider><NutritionPage/></RemoteNutritionProvider> : <NutritionPage />
              : path === '/sleep' ? server ? <RemoteSleepProvider><SleepPage/></RemoteSleepProvider> : <SleepPage />
              : path === '/review' ? <ReviewPage />
              : path === '/help' ? <HelpPage />
              : path === '/notes' ? <NotesPage /> : path === '/gtd-summary' ? <GtdSummaryPage />
              : path === '/projects' ? <ProjectsPage />
              : path === '/next' ? <TaskStatusPage status="next" icon={icon} />
              : path === '/calendar' ? <CalendarPage />
              : path === '/tasks/calendar' ? <TaskStatusPage status="calendar" icon={icon} />
              : path === '/waiting' ? <TaskStatusPage status="waiting" icon={icon} />
              : path === '/someday' ? <TaskStatusPage status="someday" icon={icon} />
              : path === '/reference' ? <TaskStatusPage status="reference" icon={icon} />
              : <ModulePlaceholder label={label} icon={icon} server={server}/>
          } />
        ))}
        <Route path="/" element={<Navigate to={{pathname:"/calendar",search}} replace />} />
        <Route path="/gtd" element={<Navigate to="/inbox" replace />} />
        <Route path="*" element={<Navigate to="/calendar" replace />} />
      </Routes>
    </AppLayout>;
}

export function App() {
  return <TaskProvider><SleepProvider><MetricsProvider><NutritionProvider><SportProvider><FinanceProvider><PreviewCalendarProvider><AppRoutes/></PreviewCalendarProvider></FinanceProvider></SportProvider></NutritionProvider></MetricsProvider></SleepProvider></TaskProvider>;
}
export function ServerApp(){return <SessionGate><RemoteTaskProvider><RemoteCalendarProvider><AppRoutes server/></RemoteCalendarProvider></RemoteTaskProvider></SessionGate>;}
