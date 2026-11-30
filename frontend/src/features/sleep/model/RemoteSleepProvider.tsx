import type {ReactNode} from 'react';
import {Context} from './SleepProvider';
import {remoteSleep} from '../data/remoteSleep';
import {useRemoteDiary} from '../../../shared/api/useRemoteDiary';
import {RemoteDiaryBoundary} from '../../../shared/ui/RemoteDiaryBoundary';
export function RemoteSleepProvider({children}:{children:ReactNode}){
 const remote=useRemoteDiary('sleep',remoteSleep);
 return <RemoteDiaryBoundary label="сон" {...remote}>{remote.state&&<Context.Provider value={remote.state}>{children}</Context.Provider>}</RemoteDiaryBoundary>;
}
