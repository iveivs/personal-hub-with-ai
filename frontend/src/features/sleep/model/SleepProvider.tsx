import {createContext,useContext,type ReactNode} from 'react';
import {usePreviewStorage} from '../../../shared/lib/previewStorage';
import {emptySleep,isSleepData,normalizeData,saveSleep,trashSleep,restoreSleep,type SleepData,type SleepDraft,type Rating} from './sleep';
export const SLEEP_KEY='personalhub.react.preview.sleep.v1';
export interface SleepState {
 data:SleepData;error:string;getVersion(id:string):number|undefined;
 save(draft:SleepDraft,id?:string,expectedVersion?:number):boolean|Promise<boolean>;remove(id:string):boolean|Promise<boolean>;restore(id:string):boolean|Promise<boolean>;
 setRating(day:string,rating:Rating|null,version:number|null):boolean|Promise<boolean>;setGoal(minutes:number|null,version:number|null):boolean|Promise<boolean>;
}
export const Context=createContext<SleepState|null>(null);
export function SleepProvider({children}:{children:ReactNode}){
 const {data,error,update}=usePreviewStorage(SLEEP_KEY,emptySleep,isSleepData);
 return <Context.Provider value={{data:normalizeData(data),error,getVersion:()=>undefined,
  save:(draft,id)=>update(current=>saveSleep(current,draft,id??crypto.randomUUID())),
  remove:id=>update(current=>trashSleep(current,id)),restore:id=>update(current=>restoreSleep(current,id)),
  setRating:(day,rating)=>update(current=>{const d=normalizeData(current);return {...d,ratings:[...d.ratings!.filter(r=>r.day!==day),{day,rating,version:null}]};}),
  setGoal:minutes=>update(current=>({...normalizeData(current),goal:{minutes,version:null}}))
 }}>{children}</Context.Provider>;
}
export function useSleep(){const state=useContext(Context);if(!state)throw Error('SleepProvider required');return state;}
