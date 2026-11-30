import { Navigate, Route, Routes } from 'react-router-dom';
import { AppLayout } from './layout/AppLayout';
import { ModulePlaceholder } from '../pages/ModulePlaceholder';
import { InboxPage } from '../pages/InboxPage';
import { DonePage } from '../pages/DonePage';
import { TaskProvider } from '../features/gtd/model/TaskProvider';
import { routes } from './routes';

export function App() {
  return <TaskProvider>
    <AppLayout>
      <Routes>
        {routes.map(({ path, label, icon }) => (
          <Route key={path} path={path} element={
            path === '/inbox' ? <InboxPage /> : path === '/done' ? <DonePage /> : <ModulePlaceholder label={label} icon={icon} />
          } />
        ))}
        <Route path="/gtd" element={<Navigate to="/inbox" replace />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AppLayout>
  </TaskProvider>;
}
