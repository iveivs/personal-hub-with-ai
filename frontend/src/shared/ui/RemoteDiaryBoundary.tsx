import type {ReactNode} from 'react';
import {Button} from './Button';
import styles from './Diary.module.css';
export function RemoteDiaryBoundary({label,loading,blocked,expired,failed,error,retry,children}:{label:string;loading:boolean;blocked:boolean;expired:boolean;failed:boolean;error:string;retry:()=>void;children:ReactNode}){
 if(expired)return null;
 return <div className={styles.remote}>
  {loading&&<p role="status">Загружаем: {label}…</p>}
  {failed&&<div role="alert" className={styles.error}>{error} <Button size="sm" onClick={retry}>Повторить</Button></div>}
  {children&&<fieldset className={styles.remoteFields} disabled={blocked}>{children}</fieldset>}
  {blocked&&!failed&&!loading&&<p role="status" className={styles.muted}>Сохраняем на сервере…</p>}
 </div>;
}
