import type {ReactNode} from 'react';
import {Context} from './SportProvider';
import {remoteWorkouts} from '../data/remoteWorkouts';
import {useRemoteDiary} from '../../../shared/api/useRemoteDiary';
import {RemoteDiaryBoundary} from '../../../shared/ui/RemoteDiaryBoundary';
export function RemoteSportProvider({children}:{children:ReactNode}){
 const remote=useRemoteDiary('workouts',remoteWorkouts);
 return <RemoteDiaryBoundary label="спорт" {...remote}>{remote.state&&<Context.Provider value={remote.state}>{children}</Context.Provider>}</RemoteDiaryBoundary>;
}
