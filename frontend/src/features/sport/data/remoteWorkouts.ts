import {createDiaryApi,type DiaryContract} from '../../../shared/api/diary';
import {ApiError} from '../../../shared/api/client';
import {isSportData,type Workout,type WorkoutDraft,type WorkoutType} from '../model/workouts';
const codes:Record<WorkoutType,string>={'Силовая':'strength','Кардио':'cardio','Растяжка':'mobility','Другое':'other'};
export const workoutContract:DiaryContract<Workout,WorkoutDraft>={
 kind:'workouts',validate:isSportData,
 decodeEntry:value=>{
  const type=Object.entries(codes).find(([,code])=>code===value.type)?.[0];
  const data={entries:[{...value,type}],trash:[]};
  if(!isSportData(data))throw new ApiError(502,'invalid_response');return data.entries[0];
 },
 encodeDraft:draft=>({date:draft.date,title:draft.title,type:codes[draft.type],minutes:draft.minutes,kcal:draft.kcal,bpm:draft.bpm,notes:draft.notes,sets:draft.sets.map(s=>({id:s.id,name:s.name,kg:s.kg,reps:s.reps,minutes:s.minutes}))})
};
export const remoteWorkouts=createDiaryApi(workoutContract);
