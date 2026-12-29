import {createContext,useContext,useState,type ReactNode} from 'react';
import type {DiaryActions} from '../../../shared/api/useRemoteDiary';
import {emptyFinance,saveEntry,trashEntry,restoreEntry,type FinanceEntry,type FinanceDraft} from './finance';
import type {Ledger} from '../../../../../shared/finance/model';
export interface FinanceActions extends DiaryActions<FinanceEntry,FinanceDraft>{
 ledger?:Omit<Ledger,'receipts'>;status?:string;operation?:string;retentionUntil?:number|null;change?:(actions:unknown[],allowPossibleDuplicate?:boolean)=>Promise<boolean>;purge?:(data:unknown)=>Promise<Record<string,unknown>>;
}
export const FinanceContext=createContext<FinanceActions|null>(null);
export function FinanceProvider({children}:{children:ReactNode}){
 // Preview never persists financial payload.
 const [data,setData]=useState(emptyFinance);
 return <FinanceContext.Provider value={{data,error:'',getVersion:()=>undefined,save:(draft,id)=>{setData(d=>saveEntry(d,draft,id??crypto.randomUUID()));return true;},remove:id=>{setData(d=>trashEntry(d,id));return true;},restore:id=>{setData(d=>restoreEntry(d,id));return true;}}}>{children}</FinanceContext.Provider>;
}
export function useFinance(){const state=useContext(FinanceContext);if(!state)throw new Error('FinanceProvider required');return state;}
