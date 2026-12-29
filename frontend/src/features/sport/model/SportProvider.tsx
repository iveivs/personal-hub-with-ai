import {createContext,useContext,type ReactNode} from 'react';
import {usePreviewStorage} from '../../../shared/lib/previewStorage';
import {emptySport,changeExercise,isSportData,saveWorkout,trashWorkout,restoreWorkout,type SportData,type WorkoutDraft,type ExerciseAction} from './workouts';
interface State{changeExercise(a:ExerciseAction):boolean|Promise<boolean>;data:SportData;error:string;getVersion(id:string):number|undefined;save(draft:WorkoutDraft,id?:string,expectedVersion?:number):boolean|Promise<boolean>;remove(id:string):boolean|Promise<boolean>;restore(id:string):boolean|Promise<boolean>}
export const Context=createContext<State|null>(null);
export function SportProvider({children}:{children:ReactNode}){
 const {data,error,update}=usePreviewStorage('personalhub.react.preview.sport.v1',emptySport,isSportData);
 return <Context.Provider value={{data,error,changeExercise:a=>update(current=>changeExercise(current,a)),getVersion:()=>undefined,save:(draft,id)=>update(current=>saveWorkout(current,draft,id??crypto.randomUUID())),remove:id=>update(current=>trashWorkout(current,id)),restore:id=>update(current=>restoreWorkout(current,id))}}>{children}</Context.Provider>;
}
export function useSport(){const value=useContext(Context);if(!value)throw new Error('SportProvider required');return value;}
