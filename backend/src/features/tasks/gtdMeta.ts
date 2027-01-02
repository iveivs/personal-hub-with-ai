import {z} from 'zod';
import {taskDate} from './taskSchema';
import {defaultGtd,planMeta,advance,moscowDay,occurrence,type GtdMeta,type GtdPatch} from '../../../../shared/gtd/model';
import type {TaskRecord} from './taskRepository';
const repeatDate=taskDate.refine(d=>d>='1900-01-01'&&d<='2099-12-31');
const item=z.object({id:z.uuid(),title:z.string().trim().min(1).max(500),done:z.boolean()}).strict();
const rule=z.object({unit:z.enum(['day','week','month']),every:z.number().int().min(1).max(365),start:repeatDate}).strict().refine(x=>x.unit!=='month'||x.every<=12);
export const gtdPatch=z.object({
 importance:z.enum(['high','normal','low']).optional(),deferUntil:taskDate.nullable().optional(),
 waitingResult:z.string().max(500).optional(),waitingReview:taskDate.nullable().optional(),
 checklist:z.array(item).max(50).refine(a=>new Set(a.map(x=>x.id)).size===a.length).optional(),repeat:rule.nullable().optional()
}).strict();
export function parseMeta(value:string|undefined):GtdMeta{return {...defaultGtd(),...JSON.parse(value??'{}')};}
export function publicMeta(t:TaskRecord,now:number){
 const m=t.gtd??defaultGtd(),a=m.repeat&&t.deletedAt===null&&t.status!=='done'?advance(m.repeat,moscowDay(now),now):null;
 return {...m,occurrenceDate:a?occurrence(a.repeat,a.repeat.index):null,pendingSkipped:a?.missed?.count??0};
}
export function metaPlan(db:D1Database,user:string,t:TaskRecord,patch:GtdPatch|undefined,complete:boolean,now:number,guard:string,guardArgs:(string|number|null)[]){
 const old=t.gtd??defaultGtd();
 if(!patch&&!old.repeat)return {json:null,writes:[] as D1PreparedStatement[]};
 const plan=planMeta(old,patch,complete,now,crypto.randomUUID());
 const writes=plan.history.map(({seriesId,entry:e})=>db.prepare(`INSERT INTO gtd_repeat_history(user_id,id,series_id,task_id,first_day,last_day,count,outcome,at,unit,every,anchor)
 SELECT ?,?,?,?,?,?,?,?,?,?,?,? WHERE ${guard}`).bind(user,crypto.randomUUID(),seriesId,t.id,e.first,e.last,e.count,e.outcome,e.at,e.unit,e.every,e.anchor,...guardArgs));
 if(plan.next){
  const next=crypto.randomUUID(),json=JSON.stringify(plan.next);
  // Copy the post-update task and tags only. Never copy a reserved calendar interval,
  // completion, focus, due, or absolute reminder dates to the new instance.
  writes.push(db.prepare(`INSERT INTO tasks(user_id,id,title,notes,status,context_id,project_id,time_estimate,energy,waiting_for,urgent,created_at,updated_at,gtd_json)
   SELECT user_id,?,title,notes,'next',context_id,project_id,time_estimate,energy,'',urgent,?,?,? FROM tasks WHERE user_id=? AND id=? AND ${guard}`).bind(next,now,now,json,user,t.id,...guardArgs),
   db.prepare(`INSERT INTO task_tags(user_id,task_id,tag_id) SELECT user_id,?,tag_id FROM task_tags WHERE user_id=? AND task_id=? AND ${guard}`).bind(next,user,t.id,...guardArgs));
 }
 return {json:JSON.stringify(plan.meta),writes};
}
export async function repeatHistory(db:D1Database,user:string,task:string,before?:string){
 const t=await db.prepare('SELECT gtd_json FROM tasks WHERE user_id=? AND id=?').bind(user,task).first<{gtd_json:string}>();
 if(!t)return null;
 const series=parseMeta(t.gtd_json).seriesId;
 if(!series)return {items:[],nextCursor:null};
 // Stable backwards paging via random id joined to timestamp, no cursor from a different series.
 const page=await db.prepare(`SELECT id,first_day AS first,last_day AS last,count,outcome,at,unit,every,anchor FROM gtd_repeat_history
 WHERE user_id=? AND series_id=? AND (? IS NULL OR (at,id)<(SELECT at,id FROM gtd_repeat_history WHERE user_id=? AND series_id=? AND id=?)) ORDER BY at DESC,id DESC LIMIT 51`).bind(user,series,before??null,user,series,before??null).all();
 const items=page.results.slice(0,50);return {items,nextCursor:page.results.length>50?items.at(-1)?.id??null:null};
}

export function validMetaChange(t:TaskRecord,status:TaskRecord['status'],patch:GtdPatch|undefined,now:number){
 const rule=patch?.repeat;
 if(rule&&(!t.gtd?.repeat||rule.unit!==t.gtd.repeat.unit||rule.every!==t.gtd.repeat.every||rule.start!==t.gtd.repeat.start)&&rule.start<moscowDay(now))return false;
 const active=rule===undefined?!!t.gtd?.repeat:rule!==null;
 return !active||status==='next'||(status==='done'&&t.status==='next'&&rule===undefined);
}
