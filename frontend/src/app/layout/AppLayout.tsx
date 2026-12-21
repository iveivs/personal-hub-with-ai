import { useState, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { QuickCapture } from '../../features/gtd/components/QuickCapture';
import { UrgentBar } from '../../features/gtd/components/UrgentBar';
import { MobileNavigation, MobileSheet } from './MobileNavigation';
import { BuildVersion } from './BuildVersion';
import styles from './AppLayout.module.css';

export function AppLayout({ children, server = false }: { children: ReactNode; server?: boolean }) {
  const [sheet, setSheet] = useState<'add' | 'tasks' | 'more' | null>(null);
  const { pathname } = useLocation();
  return <div className={styles.app}>
    <Sidebar />
    <main className={`${styles.main} ${pathname === '/calendar' ? styles.wide : ''}`} id="main-content">
      <div className={styles.desktopCapture}><QuickCapture /></div>
      <UrgentBar />
      {children}
      <BuildVersion />
    </main>
    <MobileNavigation open={setSheet} />
    {sheet && <MobileSheet kind={sheet} server={server} close={() => setSheet(null)} />}
  </div>;
}
