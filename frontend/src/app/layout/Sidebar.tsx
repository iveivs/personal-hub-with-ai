import { NavLink } from 'react-router-dom';
import { routeGroups } from '../routes';
import { ThemeSwitcher } from '../../shared/theme/ThemeSwitcher';
import styles from './Sidebar.module.css';
import { useTasks } from '../../features/gtd/model/TaskProvider';
import { selectInboxTasks } from '../../features/gtd/model/taskOperations';

export function Sidebar() {
  const { tasks } = useTasks();
  const inboxCount = selectInboxTasks(tasks).length;

  return (
    <aside className={styles.side}>
      <div className={styles.brand}><span aria-hidden="true">🧠</span> Personal Hub <small>личная система</small></div>
      <nav className={styles.nav} aria-label="Разделы">
        {routeGroups.map((group, index) => (
          <div className={styles.group} key={group.id}>
            {index > 0 && <div className={styles.separator} aria-hidden="true" />}
            {group.routes.map(({ path, label, icon }) => (
              <NavLink key={path} to={path} end className={styles.link}>
                <span className={styles.icon} aria-hidden="true">{icon}</span>
                <span className={styles.label}>{label}</span>
                {path === '/inbox' && inboxCount > 0 && <span className={styles.count}>{inboxCount}</span>}
              </NavLink>
            ))}
          </div>
        ))}
      </nav>
      <div className={styles.theme}><ThemeSwitcher /></div>
    </aside>
  );
}
