import {apiClient,objectValue,ApiError} from '../../../shared/api/client';
import type {BriefRequest,BriefResult} from '../../../../../shared/gtd/brief';
export function readBrief(q:BriefRequest,signal?:AbortSignal){
 return apiClient.request('/api/v1/gtd/brief',v=>{
  const r=objectValue(v),c=objectValue(r.counts),period=objectValue(r.period);
  if(r.mode!==q.mode||r.anchor!==q.anchor||period.from!==q.from||period.to!==q.to||typeof r.scheduleComplete!=='boolean'||!Number.isSafeInteger(r.asOf)||!['active','overdue','waiting','completed','trend','projects','schedule','proposals','eveningDone','remaining','inbox','ideas','warnings'].every(k=>Array.isArray(r[k]))||!['active','overdue','waiting','completed'].every(k=>Number.isSafeInteger(c[k])&&c[k]===(r[k] as unknown[]).length))throw new ApiError(502,'invalid_response');
  return r as unknown as BriefResult;
 },{method:'POST',body:q,signal});
}
