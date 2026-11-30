import {useEffect,useRef,useState,type ReactNode} from 'react';
import {useQueryClient} from '@tanstack/react-query';
import {TaskContext} from './TaskProvider';
import {createRemoteActions} from './remoteActions';
import {useRemoteWorkspace,useWorkspaceCommand,workspaceError,type WorkspaceCommand,workspaceKey} from './useRemoteWorkspace';
import {ApiError} from '../../../shared/api/client';
import {Button} from '../../../shared/ui/Button';
import styles from './RemoteTaskProvider.module.css';

export function RemoteTaskProvider({children}:{children:ReactNode}){
 const query=useRemoteWorkspace(),mutation=useWorkspaceCommand(),client=useQueryClient();
 const active=useRef(false);
 const [busy,setBusy]=useState(false),[error,setError]=useState<string|null>(null);
 useEffect(()=>{
  if(query.error instanceof ApiError&&query.error.status===401){
   client.setQueryData(['session'],null);client.removeQueries({queryKey:workspaceKey});
  }
 },[query.error,client]);
 async function run<T>(command:WorkspaceCommand<T>):Promise<T|null>{
  if(active.current||query.isError||!query.data)return null;
  active.current=true;setBusy(true);setError(null);
  try{return await mutation.mutateAsync(command) as T;}
  catch(e){setError(workspaceError(e));return null;}
  finally{active.current=false;setBusy(false);}
 }
 if(!query.data)return <main className={styles.state}>
  <p role={query.isError?'alert':'status'}>{query.isError?workspaceError(query.error):'Загружаем задачи и проекты…'}</p>
  {query.isError&&<Button onClick={()=>void query.refetch()}>Повторить</Button>}
 </main>;
 if(query.error instanceof ApiError&&query.error.status===401)return null;
 const message=query.isError?workspaceError(query.error):error;
 const actions=createRemoteActions(query.data,run,message,busy||query.isError);
 return <TaskContext.Provider value={actions}>
  <div className={styles.status} aria-live="polite">
   {busy&&'Сохраняем на сервере…'}
   {query.isError&&<Button size="sm" onClick={()=>void query.refetch()}>Обновить данные</Button>}
  </div>
  <fieldset className={styles.controls} disabled={busy||query.isError}>{children}</fieldset>
 </TaskContext.Provider>;
}
