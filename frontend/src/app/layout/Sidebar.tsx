import { NavLink } from 'react-router-dom';
import { routeGroups } from '../routes';
import { ThemeSwitcher } from '../../shared/theme/ThemeSwitcher';
import styles from './Sidebar.module.css';

export function Sidebar() {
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
                {label}
              </NavLink>
            ))}
          </div>
        ))}
      </nav>
      <div className={styles.theme}><ThemeSwitcher /></div>
    </aside>
  );
}
