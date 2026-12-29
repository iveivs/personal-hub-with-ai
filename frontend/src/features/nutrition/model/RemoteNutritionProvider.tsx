import {useRef,useState,useEffect,type ReactNode} from 'react';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {Context} from './NutritionProvider';
import {remoteMeals,nutritionMeta} from '../data/remoteMeals';
import {useRemoteDiary,diaryError} from '../../../shared/api/useRemoteDiary';
import {ApiError} from '../../../shared/api/client';
import {RemoteDiaryBoundary} from '../../../shared/ui/RemoteDiaryBoundary';
import type {MetaAction} from './nutrition';
export function RemoteNutritionProvider({children}:{children:ReactNode}){
 const remote=useRemoteDiary('meals',remoteMeals),client=useQueryClient(),key=['workspace','nutrition-meta'] as const;
 const meta=useQuery({queryKey:key,queryFn:({signal})=>nutritionMeta.load(signal),retry:false,networkMode:'always',staleTime:15000});
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),active=useRef(false);
 useEffect(()=>{if(meta.error instanceof ApiError&&meta.error.status===401)client.setQueryData(['session'],null);},[meta.error,client]);
 async function changeMeta(a:MetaAction){if(active.current||meta.isError||!meta.data)return false;active.current=true;setBusy(true);setError('');try{await nutritionMeta.change(a);await client.invalidateQueries({queryKey:key});return true;}catch(e){setError(diaryError(e));if(e instanceof ApiError&&e.status===401)client.setQueryData(['session'],null);else await client.invalidateQueries({queryKey:key});return false;}finally{active.current=false;setBusy(false);}}
 const state=remote.state&&meta.data?{...remote.state,data:{...remote.state.data,...meta.data},error:remote.error||error,changeMeta}:null;
 return <RemoteDiaryBoundary label="питание" {...remote} loading={remote.loading||meta.isPending} blocked={remote.blocked||busy||meta.isError} failed={remote.failed||meta.isError} expired={remote.expired||meta.error instanceof ApiError&&meta.error.status===401} error={remote.error||(meta.isError?diaryError(meta.error):error)} retry={()=>{remote.retry();void meta.refetch();}}>{state&&<Context.Provider value={state}>{children}</Context.Provider>}</RemoteDiaryBoundary>;
}
