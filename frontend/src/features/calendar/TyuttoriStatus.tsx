import {useEffect,useRef} from 'react';
import {useMutation,useQuery,useQueryClient} from '@tanstack/react-query';
import {apiClient,objectValue,ApiError} from '../../shared/api/client';
import {Button} from '../../shared/ui/Button';
import {Notice} from '../../shared/ui/Primitives';
import {instant,addDays} from '../../../../shared/calendar/model';
import {deviceZone} from './EventForm';
type Status={configured:boolean;covered:boolean;fresh:boolean;lastSuccess:number|null;status:string;retryAt:number};
function decode(v:unknown):Status{
 const r=objectValue(v);
 if(typeof r.configured!=='boolean'||typeof r.covered!=='boolean'||typeof r.fresh!=='boolean'||typeof r.status!=='string'||!(r.lastSuccess===null||typeof r.lastSuccess==='number')||typeof r.retryAt!=='number')throw new ApiError(502,'invalid_response');
 return {configured:r.configured,covered:r.covered,fresh:r.fresh,lastSuccess:r.lastSuccess,status:r.status,retryAt:r.retryAt};
}
const path='/api/v1/calendar/tyuttori';
const errors:Record<string,string>={identity_mismatch:'Кабинет или преподаватель изменился — требуется согласование',disabled:'Подключение не настроено или отключено',invalid_token:'Требуется новый токен',insufficient_scope:'Нет разрешения на расписание',workspace_unavailable:'Кабинет недоступен',outside_schedule_horizon:'Период вне доступного горизонта',range_too_large:'Слишком большой период',result_too_large:'Слишком много уроков за период',rate_limited:'Ограничение частоты запросов',schedule_not_ready:'Расписание пока недоступно',invalid_snapshot:'Ответ не прошёл проверку',older_snapshot:'Получен устаревший снимок',unavailable:'Сервис временно недоступен',pending:'Ожидается первая синхронизация',syncing:'Обновление…'};
export function TyuttoriStatus({from,to,enabled}:{from:string;to:string;enabled:boolean}){
 const zone=deviceZone(),client=useQueryClient(),attempt=useRef(''),lastSuccess=useRef<number|null>(null);
 const valid=from>='1970-01-01'&&to<'2101-01-01';
 const range=valid?{from:new Date(instant(from+'T00:00',zone)).toISOString(),to:new Date(instant(addDays(to,1)+'T00:00',zone)).toISOString()}:{from:'',to:''};
 const key=['tyuttori',range.from,range.to] as const;
 const q=useQuery({queryKey:key,queryFn:({signal})=>apiClient.request(path+'?'+new URLSearchParams(range),decode,{signal}),enabled:enabled&&valid,retry:false,refetchInterval:q=>q.state.data?.status==='syncing'?5000:30*60_000,refetchOnWindowFocus:true,networkMode:'always'});
 const mutation=useMutation({mutationFn:(manual:boolean)=>apiClient.request(path+'/sync',decode,{method:'POST',body:{...range,manual}}),retry:false,networkMode:'always',onSuccess:result=>{client.setQueryData(key,result);}});
 const s=q.data;
 useEffect(()=>{if(s?.lastSuccess!=null&&lastSuccess.current!==s.lastSuccess){lastSuccess.current=s.lastSuccess;void client.invalidateQueries({queryKey:['workspace','calendar']});}},[s?.lastSuccess,client]);
 useEffect(()=>{
  if(!enabled||!valid||!s?.configured||s.fresh||s.retryAt>Date.now()||s.status==='syncing'||mutation.isPending)return;
  const id=range.from+range.to+Math.floor(Date.now()/60_000);
  if(attempt.current===id)return;attempt.current=id;mutation.mutate(false);
 },[enabled,valid,s,q.dataUpdatedAt,range.from,range.to,mutation.isPending]);
 if(!enabled)return null;
 if(!valid)return <Notice tone="warning">Tyuttori: этот период не поддерживается.</Notice>;
 return <section aria-label="Расписание Tyuttori">
  <Notice tone={s?.fresh?'success':'warning'}>
   <strong>Tyuttori · только чтение</strong>
   <div role="status">{mutation.isPending?'Обновляем расписание…':q.isPending?'Проверяем расписание…':q.isError||mutation.isError?'Не удалось проверить расписание.':s?.fresh?'Расписание актуально.':(errors[s?.status??'']??'Расписание требует обновления.')+' Сохранённые уроки могут быть неактуальны.'}</div>
   {s?.lastSuccess!=null&&<div>Последнее обновление: {new Date(s.lastSuccess).toLocaleString('ru-RU')}</div>}
   {s&&!s.covered&&<div>Полнота выбранного периода не подтверждена.</div>}
   {q.isError&&<Button onClick={()=>void q.refetch()}>Повторить проверку</Button>}
   <Button disabled={!s?.configured||mutation.isPending||s.status==='syncing'} onClick={()=>mutation.mutate(true)}>Обновить расписание</Button>
  </Notice>
 </section>;
}
