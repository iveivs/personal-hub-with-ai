import {createContext,useContext,useEffect,useRef,useState,type ReactNode} from 'react';
import {useMutation,useQuery,useQueryClient} from '@tanstack/react-query';
import {ApiError,apiClient,collectPages,decodePage,objectValue} from '../../shared/api/client';
import {diaryError} from '../../shared/api/useRemoteDiary';
import {usePreviewStorage} from '../../shared/lib/previewStorage';
import {isSeries,isSeriesList,makeSeries,changeSeries,type Series,type Change,type EventDraft} from '../../../../shared/calendar/model';

interface CalendarState { series:Series[];loading:boolean;failed:boolean;busy:boolean;error:string;retry:()=>void;
 create:(id:string,draft:EventDraft)=>Promise<boolean>;change:(series:Series,change:Change)=>Promise<boolean> }
const Context=createContext<CalendarState|null>(null);
export function useCalendar(){const value=useContext(Context);if(!value)throw new Error('CalendarProvider required');return value;}
function decode(v:unknown){if(!isSeries(v))throw new ApiError(502,'invalid_response');return v;}
function decodeChange(value:unknown){const v=objectValue(value);return {current:decode(v.current),...(v.next===undefined?{}:{next:decode(v.next)})};}
const path='/api/v1/calendar';
const key=['workspace','calendar'] as const;
const PREVIEW_KEY='personalhub.react.preview.calendar.v1';
export function PreviewCalendarProvider({children}:{children:ReactNode}){
 const state=usePreviewStorage<Series[]>(PREVIEW_KEY,()=>[],isSeriesList);
 const [error,setError]=useState('');
 const actions:CalendarState={series:state.data,loading:false,failed:false,busy:false,error:error||state.error,retry:()=>setError(''),
  create:async(id,draft)=>{setError('');return state.update(rows=>rows.some(s=>s.id===id)?rows:[...rows,makeSeries(id,draft,Date.now())]);},
  change:async(series,change)=>{setError('');return state.update(rows=>{
   const previous=rows.find(s=>s.id===series.id);if(!previous||previous.version!==series.version)throw new Error('conflict');
   const result=changeSeries(previous,change,Date.now(),crypto.randomUUID());
   if([result.current,result.next].some(s=>s&&new TextEncoder().encode(JSON.stringify({draft:s.draft,exceptions:s.exceptions,deletedTails:s.deletedTails})).length>200000))throw new Error('series_limit');
   return [...rows.map(s=>s.id===series.id?result.current:s),...(result.next?[result.next]:[])];
  });}
 };
 return <Context.Provider value={actions}>{children}</Context.Provider>;
}
export function RemoteCalendarProvider({children}:{children:ReactNode}){
 const client=useQueryClient();
 const query=useQuery({queryKey:key,queryFn:({signal})=>collectPages(after=>apiClient.request(path+'?limit=20'+(after?'&after='+encodeURIComponent(after):''),decodePage(decode),{signal})),retry:false,networkMode:'always',staleTime:15000});
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 const active=useRef(false);
 const mutation=useMutation({mutationKey:['workspace','write'],networkMode:'always',retry:false,mutationFn:(command:()=>Promise<Series[]>)=>command()});
 useEffect(()=>{if(query.error instanceof ApiError&&query.error.status===401)client.setQueryData(['session'],null);},[query.error,client]);
 async function run(command:()=>Promise<Series[]>){
  if(active.current||query.isError||!query.data)return false;
  active.current=true;setBusy(true);setError('');
  try{
   const changed=await mutation.mutateAsync(command);
   client.setQueryData<Series[]>(key,old=>[...(old??[]).filter(s=>!changed.some(c=>c.id===s.id)),...changed]);
   await client.invalidateQueries({queryKey:key});
   return true;
  }catch(e){if(e instanceof ApiError&&e.status===401)client.setQueryData(['session'],null);else if(e instanceof ApiError&&e.code==='series_limit')setError('Достигнут технический предел размера серии. Создай отдельную серию.');else setError(diaryError(e));void query.refetch();return false;}
  finally{active.current=false;setBusy(false);}
 }
 const actions:CalendarState={series:query.data??[],loading:query.isPending,failed:query.isError,busy,error:query.isError?diaryError(query.error):error,retry:()=>void query.refetch(),
  create:(id,data)=>run(async()=>[await apiClient.request(path,decode,{method:'POST',body:{id,data}})]),
  change:(s,change)=>s.source?Promise.resolve(false):run(async()=>{const result=await apiClient.request(path+'/'+encodeURIComponent(s.id)+'/change',decodeChange,{method:'POST',body:{...change,version:s.version}});return result.next?[result.current,result.next]:[result.current];})
 };
 return <Context.Provider value={actions}>{children}</Context.Provider>;
}
