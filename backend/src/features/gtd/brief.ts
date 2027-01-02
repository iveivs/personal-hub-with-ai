import {z} from 'zod';
import {addDays,instant} from '../../../../shared/calendar/model';
import {briefRange,buildBrief,schedules,validBrief,zone,type BriefRequest,type BriefTask,type BriefProject} from '../../../../shared/gtd/brief';
import {decode} from '../calendar/calendarRepository';
import {config} from '../tyuttori/sync';
import {FRESH} from '../tyuttori/contract';
import type {Bindings} from '../../types';
import {admission,admitted,type Actor} from './access';
export const briefQuery=z.object({mode:z.enum(['dashboard','morning','evening','weekly']),anchor:z.string(),from:z.string(),to:z.string(),context:z.string().max(100).optional(),energy:z.enum(['low','mid','high']).optional(),maxMinutes:z.number().int().min(1).max(1440).optional(),windowStart:z.string().optional(),windowEnd:z.string().optional()}).strict().refine(validBrief);
export async function readBrief(env:Bindings,a:Actor,q:BriefRequest,at:number){
 const db=env.DB,request=crypto.randomUUID(),range=briefRange(q),start=instant(range.from+'T00:00',zone),end=instant(addDays(range.to,1)+'T00:00',zone),user=a.owner;
 const low=addDays(range.from,-2),high=addDays(range.to,2);
 const [audit,auth,tasks,projects,rows,coverage]=await db.batch<Record<string,unknown>>([
  ...admission(db,a,request,'brief.read',at),
  db.prepare(`SELECT t.id,t.title,t.status,t.due,t.focus,t.urgent,t.project_id AS projectId,t.created_at AS createdAt,t.done_at AS doneAt,t.deleted_at AS deletedAt,
   t.time_estimate AS timeEstimate,t.energy,t.waiting_for AS waitingFor,c.name AS context,
   coalesce(json_extract(t.gtd_json,'$.importance'),'normal') AS importance,json_extract(t.gtd_json,'$.deferUntil') AS deferUntil,
   json_extract(t.gtd_json,'$.waitingReview') AS waitingReview,coalesce(json_extract(t.gtd_json,'$.waitingResult'),'') AS waitingResult,
   json_extract(t.gtd_json,'$.repeat') AS repeat,EXISTS(SELECT 1 FROM task_intervals i WHERE i.user_id=t.user_id AND i.task_id=t.id AND i.deleted_at IS NULL) AS reserved
   FROM tasks t LEFT JOIN contexts c ON c.user_id=t.user_id AND c.id=t.context_id WHERE t.user_id=? AND ${admitted} ORDER BY t.id LIMIT 2001`).bind(user,request),
  db.prepare('SELECT id,title,status FROM projects WHERE user_id=? AND '+admitted+' ORDER BY id LIMIT 1001').bind(user,request),
  db.prepare(`WITH candidates AS (SELECT id,payload,source,created_at AS createdAt,updated_at AS version,deleted_at AS deletedAt FROM calendar_read_with_tasks
   WHERE user_id=? AND deleted_at IS NULL AND ? AND ${admitted}
   AND (json_extract(payload,'$.draft.recurrence.frequency') IS NOT 'none' OR json_array_length(payload,'$.exceptions') IS NOT 0 OR (substr(json_extract(payload,'$.draft.start'),1,10)<=? AND substr(json_extract(payload,'$.draft.end'),1,10)>=?)) LIMIT 501)
   SELECT * FROM candidates WHERE (SELECT count(*) FROM candidates)<=500 AND (SELECT coalesce(sum(length(CAST(payload AS BLOB))),0) FROM candidates)<=1000000
   UNION ALL SELECT NULL,NULL,NULL,0,0,NULL WHERE (SELECT count(*) FROM candidates)>500 OR (SELECT coalesce(sum(length(CAST(payload AS BLOB))),0) FROM candidates)>1000000`).bind(user,Number(q.mode!=='dashboard'),request,high,low),
  db.prepare(`SELECT s.workspace_id,s.teacher_id,s.status,s.lease,s.lease_until,EXISTS(SELECT 1 FROM tyuttori_coverage c WHERE c.user_id=s.user_id AND c.from_at<=? AND c.to_at>=? AND c.synced_at>=?) AS fresh FROM tyuttori_sync s WHERE s.user_id=? AND ${admitted}`).bind(start,end,at-FRESH,user,request)
 ]);
 if(!audit.results.length)return {status:auth.results.length?429 as const:401 as const};
 if(tasks.results.length>2000||projects.results.length>1000)return {status:503 as const};
 const ts=tasks.results.map(r=>({...r,urgent:!!r.urgent,reserved:!!r.reserved,repeat:r.repeat?JSON.parse(String(r.repeat)):null})) as unknown as BriefTask[];
 const cfg=config(env),s=coverage.results[0] as {workspace_id:string;teacher_id:string;status:string;fresh:number;lease:string|null;lease_until:number}|undefined;
 const complete=(!s&&env.TYUTTORI_OWNER!==user)||!!(s&&cfg?.owner===user&&s.workspace_id===cfg.workspace&&s.teacher_id===cfg.teacher&&s.status==='ok'&&s.fresh&&(!s.lease||s.lease_until<=at));
 const schedule=q.mode==='dashboard'||rows.results.some(r=>r.id===null)?null:schedules(rows.results.map(r=>decode(r as unknown as Parameters<typeof decode>[0])),range.from,range.to);
 const data=buildBrief(ts,projects.results as unknown as BriefProject[],q,at,schedule,complete&&schedule!==null);
 if(new TextEncoder().encode(JSON.stringify(data)).length>900000)return {status:503 as const};
 return {status:200 as const,data};
}
