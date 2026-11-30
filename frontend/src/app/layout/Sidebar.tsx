import { useEffect, useRef } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { routeGroups } from '../routes';
import { ThemeSwitcher } from '../../shared/theme/ThemeSwitcher';
import styles from './Sidebar.module.css';
import { useTasks } from '../../features/gtd/model/TaskProvider';
import { selectInboxTasks } from '../../features/gtd/model/taskOperations';

export function Sidebar() {
  const { tasks } = useTasks();
  const inboxCount = selectInboxTasks(tasks).length;
  const navRef = useRef<HTMLElement>(null);
  const { pathname } = useLocation();

  useEffect(() => {
    const nav = navRef.current;
    const active = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!nav || !active) return;

    const revealActiveLink = () => {
      if (nav.scrollWidth <= nav.clientWidth) return;
      const linkBounds = active.getBoundingClientRect();
      const navBounds = nav.getBoundingClientRect();
      if (linkBounds.left < navBounds.left || linkBounds.right > navBounds.right) {
        nav.scrollLeft += linkBounds.left - navBounds.left - (nav.clientWidth - active.offsetWidth) / 2;
      }
    };
    revealActiveLink();
    const observer = new ResizeObserver(revealActiveLink);
    observer.observe(nav);
    return () => observer.disconnect();
  }, [pathname]);

  return (
    <aside className={styles.side}>
      <div className={styles.brand}><span aria-hidden="true">🧠</span> Personal Hub <small>личная система</small></div>
      <nav ref={navRef} className={styles.nav} aria-label="Разделы">
        {routeGroups.map((group, index) => (
          <div className={styles.group} key={group.id}>
            {index > 0 && <div className={styles.separator} aria-hidden="true" />}
            {group.routes.map(({ path, label, icon }) => (
              <NavLink key={path} to={path} end className={styles.link}>
                <span className={styles.icon} aria-hidden="true">{icon}</span>
                {label}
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
