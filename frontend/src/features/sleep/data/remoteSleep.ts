import {createDiaryApi,type DiaryContract} from '../../../shared/api/diary';
import {apiClient,ApiError,collectPages,decodePage} from '../../../shared/api/client';
import {normalizeEntry,isSleepData,makeSleepEntry,isDayRating,isGoal,type SleepEntry,type SleepDraft,type DayRating,type SleepGoal} from '../model/sleep';
export type ZonedSleep=SleepEntry;
export const sleepContract:DiaryContract<ZonedSleep,SleepDraft>={
 kind:'sleep',validate:isSleepData,
 decodeEntry:value=>{
  const entry=normalizeEntry(value);
  if(!entry||typeof value.timezone!=='string')throw new ApiError(502,'invalid_response');
  return entry;
 },
 encodeDraft:(draft,previous)=>{
  const e=makeSleepEntry(draft,previous?.id??'new',previous);
  return {type:e.type,startMs:e.startMs,endMs:e.endMs,day:e.day,timezone:e.timezone,durationMinutes:e.durationMinutes,awakeMinutes:e.awakeMinutes,approximate:e.approximate,quality:e.quality,notes:e.notes};
 }
};
export const remoteSleep=createDiaryApi(sleepContract);
const rating=(v:unknown):DayRating=>{if(!isDayRating(v))throw new ApiError(502,'invalid_response');return v;};
const goal=(v:unknown):SleepGoal=>{if(!isGoal(v))throw new ApiError(502,'invalid_response');return v;};
const root='/api/v1/sleep';
export const remoteSleepMeta={
 async load(signal?:AbortSignal){const [ratings,target]=await Promise.all([collectPages(cursor=>apiClient.request(root+'/ratings?limit=100'+(cursor?'&after='+encodeURIComponent(cursor):''),decodePage(rating),{signal})),apiClient.request(root+'/goal',goal,{signal})]);return {ratings,goal:target};},
 rating:(day:string,value:DayRating['rating'],version:number|null)=>apiClient.request(root+'/ratings/'+encodeURIComponent(day),rating,{method:'PUT',body:{rating:value,version}}),
 goal:(minutes:number|null,version:number|null)=>apiClient.request(root+'/goal',goal,{method:'PUT',body:{minutes,version}})
};
