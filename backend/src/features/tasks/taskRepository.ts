import type { TaskFields } from './taskSchema';

export interface TaskRecord extends TaskFields {
  id:string; prevStatus:Exclude<TaskFields['status'],'done'>|null;
  createdAt:number; version:number; doneAt:number|null; deletedAt:number|null;
}
interface Row {
 id:string;title:string;notes:string;status:TaskFields['status'];prev_status:TaskRecord['prevStatus'];
 context_id:string|null;project_id:string|null;time_estimate:TaskFields['timeEstimate'];energy:TaskFields['energy'];
 waiting_for:string;due:string|null;focus:string|null;urgent:number;created_at:number;updated_at:number;done_at:number|null;deleted_at:number|null;
}
const columns='id,title,notes,status,prev_status,context_id,project_id,time_estimate,energy,waiting_for,due,focus,urgent,created_at,updated_at,done_at,deleted_at';
function map(r:Row):TaskRecord{return {id:r.id,title:r.title,notes:r.notes,status:r.status,prevStatus:r.prev_status,contextId:r.context_id,projectId:r.project_id,timeEstimate:r.time_estimate,energy:r.energy,waitingFor:r.waiting_for,due:r.due,focus:r.focus,urgent:r.urgent===1,createdAt:r.created_at,version:r.updated_at,doneAt:r.done_at,deletedAt:r.deleted_at};}
export class TaskRepository {
 constructor(private db:D1Database,private userId:string){}
 async list(view:'live'|'trash',after:string|undefined,limit:number){
  const where=view==='live'?'deleted_at IS NULL':'deleted_at IS NOT NULL';
  const result=await this.db.prepare('SELECT '+columns+' FROM tasks WHERE user_id=? AND '+where+' AND (? IS NULL OR id>?) ORDER BY id LIMIT ?').bind(this.userId,after??null,after??null,limit+1).all<Row>();
  const items=result.results.slice(0,limit).map(map);
  return {items,nextCursor:result.results.length>limit?items.at(-1)?.id??null:null};
 }
 async get(id:string):Promise<TaskRecord|null>{
  const row=await this.db.prepare('SELECT '+columns+' FROM tasks WHERE user_id=? AND id=?').bind(this.userId,id).first<Row>();
  return row?map(row):null;
 }
 async create(id:string,title:string,notes:string,now:number){
  await this.db.prepare("INSERT INTO tasks(user_id,id,title,notes,status,created_at,updated_at) VALUES (?,?,?,?,'inbox',?,?)").bind(this.userId,id,title,notes,now,now).run();
  const task=await this.get(id);if(!task)throw new Error('insert unavailable');return task;
 }
 async referencesExist(fields:TaskFields){
  if(fields.contextId!==null&&!await this.db.prepare('SELECT id FROM contexts WHERE user_id=? AND id=?').bind(this.userId,fields.contextId).first())return false;
  if(fields.projectId!==null&&!await this.db.prepare("SELECT id FROM projects WHERE user_id=? AND id=? AND (status='active' OR ? IN ('done','reference'))").bind(this.userId,fields.projectId,fields.status).first())return false;
  return true;
 }
 async update(task:TaskRecord,fields:TaskFields,now:number){
  const version=Math.max(now,task.version+1);
  const completed=fields.status==='done';
  const doneAt=completed?task.doneAt??now:null;
  const prevStatus=completed&&task.status!=='done'?task.status:task.prevStatus;
  const result=await this.db.prepare('UPDATE tasks SET title=?,notes=?,status=?,prev_status=?,context_id=?,project_id=?,time_estimate=?,energy=?,waiting_for=?,due=?,focus=?,urgent=?,done_at=?,updated_at=? WHERE user_id=? AND id=? AND updated_at=? AND deleted_at IS NULL')
   .bind(fields.title,fields.notes,fields.status,prevStatus,fields.contextId,fields.projectId,fields.timeEstimate,fields.energy,fields.waitingFor,fields.due,fields.focus,fields.urgent?1:0,doneAt,version,this.userId,task.id,task.version).run();
  return result.meta.changes===1?this.get(task.id):null;
 }
 async setTrash(task:TaskRecord,deleted:boolean,now:number){
  const version=Math.max(now,task.version+1);
  const condition=deleted?'deleted_at IS NULL':'deleted_at IS NOT NULL';
  const result=await this.db.prepare('UPDATE tasks SET deleted_at=?,updated_at=? WHERE user_id=? AND id=? AND updated_at=? AND '+condition)
   .bind(deleted?now:null,version,this.userId,task.id,task.version).run();
  return result.meta.changes===1?this.get(task.id):null;
 }
}
