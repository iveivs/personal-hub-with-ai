import type {ReactNode} from 'react';
import {useSession,useLogout} from '../model/useSession';
import {Button} from '../../../shared/ui/Button';
import styles from './SessionGate.module.css';

export function SessionGate({children}:{children:ReactNode}){
 const session=useSession();
 const signOut=useLogout();
 // Fail closed on network errors and expired sessions; never mount a preview data provider here.
 if(session.isPending)return <main className={styles.screen}><p role="status">Проверяем сессию…</p></main>;
 if(session.isError)return <main className={styles.screen}><h1>Не удалось проверить вход</h1><p>Проверь подключение. Личные данные не отображаются до подтверждения сессии.</p><Button onClick={()=>void session.refetch()}>Повторить</Button></main>;
 if(!session.data||session.data.expiresAt<=Date.now())return <main className={styles.screen}><h1>PersonalHub</h1><p>Войди, чтобы открыть личное пространство.</p><a className={styles.login} href="/auth/github">Войти через GitHub</a></main>;
 return <>
  <div className={styles.account}><Button disabled={signOut.isPending} onClick={()=>signOut.mutate()}>{signOut.isPending?'Выходим…':'Выйти'}</Button>{signOut.isError&&<span role="alert">Не удалось завершить сессию. Повтори попытку.</span>}</div>
  {children}
 </>;
}
