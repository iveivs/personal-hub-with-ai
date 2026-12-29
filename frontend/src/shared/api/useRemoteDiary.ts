import {useEffect,useRef,useState} from 'react';
import {useMutation,useQuery,useQueryClient} from '@tanstack/react-query';
import {ApiError} from './client';
import {diaryData,type DiaryApi,type DiaryKind,type DiaryData,type Identified} from './diary';
export interface DiaryActions<E extends Identified,D>{
 data:DiaryData<E>;error:string;
 getVersion(id:string):number|undefined;
 save(draft:D,id?:string,expectedVersion?:number):boolean|Promise<boolean>;
 remove(id:string):boolean|Promise<boolean>;
 restore(id:string):boolean|Promise<boolean>;
}
export function diaryError(e:unknown){
 if(e instanceof ApiError){
  if(e.code==='sleep_duplicate')return 'Совпадающая запись уже есть. Проверь историю сна.';
  if(e.code==='sleep_overlap')return 'Этот отрезок пересекается с другой записью сна.';
  if(e.code==='timezone_changed')return 'Время этой записи относится к другому часовому поясу. Можно изменить заметку и оценку; для изменения времени вернись к исходному часовому поясу.';
  if(e.status===401)return 'Сессия истекла. Войди снова.';
  if(e.status===409)return 'Данные изменились на другом устройстве. Скопируй черновик, закрой форму и открой обновлённую запись.';
  if(e.status===400)return 'Проверь данные формы.';
  if(e.status===404)return 'Запись больше недоступна.';
 }
 return 'Не удалось подтвердить операцию на сервере. Проверь соединение и обнови данные.';
}
export function useRemoteDiary<E extends Identified,D>(kind:DiaryKind,api:DiaryApi<E,D>){
 const client=useQueryClient(),key=['workspace','diary',kind] as const;
 const query=useQuery({queryKey:key,queryFn:({signal})=>api.load(signal),retry:false,networkMode:'always',staleTime:15000,refetchOnWindowFocus:true,refetchOnReconnect:true});
 const active=useRef(false);
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 const mutation=useMutation({mutationKey:['workspace','write'],scope:{id:'diary-'+kind},networkMode:'always',retry:false,mutationFn:(command:()=>Promise<unknown>)=>command(),onSettled:async(_value,e)=>{
  if(e instanceof ApiError&&e.status===401){client.setQueryData(['session'],null);return;}
  if(client.getQueryData(['session'])!==null)await client.invalidateQueries({queryKey:key});
 }});
 useEffect(()=>{if(query.error instanceof ApiError&&query.error.status===401)client.setQueryData(['session'],null);},[query.error,client]);
 async function run(command:()=>Promise<unknown>){
  if(active.current||query.isError||!query.data)return false;
  active.current=true;setBusy(true);setError('');
  try{await mutation.mutateAsync(command);return true;}
  catch(e){setError(diaryError(e));return false;}
  finally{active.current=false;setBusy(false);}
 }
 const snapshot=query.data;
 const find=(id:string,trash=false)=>{
  const row=(trash?snapshot?.trash:snapshot?.entries)?.find(r=>r.entry.id===id);
  if(!row)throw new ApiError(404,'not_found');return row;
 };
 const state:DiaryActions<E,D>|null=snapshot?{
  data:diaryData(snapshot),error:query.isError?diaryError(query.error):error,
  getVersion:id=>snapshot.entries.find(r=>r.entry.id===id)?.version,
  save:(draft,id,expectedVersion)=>run(()=>{
   const row=id?find(id):undefined;
   if(row&&row.version!==expectedVersion)throw new ApiError(409,'conflict');
   return api.save(draft,row);
  }),
  remove:id=>run(()=>api.trash(find(id))),
  restore:id=>run(()=>api.trash(find(id,true),true))
 }:null;
 return {state,loading:query.isPending,blocked:busy||query.isError,expired:query.error instanceof ApiError&&query.error.status===401,error:query.isError?diaryError(query.error):error,retry:()=>void query.refetch(),failed:query.isError};
}
