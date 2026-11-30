import {createDiaryApi,type DiaryContract} from '../../../shared/api/diary';
import {ApiError} from '../../../shared/api/client';
import {isSleepData,makeSleepEntry,type SleepEntry,type SleepDraft} from '../model/sleep';
export type ZonedSleep=SleepEntry&{timezone:string};
export const sleepContract:DiaryContract<ZonedSleep,SleepDraft>={
 kind:'sleep',validate:isSleepData,
 decodeEntry:value=>{
  const data={entries:[value],trash:[]};
  if(!isSleepData(data)||typeof value.timezone!=='string')throw new ApiError(502,'invalid_response');
  try{new Intl.DateTimeFormat('en',{timeZone:value.timezone});}catch{throw new ApiError(502,'invalid_response');}
  return {...data.entries[0],timezone:value.timezone};
 },
 encodeDraft:(draft,previous)=>{
  const local=Intl.DateTimeFormat().resolvedOptions().timeZone;
  const sameTimes=previous&&draft.start===previous.start&&draft.end===previous.end;
  if(previous&&!sameTimes&&previous.timezone!==local)throw new ApiError(409,'timezone_changed');
  const entry=makeSleepEntry(draft,previous?.id??'new',previous);
  return {type:entry.type,startMs:entry.startMs,endMs:entry.endMs,timezone:previous?.timezone??local,quality:entry.quality,notes:entry.notes};
 }
};
export const remoteSleep=createDiaryApi(sleepContract);
