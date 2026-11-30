import type { ReactNode } from 'react';
import styles from './PageHeading.module.css';

export function PageHeading({ title, icon, description }: { title: string; icon?: string; description?: ReactNode }) {
  return <header><h1 className={styles.heading}>{icon && <span aria-hidden="true">{icon}</span>}{title}</h1>{description && <p className={styles.description}>{description}</p>}</header>;
}
