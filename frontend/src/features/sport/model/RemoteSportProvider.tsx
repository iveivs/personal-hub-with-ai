import {useRef,useState,useEffect,type ReactNode} from 'react';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {Context} from './SportProvider';
import {remoteWorkouts,exerciseMeta} from '../data/remoteWorkouts';
import {useRemoteDiary,diaryError} from '../../../shared/api/useRemoteDiary';
import {ApiError} from '../../../shared/api/client';
import {RemoteDiaryBoundary} from '../../../shared/ui/RemoteDiaryBoundary';
import type {ExerciseAction} from './workouts';
export function RemoteSportProvider({children}:{children:ReactNode}){
 const remote=useRemoteDiary('workouts',remoteWorkouts),client=useQueryClient(),key=['workspace','exercise-meta'] as const;
 const meta=useQuery({queryKey:key,queryFn:({signal})=>exerciseMeta.load(signal),retry:false,networkMode:'always',staleTime:15000});
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),active=useRef(false);
 useEffect(()=>{if(meta.error instanceof ApiError&&meta.error.status===401)client.setQueryData(['session'],null);},[meta.error,client]);
 async function changeExercise(a:ExerciseAction){if(active.current||meta.isError||!meta.data)return false;active.current=true;setBusy(true);setError('');try{await exerciseMeta.change(a);await client.invalidateQueries({queryKey:key});return true;}catch(e){setError(diaryError(e));if(e instanceof ApiError&&e.status===401)client.setQueryData(['session'],null);else await client.invalidateQueries({queryKey:key});return false;}finally{active.current=false;setBusy(false);}}
 const state=remote.state&&meta.data?{...remote.state,data:{...remote.state.data,...meta.data},error:remote.error||error,changeExercise}:null;
 return <RemoteDiaryBoundary label="спорт" {...remote} loading={remote.loading||meta.isPending} blocked={remote.blocked||busy||meta.isError} failed={remote.failed||meta.isError} expired={remote.expired||meta.error instanceof ApiError&&meta.error.status===401} error={remote.error||(meta.isError?diaryError(meta.error):error)} retry={()=>{remote.retry();void meta.refetch();}}>{state&&<Context.Provider value={state}>{children}</Context.Provider>}</RemoteDiaryBoundary>;
}
