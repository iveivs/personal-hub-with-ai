import {useMutation,useQuery,useQueryClient} from '@tanstack/react-query';
import {remoteWorkspace} from '../data/remoteWorkspace';
import {toSnapshot,type WorkspaceData} from '../data/remoteContracts';
import {ApiError} from '../../../shared/api/client';

export const workspaceKey=['workspace','remote'] as const;
export type WorkspaceCommand<T=unknown>=()=>Promise<T>;
export function workspaceError(error:unknown):string{
 if(error instanceof ApiError){
  if(error.status===401)return 'Сессия истекла. Войди снова.';
  if(error.status===409)return 'Данные изменились на другом устройстве. Проверь обновлённую запись перед повторным сохранением.';
  if(error.status===400)return 'Проверь данные формы.';
  if(error.status===404)return 'Запись больше недоступна.';
 }
 return 'Не удалось подтвердить операцию на сервере. Проверь соединение и обнови данные перед повтором.';
}
export function useRemoteWorkspace(){
 return useQuery({
  queryKey:workspaceKey,queryFn:async({signal})=>{
   const data=await remoteWorkspace.load(signal);
   // Validate all associations before making the workspace visible.
   toSnapshot(data);
   return data;
  },
  retry:false,staleTime:15000,refetchOnWindowFocus:true,refetchOnReconnect:true
 });
}
export function useWorkspaceCommand(){
 const client=useQueryClient();
 return useMutation({
  scope:{id:'workspace-write'},
  retry:false,
  mutationFn:async(command:WorkspaceCommand)=>{
   // The command must capture the version that the user actually edited.
   // Do not silently substitute a newly loaded version.
   const data=client.getQueryData<WorkspaceData>(workspaceKey);
   if(!data)throw new ApiError(409,'workspace_unavailable');
   return command();
  },
  onSettled:async(_result,error)=>{
   if(error instanceof ApiError&&error.status===401){
    await client.cancelQueries();client.removeQueries({queryKey:workspaceKey});
    await client.invalidateQueries({queryKey:['session']});return;
   }
   await client.invalidateQueries({queryKey:workspaceKey});
  }
 });
}
