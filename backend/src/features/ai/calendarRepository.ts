import {makeSeries,type EventDraft} from '../../../../shared/calendar/model';
import {CalendarRepository,decode} from '../calendar/calendarRepository';
import {hashToken} from '../../auth/sessionRepository';
import type {IntegrationPrincipal} from './security';

type VisibleRow=Parameters<typeof decode>[0]&{ordinal:number;instanceId:string};

export class IntegrationCalendar {
 constructor(private db:D1Database,private p:IntegrationPrincipal,private clock:()=>number){}

 // Each batch serializes its decision and data access. Only the fresh audit
 // receipt can unlock later statements. Successful audit rows double as counters.
 private gate(scope:'calendar.create'|'calendar.read',key='',digest=''){
  const p=this.p,now=this.clock(),request=crypto.randomUUID();
  const active=`g.user_id=? AND g.id=? AND g.version=? AND g.environment=?
    AND g.revoked_at IS NULL AND g.created_at<=? AND g.expires_at>?
    AND EXISTS(SELECT 1 FROM json_each(g.scopes) WHERE value=?)`;
  const args=[p.userId,p.grantId,p.version,p.environment,now,now,scope];
  const audit=this.db.prepare(`WITH decision AS (
    SELECT g.*,CASE WHEN ?='calendar.read' THEN 'calendar.read'
     WHEN o.digest IS NULL THEN 'calendar.create'
     WHEN o.digest=? THEN 'calendar.replay' ELSE 'calendar.conflict' END AS kind
    FROM ai_grants g LEFT JOIN ai_operations o ON o.user_id=g.user_id AND o.grant_id=g.id
     AND o.operation_key=? AND o.action='calendar.create' WHERE ${active})
    INSERT INTO ai_audit(at,request_id,user_id,grant_id,action,scope,result,version)
    SELECT ?,?,user_id,id,kind,?,'success',version FROM decision d
    WHERE (SELECT count(*) FROM ai_audit WHERE grant_id=d.id AND at>? AND action LIKE 'calendar.%')<10
    AND (SELECT count(*) FROM ai_audit WHERE user_id=d.user_id AND at>? AND action=d.kind)
      < CASE WHEN kind='calendar.create' THEN 10 ELSE 60 END
    RETURNING action`).bind(scope,digest,key,...args,now,request,scope,now-60000,now-3600000);
  const check=this.db.prepare('SELECT 1 FROM ai_grants g WHERE '+active).bind(...args);
  return {request,audit,check};
 }

 async createOnce(key:string,input:EventDraft){
  const digest=await hashToken(JSON.stringify(input));
  const row=makeSeries(crypto.randomUUID(),input,this.clock());
  const {request,audit,check}=this.gate('calendar.create',key,digest);
  const {userId,grantId}=this.p;
  const insert=new CalendarRepository(this.db,userId).prepareInsert(row,request);
  const save=this.db.prepare(`INSERT INTO ai_operations
    SELECT ?,?,'calendar.create',?,?,?,201 FROM ai_audit
    WHERE request_id=? AND action='calendar.create'`).bind(userId,grantId,key,digest,row.id,request);
  const result=this.db.prepare(`SELECT event_id FROM ai_operations WHERE user_id=? AND grant_id=?
    AND operation_key=? AND digest=? AND EXISTS(SELECT 1 FROM ai_audit WHERE request_id=?
    AND action IN ('calendar.create','calendar.replay'))`).bind(userId,grantId,key,digest,request);
  const [receipt,current,,,out]=await this.db.batch<{action:string;event_id:string}>([audit,check,insert,save,result]);
  const action=receipt.results[0]?.action;
  if(!action)return current.results.length?429:401;
  if(action==='calendar.conflict')return 409;
  return {id:out.results[0].event_id,status:action==='calendar.create'?201 as const:200 as const};
 }

 async listFull(after:string,exclusive:boolean,low:string,high:string){
  const {request,audit,check}=this.gate('calendar.read');
  const select=this.db.prepare(`SELECT id,payload,created_at AS createdAt,updated_at AS version,deleted_at AS deletedAt,source
    FROM calendar_read_with_tasks WHERE user_id=? AND deleted_at IS NULL AND (id>? OR (id=? AND ?=0))
    AND EXISTS(SELECT 1 FROM ai_audit WHERE request_id=? AND action='calendar.read')
    AND (json_extract(payload,'$.draft.recurrence.frequency') IS NOT 'none'
      OR json_array_length(payload,'$.exceptions') IS NOT 0
      OR json_extract(payload,'$.draft.start') IS NULL OR json_extract(payload,'$.draft.end') IS NULL
      OR (substr(json_extract(payload,'$.draft.start'),1,10)<=? AND substr(json_extract(payload,'$.draft.end'),1,10)>=?))
    ORDER BY id LIMIT 11`).bind(this.p.userId,after,after,Number(exclusive),request,high,low);
  const [receipt,current,rows]=await this.db.batch<Parameters<typeof decode>[0]>([audit,check,select]);
  if(!receipt.results.length)return current.results.length?429 as const:401 as const;
  return rows.results.map(decode);
 }
 async listVisible(){
  const {request,audit,check}=this.gate('calendar.read');
  const select=this.db.prepare(`SELECT s.id,s.payload,s.created_at AS createdAt,s.updated_at AS version,
    s.deleted_at AS deletedAt,v.ordinal,v.instance_id AS instanceId
    FROM ai_visibility v JOIN calendar_series s ON s.user_id=v.user_id AND s.id=v.series_id
    AND s.updated_at=v.version WHERE v.user_id=? AND s.deleted_at IS NULL
    AND EXISTS(SELECT 1 FROM ai_audit WHERE request_id=? AND action='calendar.read')
    ORDER BY s.id,v.ordinal LIMIT 201`).bind(this.p.userId,request);
  const [receipt,current,rows]=await this.db.batch<VisibleRow>([audit,check,select]);
  if(!receipt.results.length)return current.results.length?429:401;
  if(rows.results.length>200)return 503;
  return rows.results.map(({ordinal,instanceId,...row})=>({ordinal,instanceId,series:decode(row)}));
 }
}
