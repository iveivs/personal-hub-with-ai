import {apiClient,ApiError,objectValue,decodePage,collectPages} from './client';

export type DiaryKind='sleep'|'meals'|'workouts'|'finance';
export interface Identified {id:string}
export interface DiaryData<E extends Identified>{entries:E[];trash:E[]}
export interface RemoteRecord<E extends Identified>{entry:E;version:number;deletedAt:number|null}
export interface RemoteDiary<E extends Identified>{entries:RemoteRecord<E>[];trash:RemoteRecord<E>[]}
export interface DiaryContract<E extends Identified,D>{
 kind:DiaryKind;
 decodeEntry(value:Record<string,unknown>):E;
 encodeDraft(draft:D,previous?:E):unknown;
 validate(data:unknown):boolean;
}
const isVersion=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
export function decodeRecord<E extends Identified,D>(contract:DiaryContract<E,D>,value:unknown):RemoteRecord<E>{
 const {version,deletedAt,createdAt,...fields}=objectValue(value);
 if(!isVersion(version)||!isVersion(createdAt)||!(deletedAt===null||isVersion(deletedAt)))throw new ApiError(502,'invalid_response');
 return {entry:contract.decodeEntry(fields),version,deletedAt};
}
export function diaryData<E extends Identified>(snapshot:RemoteDiary<E>):DiaryData<E>{
 return {entries:snapshot.entries.map(r=>r.entry),trash:snapshot.trash.map(r=>r.entry)};
}
export function createDiaryApi<E extends Identified,D>(contract:DiaryContract<E,D>,client=apiClient){
 const root='/api/v1/'+contract.kind;
 const decode=(value:unknown)=>decodeRecord(contract,value);
 const list=(view:'live'|'trash',signal?:AbortSignal)=>collectPages(cursor=>client.request(root+'?view='+view+'&limit=100'+(cursor?'&after='+encodeURIComponent(cursor):''),decodePage(decode),{signal}));
 async function load(signal?:AbortSignal):Promise<RemoteDiary<E>>{
  const [entries,trash]=await Promise.all([list('live',signal),list('trash',signal)]);
  const snapshot={entries,trash};
  if(entries.some(r=>r.deletedAt!==null)||trash.some(r=>r.deletedAt===null)||!contract.validate(diaryData(snapshot)))throw new ApiError(502,'invalid_response');
  return snapshot;
 }
 return {
  load,
  save:(draft:D,previous?:RemoteRecord<E>)=>previous
   ?client.request(root+'/'+encodeURIComponent(previous.entry.id),decode,{method:'PUT',body:{version:previous.version,data:contract.encodeDraft(draft,previous.entry)}})
   :client.request(root,decode,{method:'POST',body:contract.encodeDraft(draft)}),
  trash:(previous:RemoteRecord<E>,restore=false)=>client.request(root+'/'+encodeURIComponent(previous.entry.id)+(restore?'/restore':'/trash'),decode,{method:'POST',body:{version:previous.version}})
 };
}
export type DiaryApi<E extends Identified,D>=ReturnType<typeof createDiaryApi<E,D>>;
