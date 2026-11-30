import { NavLink, Navigate, Route, Routes } from 'react-router-dom';
import { routes } from './routes';
import styles from './App.module.css';

export function App() {
  return (
    <div className={styles.layout}>
      <aside className={styles.sidebar}>
        <strong>PersonalHub</strong>
        <nav aria-label="Разделы">
          {routes.map(({ path, label }) => (
            <NavLink key={path} to={path} end>{label}</NavLink>
          ))}
        </nav>
      </aside>
      <main className={styles.content}>
        <Routes>
          {routes.map(({ path, label }) => (
            <Route key={path} path={path} element={
              <section><h1>{label}</h1><p>Каркас новой версии. Модуль ещё не перенесён.</p></section>
            } />
          ))}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </div>
  );
}
