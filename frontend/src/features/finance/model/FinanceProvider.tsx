import {createContext,useContext,type ReactNode} from 'react';
import {usePreviewStorage} from '../../../shared/lib/previewStorage';
import type {DiaryActions} from '../../../shared/api/useRemoteDiary';
import {emptyFinance,isFinanceData,saveEntry,trashEntry,restoreEntry,type FinanceEntry,type FinanceDraft} from './finance';
export const FinanceContext=createContext<DiaryActions<FinanceEntry,FinanceDraft>|null>(null);
export function FinanceProvider({children}:{children:ReactNode}){
 const {data,error,update}=usePreviewStorage('personalhub.react.preview.finance.v1',emptyFinance,isFinanceData);
 return <FinanceContext.Provider value={{data,error,getVersion:()=>undefined,save:(draft,id)=>update(d=>saveEntry(d,draft,id??crypto.randomUUID())),remove:id=>update(d=>trashEntry(d,id)),restore:id=>update(d=>restoreEntry(d,id))}}>{children}</FinanceContext.Provider>;
}
export function useFinance(){const state=useContext(FinanceContext);if(!state)throw new Error('FinanceProvider required');return state;}
