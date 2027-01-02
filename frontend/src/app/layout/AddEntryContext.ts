import {createContext,useContext} from 'react';
export type AddKind='note'|'task'|'event'|'sleep'|'nutrition'|'sport'|'finance'|'metrics';
export const AddEntryContext=createContext<(kind?:AddKind)=>void>(()=>{});
export const useAddEntry=()=>useContext(AddEntryContext);
