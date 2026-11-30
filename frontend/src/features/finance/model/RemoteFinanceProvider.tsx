import type {ReactNode} from 'react';
import {FinanceContext} from './FinanceProvider';
import {remoteFinance} from '../data/remoteFinance';
import {useRemoteDiary} from '../../../shared/api/useRemoteDiary';
import {RemoteDiaryBoundary} from '../../../shared/ui/RemoteDiaryBoundary';
export function RemoteFinanceProvider({children}:{children:ReactNode}){
 const remote=useRemoteDiary('finance',remoteFinance);
 return <RemoteDiaryBoundary label="финансы" {...remote}>{remote.state&&<FinanceContext.Provider value={remote.state}>{children}</FinanceContext.Provider>}</RemoteDiaryBoundary>;
}
