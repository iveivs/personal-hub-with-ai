import type {ReactNode} from 'react';
import {Context} from './NutritionProvider';
import {remoteMeals} from '../data/remoteMeals';
import {useRemoteDiary} from '../../../shared/api/useRemoteDiary';
import {RemoteDiaryBoundary} from '../../../shared/ui/RemoteDiaryBoundary';
export function RemoteNutritionProvider({children}:{children:ReactNode}){
 const remote=useRemoteDiary('meals',remoteMeals);
 return <RemoteDiaryBoundary label="питание" {...remote}>{remote.state&&<Context.Provider value={remote.state}>{children}</Context.Provider>}</RemoteDiaryBoundary>;
}
