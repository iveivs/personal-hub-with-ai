import type { ReactNode } from 'react';
import styles from './EmptyState.module.css';

export function EmptyState({ icon, children }: { icon?: string; children: ReactNode }) {
  return <div className={styles.empty}>{icon && <span className={styles.icon} aria-hidden="true">{icon}</span>}{children}</div>;
}
