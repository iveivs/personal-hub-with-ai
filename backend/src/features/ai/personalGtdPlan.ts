import {metaPlan,validMetaChange} from '../tasks/gtdMeta';
import {defaultGtd,planMeta,type GtdPatch} from '../../../../shared/gtd/model';
import {TaskRepository,taskTransition,type TaskRecord} from '../tasks/taskRepository';
import {validTask,type TaskFields} from '../tasks/taskSchema';
import {ProjectRepository} from '../workspace/projectRepository';
import {CatalogueRepository} from '../workspace/catalogueRepository';
import {catalogueKey,cleanCatalogueName,protectedContext} from '../workspace/catalogueRoutes';
import type {GtdActionV2,GtdEntity} from './personalGtdSchema';

type Value=string|number|null;
export type Plan={
 entity:GtdEntity;id:string;relatedId:string|null;removed:boolean;
 condition:string;args:Value[];writes:D1PreparedStatement[];protected:boolean;
 preview:Record<string,unknown>|null;snapshot:string|null
};
// The existing repositories supply records and domain rules. Explicit guarded D1
// statements extend that model with one atomic admission/receipt for MCP.
export async function planGtd(db:D1Database,user:string,a:GtdActionV2,now:number,request:string):Promise<Plan|400|404|409>{
 const tasks=new TaskRepository(db,user),projects=new ProjectRepository(db,user);
 const p:Plan={entity:'tasks',id:crypto.randomUUID(),relatedId:null,removed:false,condition:'1=1',args:[],writes:[],protected:false,preview:null,snapshot:null};
 const guard='EXISTS(SELECT 1 FROM ph26_gtd_changes WHERE request_id=?)';
 const require=(sql:string,...args:Value[])=>{p.condition+=' AND ('+sql+')';p.args.push(...args);};
 const write=(sql:string,...args:Value[])=>p.writes.push(db.prepare(sql+' AND '+guard).bind(...args,request));
 const insert=(sql:string,...args:Value[])=>p.writes.push(db.prepare(sql+' WHERE '+guard).bind(...args,request));
 const hasVersion=(table:GtdEntity,id:string,version:number,more='')=>require('EXISTS(SELECT 1 FROM '+table+' WHERE user_id=? AND id=? AND updated_at=? '+more+')',user,id,version);
 const validTags=(ids:string[])=>require('NOT EXISTS(SELECT 1 FROM json_each(?) j WHERE NOT EXISTS(SELECT 1 FROM tags WHERE user_id=? AND id=j.value))',JSON.stringify(ids),user);
 const references=(f:TaskFields)=>{
  if(f.contextId!==null)require('EXISTS(SELECT 1 FROM contexts WHERE user_id=? AND id=?)',user,f.contextId);
  if(f.projectId!==null)require("EXISTS(SELECT 1 FROM projects WHERE user_id=? AND id=? AND (status='active' OR ? IN ('done','reference')))",user,f.projectId,f.status);
 };
 const linkTags=(id:string,ids:string[])=>write('INSERT INTO task_tags(user_id,task_id,tag_id) SELECT ?,?,j.value FROM json_each(?) j WHERE 1=1',user,id,JSON.stringify(ids));
 const short=(t:TaskRecord)=>({title:t.title,status:t.status,due:t.due,focus:t.focus});
 const taskValues=(f:TaskFields)=>[f.title,f.notes,f.status,f.contextId,f.projectId,f.timeEstimate,f.energy,f.waitingFor,f.due,f.focus,f.urgent?1:0];
 const createTask=(f:TaskFields,ids:string[],meta?:GtdPatch)=>{
  references(f);validTags(ids);
  insert('INSERT INTO tasks(user_id,id,title,notes,status,context_id,project_id,time_estimate,energy,waiting_for,due,focus,urgent,created_at,updated_at,done_at,prev_status,gtd_json) SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?',user,p.id,...taskValues(f),now,now,f.status==='done'?now:null,f.status==='done'?'inbox':null,meta?JSON.stringify(planMeta(defaultGtd(),meta,false,now,crypto.randomUUID()).meta):'{}');
  linkTags(p.id,ids);
 };
 if(a.kind==='taskCreate'){
  const {tagIds,gtd,...fields}=a.fields as typeof a.fields & {gtd?:GtdPatch};
  const f:TaskFields={notes:'',status:'inbox',contextId:null,projectId:null,timeEstimate:null,energy:null,waitingFor:'',due:null,focus:null,urgent:false,...fields};
  if(!validTask(f)||!await tasks.referencesExist(f))return 400;
  if(gtd?.repeat&&(f.status!=='next'||gtd.repeat.start<new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Moscow'}).format(new Date(now))))return 400;
  createTask(f,tagIds,gtd);return p;
 }
 if(a.kind==='taskEdit'||a.kind==='taskComplete'||a.kind==='taskReopen'||a.kind==='taskTrash'||a.kind==='taskRestore'){
  const t=await tasks.get(a.id);if(!t)return 404;
  if(t.version!==a.version)return 409;
  p.id=t.id;
  const restoring=a.kind==='taskRestore';
  if(restoring!==(t.deletedAt!==null))return 409;
  hasVersion('tasks',t.id,t.version,restoring?'AND deleted_at IS NOT NULL':'AND deleted_at IS NULL');
  const v=Math.max(now,t.version+1);
  if(a.kind==='taskTrash'||restoring){
   if(restoring){if(!await tasks.referencesExist(t))return 409;references(t);}
   if(a.kind==='taskTrash'){p.protected=true;p.preview={kind:a.kind,entity:p.entity,id:t.id,version:t.version,before:short(t),after:null,affectedTasks:1};}
   write('UPDATE tasks SET deleted_at=?,updated_at=? WHERE user_id=? AND id=? AND updated_at=?',restoring?null:now,v,user,t.id,t.version);
   return p;
  }
  if(a.kind==='taskReopen'&&t.status!=='done')return 409;
  const patch=a.kind==='taskEdit'?a.fields:{status:a.kind==='taskComplete'?'done' as const:(t.prevStatus??'next')};
  if(!Object.keys(patch).length)return 400;
  const {tagIds,gtd,...fields}=patch as typeof patch & {tagIds?:string[];gtd?:GtdPatch};
  const f={...t,...fields};
  if(!validTask(f)||!validMetaChange(t,f.status,gtd,now)||!await tasks.referencesExist(f))return 400;
  references(f);if(tagIds!==undefined)validTags(tagIds);
  const {doneAt,prevStatus}=taskTransition(t,f,now);
  const oldRule=t.gtd?.repeat;
  const newRule=gtd?.repeat;
  const changedRule=newRule!==undefined&&(newRule===null?!!oldRule:!oldRule||newRule.unit!==oldRule.unit||newRule.every!==oldRule.every||newRule.start!==oldRule.start);
  p.protected=t.due!==f.due||t.focus!==f.focus||changedRule&&!!oldRule;
  if(changedRule&&oldRule)p.snapshot=JSON.stringify(oldRule);
  const recurrence=metaPlan(db,user,t,gtd,f.status==='done'&&t.status!=='done',now,guard,[request]);
  if(p.protected)p.preview={kind:a.kind,entity:p.entity,id:t.id,version:t.version,before:short(t),after:short(f),affectedTasks:1,...(changedRule?{repeatBefore:oldRule??null,repeatAfter:newRule??null}:{})};
  write('UPDATE tasks SET title=?,notes=?,status=?,context_id=?,project_id=?,time_estimate=?,energy=?,waiting_for=?,due=?,focus=?,urgent=?,prev_status=?,done_at=?,updated_at=?,gtd_json=coalesce(?,gtd_json) WHERE user_id=? AND id=? AND updated_at=?',...taskValues(f),prevStatus,doneAt,v,recurrence.json,user,t.id,t.version);
  if(tagIds!==undefined){
   write('DELETE FROM task_tags WHERE user_id=? AND task_id=? AND tag_id NOT IN (SELECT value FROM json_each(?))',user,t.id,JSON.stringify(tagIds));
   write('INSERT INTO task_tags(user_id,task_id,tag_id) SELECT ?,?,j.value FROM json_each(?) j WHERE NOT EXISTS(SELECT 1 FROM task_tags WHERE user_id=? AND task_id=? AND tag_id=j.value)',user,t.id,JSON.stringify(tagIds),user,t.id);
  }
  p.writes.push(...recurrence.writes);
  return p;
 }
 if(a.kind==='projectCreate'||a.kind==='projectConvert'){
  p.entity='projects';
  require('(SELECT count(*) FROM projects WHERE user_id=?)<1000',user);
  if(a.kind==='projectCreate'){
   insert("INSERT INTO projects(user_id,id,title,outcome,status,created_at,updated_at) SELECT ?,?,?,?,'active',?,?",user,p.id,a.fields.title,a.fields.outcome,now,now);
  }else{
   const t=await tasks.get(a.id);if(!t||t.deletedAt!==null)return 404;
   if(t.status!=='inbox'||t.version!==a.version)return 409;
   hasVersion('tasks',t.id,t.version,"AND status='inbox' AND deleted_at IS NULL");
   p.relatedId=t.id;
   insert("INSERT INTO projects(user_id,id,title,outcome,status,created_at,updated_at) SELECT ?,?,?,?,'active',?,?",user,p.id,a.title,a.outcome,now,now);
   write("UPDATE tasks SET title=?,status='next',project_id=?,updated_at=?,done_at=NULL WHERE user_id=? AND id=? AND updated_at=?",a.first,p.id,Math.max(now,t.version+1),user,t.id,t.version);
  }
  return p;
 }
 if(a.kind==='projectEdit'||a.kind==='projectStep'){
  const project=await projects.get(a.id);if(!project)return 404;
  if(project.version!==a.version)return 409;
  hasVersion('projects',project.id,project.version,a.kind==='projectStep'?"AND status='active'":'');
  if(a.kind==='projectStep'){
   if(project.status!=='active')return 409;
   createTask({title:a.title,notes:'',status:'next',contextId:null,projectId:project.id,timeEstimate:null,energy:null,waitingFor:'',due:null,focus:null,urgent:false},[]);
  }else{
   if(!Object.keys(a.fields).length)return 400;
   const f={...project,...a.fields};p.id=project.id;p.entity='projects';
   if(f.status!=='active')require("NOT EXISTS(SELECT 1 FROM tasks WHERE user_id=? AND project_id=? AND deleted_at IS NULL AND status NOT IN ('done','reference'))",user,p.id);
   write('UPDATE projects SET title=?,outcome=?,status=?,updated_at=? WHERE user_id=? AND id=? AND updated_at=?',f.title,f.outcome,f.status,Math.max(now,project.version+1),user,p.id,project.version);
  }
  return p;
 }
 // Only these two fixed, validated table names can reach SQL.
 if(a.kind==='catalogueCreate'||a.kind==='catalogueRename'||a.kind==='catalogueRemove'){
  const table=a.entity;p.entity=table;
  const repo=new CatalogueRepository(db,user,table);
  if(a.kind==='catalogueCreate'){
   const name=cleanCatalogueName(table,a.name);if(!name)return 400;
   require('(SELECT count(*) FROM '+table+' WHERE user_id=?)<1000 AND NOT EXISTS(SELECT 1 FROM '+table+' WHERE user_id=? AND name_key=?)',user,user,catalogueKey(name));
   insert('INSERT INTO '+table+'(user_id,id,name,name_key,created_at,updated_at) SELECT ?,?,?,?,?,?',user,p.id,name,catalogueKey(name),now,now);return p;
  }
  const item=await repo.get(a.id);if(!item)return 404;
  if(item.version!==a.version||protectedContext(table,item.name))return 409;
  p.id=item.id;hasVersion(table,p.id,item.version);
  if(a.kind==='catalogueRename'){
   const name=cleanCatalogueName(table,a.name);if(!name||protectedContext(table,name))return 400;
   require('NOT EXISTS(SELECT 1 FROM '+table+' WHERE user_id=? AND name_key=? AND id<>?)',user,catalogueKey(name),p.id);
   write('UPDATE '+table+' SET name=?,name_key=?,updated_at=? WHERE user_id=? AND id=? AND updated_at=?',name,catalogueKey(name),Math.max(now,item.version+1),user,p.id,item.version);return p;
  }
  // Existing browser semantics detach linked tasks but permanently remove the catalogue entry.
  // Bind the complete affected ID/version snapshot, including trash, to the preview and CAS.
  const snapshotSql=table==='contexts'?
   'SELECT id,updated_at FROM tasks WHERE user_id=? AND context_id=? ORDER BY id LIMIT 1001':
   'SELECT t.id,t.updated_at FROM tasks t JOIN task_tags l ON l.user_id=t.user_id AND l.task_id=t.id WHERE t.user_id=? AND l.tag_id=? ORDER BY t.id LIMIT 1001';
  const expr='(SELECT json_group_array(json_array(id,updated_at)) FROM ('+snapshotSql+'))';
  const snap=await db.prepare('SELECT '+expr+' AS value').bind(user,p.id).first<{value:string}>();
  if(!snap)return 409;
  const count=(JSON.parse(snap.value) as unknown[]).length;
  if(count>1000)return 409; // bulk operation requires a separate plan
  p.snapshot=snap.value;require(expr+'=?',user,p.id,snap.value);
  p.protected=true;p.removed=true;
  p.preview={kind:a.kind,entity:p.entity,id:p.id,version:item.version,before:{name:item.name},after:null,affectedTasks:count,permanent:true};
  write('DELETE FROM '+table+' WHERE user_id=? AND id=? AND updated_at=?',user,p.id,item.version);
  return p;
 }
 return 400;
}
