import {useEffect,useState,type ReactNode} from 'react';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {FinanceContext} from './FinanceProvider';
import {apiClient,objectValue,ApiError} from '../../../shared/api/client';
import type {Ledger,Entry} from '../../../../../shared/finance/model';
import type {FinanceDraft,FinanceEntry} from './finance';
type Snapshot={generation:string;revision:number;ledger:Omit<Ledger,'receipts'>};
const key=['workspace','finance','ledger'];
const statusKey=['workspace','finance','status'];
const request=(path:string,body?:unknown)=>apiClient.request('/api/v1/finance/'+path,objectValue,body===undefined?{}:{method:'POST',body});
export function RemoteFinanceProvider({children}:{children:ReactNode}){
 const client=useQueryClient(),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const status=useQuery({queryKey:statusKey,queryFn:()=>request('status'),retry:false,refetchInterval:10000,staleTime:0});
 const active=!status.isError&&status.data?.status==='active';
 const q=useQuery({queryKey:key,queryFn:async()=>{let after:string|null=null,base:Snapshot|null=null;do{const part=await request('read',after?{after,generation:base!.generation,revision:base!.revision,limit:100}:{limit:100}) as unknown as Snapshot&{nextCursor:string|null};if(!base)base=part;else{if(base.generation!==part.generation||base.revision!==part.revision)throw new Error('conflict');for(const k of ['accounts','categories','entries','obligations','estimates'] as const)(base.ledger[k] as unknown[]).push(...part.ledger[k]);}after=part.nextCursor;}while(after);return base!;},retry:false,enabled:active,staleTime:0,refetchOnWindowFocus:true,gcTime:0});
 useEffect(()=>{if(!active||q.data&&q.data.generation!==status.data?.generation){void client.cancelQueries({queryKey:key}).then(()=>{client.removeQueries({queryKey:key});if(active)void q.refetch();});}},[active,status.data?.generation]);
 const x=active&&!q.isError&&q.data?.generation===status.data?.generation?q.data:undefined;
 const ledger=x?.ledger;
 async function change(actions:unknown[],allowPossibleDuplicate=false){
  if(!x||busy)return false;
  setBusy(true);setError('');
  const keyValue=crypto.randomUUID();
  try{let body={generation:x.generation,revision:x.revision,key:keyValue,actions,allowPossibleDuplicate};
   let out;try{out=await request('change',body);}catch(e){if(!(e instanceof ApiError)||e.code!=='possible_duplicate')throw e;body={...body,allowPossibleDuplicate:true};out=await request('change',body);}
   if(out.confirmationRequired){if(!window.confirm('Подтвердите '+actions.length+' изменение(я): '+actions.map(a=>String((a as {kind?:string}).kind??'')).join(', ')+'. Возможный дубль будет сохранён только с вашим согласием.'))return false;out=await request('change',{...body,confirmationToken:out.confirmationToken});}
   if(typeof out.revision!=='number')throw Error('not_confirmed');
   await client.invalidateQueries({queryKey:key});return true;}
  catch(e){setError(e instanceof ApiError&&e.code==='possible_duplicate'?'Возможный дубль. Проверь историю, прежде чем повторять операцию.':'Операция не подтверждена сервером. Обнови данные.');await client.invalidateQueries({queryKey:key});return false;}
  finally{setBusy(false);}
 }
 async function purge(body:unknown){
  try{return await request('purge',body);}
  finally{if((body as {phase?:string}).phase!=='prepare'){await client.cancelQueries({queryKey:key});client.removeQueries({queryKey:key});await client.invalidateQueries({queryKey:statusKey});}}
 }
 const rows=(ledger?.entries??[]).filter(e=>e.kind==='income'||e.kind==='expense').map(e=>({...e,date:e.day,direction:e.kind,category:ledger?.categories.find(c=>c.id===e.categoryId)?.name??'Без категории'} as FinanceEntry&Entry));
 async function save(d:FinanceDraft,id?:string,expected?:number){
  if(!x||!ledger||id&&expected!==x.revision)return false;
  const old=ledger.entries.find(e=>e.id===id),category=ledger.categories.find(c=>c.direction===d.direction&&c.name.toLowerCase()===d.category.toLowerCase());
  const categoryId=category?.id??crypto.randomUUID(),accountId=d.accountId||old?.accountId||ledger.defaultAccountId;
  if(!accountId){setError('Сначала создай счёт и выбери его по умолчанию.');return false;}
  return change([...(category?[]:[{kind:'category',data:{id:categoryId,name:d.category,direction:d.direction}}]),{kind:'entry',data:{...old,id:id??crypto.randomUUID(),kind:d.direction,day:d.date,time:d.time??null,timezone:d.timezone||'Europe/Moscow',amountMinor:d.amountMinor,accountId,categoryId,title:d.title,notes:d.notes,pupil:d.pupil||undefined,obligationId:d.obligationId||undefined,obligationDay:d.obligationDay||undefined,source:old?.source??'manual',deleted:false}}]);
 }
 if(status.isError||q.isError)return <p role="alert">Финансы недоступны. <button onClick={()=>{void status.refetch();void q.refetch();}}>Повторить</button></p>;
 if(status.isPending||active&&!x)return <p role="status">Загружаем финансы…</p>;
 return <FinanceContext.Provider value={{ledger,status:String(status.data?.status),operation:typeof status.data?.operation==='string'?status.data.operation:undefined,retentionUntil:status.data?.retentionUntil as number|null,data:{entries:rows.filter(e=>!e.deleted),trash:rows.filter(e=>e.deleted)},error,getVersion:()=>x?.revision,save,remove:id=>change([{kind:'trash',id}]),restore:id=>change([{kind:'restore',id}]),change,purge}}><fieldset disabled={busy} style={{border:0,padding:0,margin:0,minWidth:0}}>{children}</fieldset></FinanceContext.Provider>;
}
