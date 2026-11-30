import {apiClient,objectValue,ApiError} from '../../../shared/api/client';
import {isMetricsData,type DailyMetric} from '../model/metrics';
export interface RemoteMetric{day:string;data:DailyMetric;version:number|null}
export function decodeMetric(value:unknown,day:string):RemoteMetric{
 const r=objectValue(value),data={energy:r.energy,wellbeing:r.wellbeing,summary:r.summary};
 if(r.day!==day||!(r.version===null||typeof r.version==='number'&&Number.isSafeInteger(r.version)&&r.version>=0)||!isMetricsData({[day]:data}))throw new ApiError(502,'invalid_response');
 return {day,data:data as DailyMetric,version:r.version};
}
export function fetchMetric(day:string,signal?:AbortSignal){return apiClient.request('/api/v1/metrics/'+encodeURIComponent(day),v=>decodeMetric(v,day),{signal});}
export function patchMetric(day:string,version:number|null,changes:Partial<DailyMetric>){return apiClient.request('/api/v1/metrics/'+encodeURIComponent(day),v=>decodeMetric(v,day),{method:'PATCH',body:{...changes,version}});}
