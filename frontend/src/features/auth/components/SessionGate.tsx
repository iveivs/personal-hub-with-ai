import {createContext,useContext,useEffect,useState,type ReactNode} from 'react';
import {useIsMutating,useQueryClient} from '@tanstack/react-query';
import {useSession,useLogout} from '../model/useSession';
import {Button} from '../../../shared/ui/Button';
import styles from './SessionGate.module.css';

const AccountContext = createContext<ReactNode>(null);
export function AccountActions(){return <>{useContext(AccountContext)}</>;}

export function SessionGate({children}:{children:ReactNode}){
 const session=useSession();
 const signOut=useLogout(),client=useQueryClient();
 const [now,setNow]=useState(Date.now);
 useEffect(()=>{const timer=window.setInterval(()=>setNow(Date.now()),1000);return ()=>window.clearInterval(timer);},[]);
 const writes=useIsMutating({mutationKey:['workspace','write']});
 const expired=!!session.data&&session.data.expiresAt<=now;
 useEffect(()=>{if(session.isError||session.data===null||expired){void client.cancelQueries({queryKey:['workspace']});client.removeQueries({queryKey:['workspace']});}},[session.isError,session.data,expired,client]);
 // Fail closed on network errors and expired sessions; never mount a preview data provider here.
 if(session.isPending)return <main className={styles.screen}><p role="status">Проверяем сессию…</p></main>;
 if(session.isError)return <main className={styles.screen}><h1>Не удалось проверить вход</h1><p>Проверь подключение. Личные данные не отображаются до подтверждения сессии.</p><Button onClick={()=>void session.refetch()}>Повторить</Button></main>;
 if(!session.data||expired)return <main className={styles.screen}><h1>PersonalHub</h1><p>Войди, чтобы открыть личное пространство.</p><a className={styles.login} href="/auth/github">Войти через GitHub</a></main>;
 const actions = <><Button disabled={signOut.isPending||writes>0} onClick={()=>signOut.mutate()}>{signOut.isPending?'Выходим…':'Выйти'}</Button>{signOut.isError&&<span role="alert">Не удалось завершить сессию. Повтори попытку.</span>}</>;
 return <AccountContext.Provider value={actions}><div className={styles.account}>{actions}</div>{children}</AccountContext.Provider>;
}
