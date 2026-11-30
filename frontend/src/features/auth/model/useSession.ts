import {useQuery,useMutation,useQueryClient} from '@tanstack/react-query';
import {fetchSession,logout} from '../data/session';
export const sessionKey=['session'] as const;
export function useSession(){
 return useQuery({queryKey:sessionKey,queryFn:({signal})=>fetchSession(signal),retry:false,staleTime:15000,refetchOnWindowFocus:true,refetchOnReconnect:true,refetchInterval:60000});
}
export function useLogout(){
 const client=useQueryClient();
 return useMutation({mutationFn:logout,retry:false,onSuccess:async()=>{
  await client.cancelQueries();client.clear();client.setQueryData(sessionKey,null);
 }});
}
