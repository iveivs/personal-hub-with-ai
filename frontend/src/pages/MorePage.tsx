import {Link} from 'react-router-dom';
import {PageHeading} from '../shared/ui/PageHeading';
import {Panel} from '../shared/ui/Primitives';
import {AccountActions} from '../features/auth/components/SessionGate';
import {moreRoutes} from '../app/routes';
import {ShellIcon} from '../app/layout/ShellIcon';
import styles from './MorePage.module.css';
export function MorePage({server}:{server:boolean}){
 return <section><PageHeading title="Ещё"/><Panel>
  <nav className={styles.links} aria-label="Другие разделы">{moreRoutes.map(r=><Link key={r.path} to={r.path}><span>{r.label}</span><ShellIcon name="right"/></Link>)}</nav>
 </Panel>{server&&<Panel className={styles.account}><h2>Учётная запись</h2><AccountActions/></Panel>}</section>;
}
