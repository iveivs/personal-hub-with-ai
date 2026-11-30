import {useEffect,useRef,useState,type ReactNode} from 'react';
import {useQuery,useMutation,useQueryClient} from '@tanstack/react-query';
import {fetchMetric,patchMetric} from '../data/remoteMetrics';
import {Context} from './MetricsProvider';
import type {DailyMetric} from './metrics';
import {ApiError} from '../../../shared/api/client';
import {diaryError} from '../../../shared/api/useRemoteDiary';
import {RemoteDiaryBoundary} from '../../../shared/ui/RemoteDiaryBoundary';
export function RemoteMetricsProvider({day,children}:{day:string;children:ReactNode}){
 const client=useQueryClient(),key=['workspace','metrics',day] as const;
 const query=useQuery({queryKey:key,queryFn:({signal})=>fetchMetric(day,signal),retry:false,networkMode:'always',staleTime:15000});
 const mutation=useMutation({mutationKey:['workspace','write'],networkMode:'always',retry:false,mutationFn:({version,changes}:{version:number|null;changes:Partial<DailyMetric>})=>patchMetric(day,version,changes),onSettled:async(_v,e)=>{
  if(e instanceof ApiError&&e.status===401){client.setQueryData(['session'],null);return;}
  if(client.getQueryData(['session'])!==null)await client.invalidateQueries({queryKey:key});
 }});
 const active=useRef(false),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const expired=query.error instanceof ApiError&&query.error.status===401;
 useEffect(()=>{if(expired)client.setQueryData(['session'],null);},[expired,client]);
 async function patch(target:string,changes:Partial<DailyMetric>){
  if(target!==day||active.current||query.isError||!query.data)return false;
  active.current=true;setBusy(true);setError('');
  try{await mutation.mutateAsync({version:query.data.version,changes});return true;}
  catch(e){setError(diaryError(e));return false;}
  finally{active.current=false;setBusy(false);}
 }
 return <RemoteDiaryBoundary label="самочувствие" loading={query.isPending} blocked={busy||query.isError} expired={expired} failed={query.isError} error={query.isError?diaryError(query.error):error} retry={()=>void query.refetch()}>
 {query.data&&<Context.Provider value={{data:{[day]:query.data.data},error,patch}}>{children}</Context.Provider>}</RemoteDiaryBoundary>;
}
