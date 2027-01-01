import { PrimaryLinks } from './SectionNavigation';
import { ShellIcon } from './ShellIcon';
import styles from './Sidebar.module.css';
export function Brand(){return <div className={styles.brand}><span className={styles.mark}><ShellIcon name="logo"/></span><span>PersonalHub</span></div>;}
export function Sidebar({lastTask,open}:{lastTask:string;open:()=>void}){
 return <aside className={styles.side}>
  <Brand/>
  <nav className={styles.nav} aria-label="Разделы"><PrimaryLinks lastTask={lastTask}/></nav>
  <button type="button" className={styles.add} onClick={open} aria-label="Добавить запись"><ShellIcon name="plus"/><span>Добавить</span></button>
 </aside>;
}
