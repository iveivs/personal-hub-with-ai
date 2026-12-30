import {apiClient,objectValue,ApiError} from '../../../shared/api/client';
export interface Session {authenticated:true;expiresAt:number;calendarBridge?:true;tyuttoriSchedule?:true}
export function decodeSession(value:unknown):Session{
 const r=objectValue(value);
 if(r.authenticated!==true||typeof r.expiresAt!=='number'||!Number.isSafeInteger(r.expiresAt)||r.expiresAt<=0)throw new ApiError(502,'invalid_response');
 return {authenticated:true,expiresAt:r.expiresAt,...(r.tyuttoriSchedule===true?{tyuttoriSchedule:true as const}:{}),...(r.calendarBridge===true?{calendarBridge:true as const}:{})};
}
export function decodeLogout(value:unknown):void{
 if(objectValue(value).authenticated!==false)throw new ApiError(502,'invalid_response');
}
export async function fetchSession(signal?:AbortSignal):Promise<Session|null>{
 try{return await apiClient.request('/api/v1/session',decodeSession,{signal});}
 catch(error){if(error instanceof ApiError&&error.status===401)return null;throw error;}
}
export async function logout(){await apiClient.request('/auth/logout',decodeLogout,{method:'POST'});}
