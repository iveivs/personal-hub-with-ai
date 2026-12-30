import { Link, NavLink, useLocation } from 'react-router-dom';
import { primarySections, sectionOf, taskRoutes, healthRoutes, type PrimarySection } from '../routes';
import { ShellIcon } from './ShellIcon';
import styles from './SectionNavigation.module.css';
import {useAddEntry} from './AddEntryContext';
import {Button} from '../../shared/ui/Button';
import {useTasks} from '../../features/gtd/model/TaskProvider';
import {selectInboxTasks} from '../../features/gtd/model/taskOperations';
export function PrimaryLinks({lastTask}:{lastTask:string}){
 const {pathname}=useLocation(),active=sectionOf(pathname);
 return <>{primarySections.map(({id,label,path})=>{
  const to=id==='tasks'?lastTask:path;
  return <Link key={id} to={to} data-section={id} data-active={active===id} aria-current={pathname===to?'page':active===id?'location':undefined}><ShellIcon name={id}/><span>{label}</span></Link>;
 })}</>;
}
const compactLabels:Record<string,string>={'/next':'Следующие','/tasks/calendar':'Календарные'};
export function SectionNavigation({section}:{section:PrimarySection}){
 const {pathname}=useLocation(),open=useAddEntry(),{tasks}=useTasks();
 const inboxCount=section==='tasks'?selectInboxTasks(tasks).length:0;
 if(section!=='tasks'&&section!=='health')return null;
 const module=pathname==='/sleep'?'sleep':pathname==='/nutrition'?'nutrition':pathname==='/sport'?'sport':null;
 const links=section==='tasks'?taskRoutes:healthRoutes;
 return <><nav className={styles.subnav} aria-label={section==='tasks'?'Списки задач':'Модули здоровья'}>{links.map(r=><NavLink end key={r.path} to={r.path} title={r.label}>{r.path==='/health'?'Обзор':compactLabels[r.path]??r.label}{r.path==='/inbox'&&inboxCount>0&&<span className={styles.count}> {inboxCount}</span>}</NavLink>)}</nav>{module&&<Button variant="ghost" className={styles.localAdd} onClick={()=>open(module)}>+ Запись сегодня</Button>}</>;
}
