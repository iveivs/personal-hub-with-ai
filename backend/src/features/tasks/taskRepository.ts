import {parseMeta,metaPlan} from './gtdMeta';
import type {GtdMeta,GtdPatch} from '../../../../shared/gtd/model';
import type { TaskFields } from './taskSchema';

export interface TaskRecord extends TaskFields {
  id:string; gtd?:GtdMeta; tagIds:string[]; prevStatus:Exclude<TaskFields['status'],'done'>|null;
  createdAt:number; version:number; doneAt:number|null; deletedAt:number|null;
}
export interface TaskRow {
 id:string;gtd_json?:string;tag_ids:string;title:string;notes:string;status:TaskFields['status'];prev_status:TaskRecord['prevStatus'];
 context_id:string|null;project_id:string|null;time_estimate:TaskFields['timeEstimate'];energy:TaskFields['energy'];
 waiting_for:string;due:string|null;focus:string|null;urgent:number;created_at:number;updated_at:number;done_at:number|null;deleted_at:number|null;
}
export const taskColumns='id,title,notes,status,prev_status,context_id,project_id,time_estimate,energy,waiting_for,due,focus,urgent,created_at,updated_at,done_at,deleted_at,gtd_json,(SELECT json_group_array(tag_id) FROM task_tags WHERE task_tags.user_id=tasks.user_id AND task_tags.task_id=tasks.id) AS tag_ids';
export function mapTask(r:TaskRow):TaskRecord{return {id:r.id,...(r.gtd_json&&r.gtd_json!=='{}'?{gtd:parseMeta(r.gtd_json)}:{}),tagIds:JSON.parse(r.tag_ids) as string[],title:r.title,notes:r.notes,status:r.status,prevStatus:r.prev_status,contextId:r.context_id,projectId:r.project_id,timeEstimate:r.time_estimate,energy:r.energy,waitingFor:r.waiting_for,due:r.due,focus:r.focus,urgent:r.urgent===1,createdAt:r.created_at,version:r.updated_at,doneAt:r.done_at,deletedAt:r.deleted_at};}
export function taskTransition(task:TaskRecord,fields:TaskFields,now:number){
 const completed=fields.status==='done';
 return {doneAt:completed?task.doneAt??now:null,prevStatus:completed&&task.status!=='done'?task.status:task.prevStatus};
}
export class TaskRepository {
 constructor(private db:D1Database,private userId:string){}
 async list(view:'live'|'trash',after:string|undefined,limit:number){
  const where=view==='live'?'deleted_at IS NULL':'deleted_at IS NOT NULL';
  const result=await this.db.prepare('SELECT '+taskColumns+' FROM tasks WHERE user_id=? AND '+where+' AND (? IS NULL OR id>?) ORDER BY id LIMIT ?').bind(this.userId,after??null,after??null,limit+1).all<TaskRow>();
  const items=result.results.slice(0,limit).map(mapTask);
  return {items,nextCursor:result.results.length>limit?items.at(-1)?.id??null:null};
 }
 async get(id:string):Promise<TaskRecord|null>{
  const row=await this.db.prepare('SELECT '+taskColumns+' FROM tasks WHERE user_id=? AND id=?').bind(this.userId,id).first<TaskRow>();
  return row?mapTask(row):null;
 }
 private linkTags(id:string,nonce:string,ids:string[]){
  return this.db.prepare(`INSERT INTO task_tags(user_id,task_id,tag_id)
   SELECT ?,?,j.value FROM json_each(?) j
   WHERE EXISTS(SELECT 1 FROM tasks WHERE user_id=? AND id=? AND write_nonce=?)
   ON CONFLICT DO NOTHING`).bind(this.userId,id,JSON.stringify(ids),this.userId,id,nonce);
 }
 async create(id:string,title:string,notes:string,now:number,tagIds:string[]=[],status:TaskFields['status']='inbox'){
  const nonce=crypto.randomUUID();
  const results=await this.db.batch([
   this.db.prepare(`INSERT INTO tasks(user_id,id,title,notes,status,created_at,updated_at,write_nonce)
    SELECT ?,?,?,?,?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM json_each(?) j WHERE NOT EXISTS(SELECT 1 FROM tags WHERE user_id=? AND id=j.value)) ON CONFLICT(user_id,id) DO NOTHING`).bind(this.userId,id,title,notes,status,now,now,nonce,JSON.stringify(tagIds),this.userId),
   this.linkTags(id,nonce,tagIds)
  ]);
  return results[0].meta.changes===1?this.get(id):null;
 }
 async referencesExist(fields:TaskFields){
  if(fields.contextId!==null&&!await this.db.prepare('SELECT id FROM contexts WHERE user_id=? AND id=?').bind(this.userId,fields.contextId).first())return false;
  if(fields.projectId!==null&&!await this.db.prepare("SELECT id FROM projects WHERE user_id=? AND id=? AND (status='active' OR ? IN ('done','reference'))").bind(this.userId,fields.projectId,fields.status).first())return false;
  return true;
 }
 async update(task:TaskRecord,fields:TaskFields,now:number,tagIds?:string[],patch?:GtdPatch){
  const version=Math.max(now,task.version+1),nonce=crypto.randomUUID();
  const {doneAt,prevStatus}=taskTransition(task,fields,now);
  const guard='EXISTS(SELECT 1 FROM tasks WHERE user_id=? AND id=? AND write_nonce=?)';
  const plan=metaPlan(this.db,this.userId,task,patch,fields.status==='done'&&task.status!=='done',now,guard,[this.userId,task.id,nonce]);
  const statement=this.db.prepare(`UPDATE tasks SET title=?,notes=?,status=?,prev_status=?,context_id=?,project_id=?,time_estimate=?,energy=?,waiting_for=?,due=?,focus=?,urgent=?,done_at=?,updated_at=?,write_nonce=?,gtd_json=coalesce(?,gtd_json)
   WHERE user_id=? AND id=? AND updated_at=? AND deleted_at IS NULL
   AND NOT EXISTS(SELECT 1 FROM json_each(?) j WHERE NOT EXISTS(SELECT 1 FROM tags WHERE user_id=? AND id=j.value))`)
   .bind(fields.title,fields.notes,fields.status,prevStatus,fields.contextId,fields.projectId,fields.timeEstimate,fields.energy,fields.waitingFor,fields.due,fields.focus,fields.urgent?1:0,doneAt,version,nonce,plan.json,this.userId,task.id,task.version,JSON.stringify(tagIds??[]),this.userId);
  if(tagIds===undefined&&!plan.writes.length){
   const result=await statement.run();return result.meta.changes===1?this.get(task.id):null;
  }
  const results=await this.db.batch([
   statement,
   ...(tagIds===undefined?[]:[this.db.prepare('DELETE FROM task_tags WHERE user_id=? AND task_id=? AND tag_id NOT IN (SELECT value FROM json_each(?)) AND EXISTS(SELECT 1 FROM tasks WHERE user_id=? AND id=? AND write_nonce=?)').bind(this.userId,task.id,JSON.stringify(tagIds),this.userId,task.id,nonce),
   this.linkTags(task.id,nonce,tagIds)]),...plan.writes
  ]);
  return results[0].meta.changes===1?this.get(task.id):null;
 }
 async setTrash(task:TaskRecord,deleted:boolean,now:number){
  const version=Math.max(now,task.version+1);
  const condition=deleted?'deleted_at IS NULL':"deleted_at IS NOT NULL AND (project_id IS NULL OR status IN ('done','reference') OR EXISTS(SELECT 1 FROM projects WHERE projects.user_id=tasks.user_id AND projects.id=tasks.project_id AND projects.status='active'))";
  const result=await this.db.prepare('UPDATE tasks SET deleted_at=?,updated_at=? WHERE user_id=? AND id=? AND updated_at=? AND '+condition)
   .bind(deleted?now:null,version,this.userId,task.id,task.version).run();
  return result.meta.changes===1?this.get(task.id):null;
 }

 async setTag(task:TaskRecord,tagId:string,linked:boolean){
  if(linked){
   const r=await this.db.prepare('INSERT INTO task_tags(user_id,task_id,tag_id) SELECT ?,?,? WHERE EXISTS(SELECT 1 FROM tasks WHERE user_id=? AND id=? AND updated_at=? AND deleted_at IS NULL) AND EXISTS(SELECT 1 FROM tags WHERE user_id=? AND id=?) ON CONFLICT DO NOTHING').bind(this.userId,task.id,tagId,this.userId,task.id,task.version,this.userId,tagId).run();
   if(r.meta.changes!==1)return null;
  }else{
   const r=await this.db.prepare('DELETE FROM task_tags WHERE user_id=? AND task_id=? AND tag_id=? AND EXISTS(SELECT 1 FROM tasks WHERE user_id=? AND id=? AND updated_at=? AND deleted_at IS NULL)').bind(this.userId,task.id,tagId,this.userId,task.id,task.version).run();
   if(r.meta.changes!==1)return null;
  }
  return this.get(task.id);
 }
}
