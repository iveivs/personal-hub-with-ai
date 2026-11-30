import { Navigate, Route, Routes } from 'react-router-dom';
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
import { routes } from './routes';

export function App() {
  return <TaskProvider><SleepProvider><MetricsProvider><NutritionProvider><SportProvider>
    <AppLayout>
      <Routes>
        {routes.map(({ path, label, icon }) => (
          <Route key={path} path={path} element={
            path === '/' ? <TodayPage /> : path === '/inbox' ? <InboxPage /> : path === '/done' ? <DonePage />
              : path === '/sport' ? <SportPage />
              : path === '/nutrition' ? <NutritionPage />
              : path === '/sleep' ? <SleepPage />
              : path === '/review' ? <ReviewPage />
              : path === '/help' ? <HelpPage />
              : path === '/projects' ? <ProjectsPage />
              : path === '/next' ? <TaskStatusPage status="next" icon={icon} />
              : path === '/calendar' ? <TaskStatusPage status="calendar" icon={icon} />
              : path === '/waiting' ? <TaskStatusPage status="waiting" icon={icon} />
              : path === '/someday' ? <TaskStatusPage status="someday" icon={icon} />
              : path === '/reference' ? <TaskStatusPage status="reference" icon={icon} />
              : <ModulePlaceholder label={label} icon={icon} />
          } />
        ))}
        <Route path="/gtd" element={<Navigate to="/inbox" replace />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AppLayout>
  </SportProvider></NutritionProvider></MetricsProvider></SleepProvider></TaskProvider>;
}
