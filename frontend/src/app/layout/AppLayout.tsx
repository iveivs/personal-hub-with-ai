import type { ReactNode } from 'react';
import { Sidebar } from './Sidebar';
import { QuickCapturePreview } from './QuickCapturePreview';
import styles from './AppLayout.module.css';

export function AppLayout({ children }: { children: ReactNode }) {
  return (
    <div className={styles.app}>
      <Sidebar />
      <main className={styles.main} id="main-content">
        <QuickCapturePreview />
        {children}
      </main>
    </div>
  );
}
