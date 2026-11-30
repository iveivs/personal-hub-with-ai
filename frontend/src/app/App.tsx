import { Navigate, Route, Routes } from 'react-router-dom';
import { AppLayout } from './layout/AppLayout';
import { ModulePlaceholder } from '../pages/ModulePlaceholder';
import { routes } from './routes';

export function App() {
  return (
    <AppLayout>
      <Routes>
        {routes.map(({ path, label, icon }) => (
          <Route key={path} path={path} element={<ModulePlaceholder label={label} icon={icon} />} />
        ))}
        <Route path="/gtd" element={<Navigate to="/inbox" replace />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AppLayout>
  );
}
