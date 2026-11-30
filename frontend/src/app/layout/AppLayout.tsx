import type { ReactNode } from 'react';
import { Sidebar } from './Sidebar';
import { QuickCapture } from '../../features/gtd/components/QuickCapture';
import styles from './AppLayout.module.css';

export function AppLayout({ children }: { children: ReactNode }) {
  return <div className={styles.app}>
    <Sidebar />
    <main className={styles.main} id="main-content">
      <QuickCapture />
      {children}
    </main>
  </div>;
}
