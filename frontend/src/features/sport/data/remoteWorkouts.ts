import {createDiaryApi,type DiaryContract} from '../../../shared/api/diary';
import {apiClient,ApiError,collectPages,decodePage} from '../../../shared/api/client';
import {isSportData,type Workout,type WorkoutDraft,type WorkoutType,type Exercise,type ExerciseAction} from '../model/workouts';
const codes:Record<WorkoutType,string>={'Силовая':'strength','Кардио':'cardio','Растяжка':'mobility','Другое':'other','Игра на барабанах':'drums','Репетиция':'rehearsal'};
export const workoutContract:DiaryContract<Workout,WorkoutDraft>={
 kind:'workouts',validate:isSportData,
 decodeEntry:value=>{
  const type=Object.entries(codes).find(([,code])=>code===value.type)?.[0];
  const data={entries:[{...value,type}],trash:[]};
  if(!isSportData(data))throw new ApiError(502,'invalid_response');return data.entries[0];
 },
 encodeDraft:draft=>({date:draft.date,title:draft.title,type:codes[draft.type],minutes:draft.minutes,kcal:draft.kcal,bpm:draft.bpm,notes:draft.notes,time:draft.time,timezone:draft.timezone,muscleGroups:draft.muscleGroups,distanceKm:draft.distanceKm,provenance:draft.provenance,sets:draft.sets.map(s=>({id:s.id,name:s.name,kg:s.kg,reps:s.reps,minutes:s.minutes,exerciseId:s.exerciseId}))})
};
export const remoteWorkouts=createDiaryApi(workoutContract);

const obj=(v:unknown):Record<string,unknown>=>{if(!v||typeof v!=='object'||Array.isArray(v))throw new ApiError(502,'invalid_response');return v as Record<string,unknown>;};
const decode=(v:unknown):Exercise=>{const x=obj(v);if(typeof x.id!=='string'||typeof x.name!=='string'||!Array.isArray(x.aliases)||!x.aliases.every(a=>typeof a==='string')||!Array.isArray(x.groups)||!x.groups.every(a=>typeof a==='string')||typeof x.version!=='number'||!(x.deletedAt===null||typeof x.deletedAt==='number'))throw new ApiError(502,'invalid_response');return x as unknown as Exercise;};
const read=(view:string,signal?:AbortSignal)=>collectPages(after=>apiClient.request('/api/v1/workouts/read',decodePage(decode),{method:'POST',body:{kind:'exercises',view,limit:100,...(after?{after}:{})},signal}));
export const exerciseMeta={async load(signal?:AbortSignal){const [exercises,exerciseTrash]=await Promise.all([read('live',signal),read('trash',signal)]);return {exercises,exerciseTrash};},change:(a:ExerciseAction)=>apiClient.request('/api/v1/workouts/change',v=>{const x=obj(v);if(x.action!==a.kind||typeof x.id!=='string'||typeof x.version!=='number')throw new ApiError(502,'invalid_response');return x;},{method:'POST',body:a})};
