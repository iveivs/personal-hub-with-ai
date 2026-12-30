import { useEffect, useState, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { Sidebar, Brand } from './Sidebar';
import { QuickCapture } from '../../features/gtd/components/QuickCapture';
import { UrgentBar } from '../../features/gtd/components/UrgentBar';
import { MobileNavigation, MobileSheet } from './MobileNavigation';
import { BuildVersion } from './BuildVersion';
import { ThemeSwitcher } from '../../shared/theme/ThemeSwitcher';
import { isTaskPath, sectionOf, taskHome } from '../routes';
import { SectionNavigation } from './SectionNavigation';
import { AddEntryContext, type AddKind } from './AddEntryContext';
import styles from './AppLayout.module.css';

export function AppLayout({ children, server = false }: { children: ReactNode; server?: boolean }) {
  const [sheet, setSheet] = useState<{kind?:AddKind}|null>(null);
  const { pathname } = useLocation();
  const [lastTask,setLastTask]=useState('/inbox');
  useEffect(()=>{if(isTaskPath(pathname))setLastTask(pathname);},[pathname]);
  const section=sectionOf(pathname), taskPath=taskHome(isTaskPath(pathname)?pathname:lastTask);
  const open=(kind?:AddKind)=>setSheet({kind});
  useEffect(()=>{
    function capture(e:KeyboardEvent){
      if(e.key.toLowerCase()!=='n'||e.ctrlKey||e.altKey||e.metaKey||e.shiftKey||e.repeat||document.querySelector('dialog[open]'))return;
      if(e.target instanceof HTMLElement&&(e.target.isContentEditable||e.target.closest('input, textarea, select, button, [role="dialog"]')))return;
      const input=document.querySelector<HTMLInputElement>('main input[aria-label="Быстрый ввод во Входящие"]');
      if(input?.getClientRects().length)return;
      e.preventDefault();setSheet({kind:'task'});
    }
    window.addEventListener('keydown',capture);return ()=>window.removeEventListener('keydown',capture);
  },[]);
  return <AddEntryContext.Provider value={open}><div className={styles.app}>
    <Sidebar lastTask={taskPath} open={()=>open()}/>
    <div className={styles.workspace}>
      <header className={styles.topbar}><Brand/><ThemeSwitcher/></header>
      <main className={`${styles.main} ${pathname === '/calendar' ? styles.wide : ''}`} id="main-content">
        <SectionNavigation section={section}/>
        {section==='tasks'&&<div className={styles.desktopCapture}><QuickCapture /></div>}
        <UrgentBar />
        {children}
        <BuildVersion />
      </main>
    </div>
    <MobileNavigation lastTask={taskPath} open={()=>open()}/>
    {sheet&&<MobileSheet initial={sheet.kind} server={server} close={()=>setSheet(null)}/>}
  </div></AddEntryContext.Provider>;
}
