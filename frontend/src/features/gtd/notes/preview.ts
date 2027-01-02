import {noteFieldsValid,noteTitle,type Note,type NoteCommand,type NoteReceipt,type NotePreview} from '../../../../../shared/gtd/notes';
import type {TaskSnapshot} from '../model/tags';
import {createInboxTask} from '../model/taskOperations';
import {createProject,getProjects} from '../model/workspace';
export function previewNoteChange(snapshot:TaskSnapshot,cmd:NoteCommand,now:number):{snapshot:TaskSnapshot;result:NoteReceipt|NotePreview}{
 const notes=snapshot.notes??[],a=cmd.action,id=a.kind==='create'?cmd.operationId:a.id,n=notes.find(x=>x.id===id);
 if(a.kind==='create'){
  if(!noteFieldsValid(a.fields))throw Error('invalid_note');
  if(n){if(JSON.stringify(a.fields)!==JSON.stringify({title:n.title,text:n.text,tags:n.tags,taskId:n.taskId,projectId:n.projectId}))throw Error('conflict');return {snapshot,result:{id,version:n.version,relatedId:null}};}
 }else if(!n||n.version!==a.version||(a.kind==='restore')!==(n.deletedAt!==null))throw Error('conflict');
 if(a.kind==='trash'&&!cmd.confirmationToken)return {snapshot,result:{id,title:noteTitle(n!),version:n!.version,confirmationToken:crypto.randomUUID(),expiresAt:now+300000}};
 const version=Math.max(now,(n?.version??0)+1);
 let relatedId:string|null=null,next:Note;
 if(a.kind==='create'||a.kind==='edit'){
  if(!noteFieldsValid(a.fields)||a.fields.taskId&&a.fields.taskId!==n?.taskId&&!snapshot.tasks.some(t=>t.id===a.fields.taskId)||a.fields.projectId&&a.fields.projectId!==n?.projectId&&!getProjects(snapshot).some(p=>p.id===a.fields.projectId))throw Error('invalid_note');
  next={...a.fields,id,createdAt:n?.createdAt??now,version,deletedAt:null};
 }else if(a.kind==='trash'||a.kind==='restore')next={...n!,version,deletedAt:a.kind==='trash'?now:null};
 else if(a.kind==='createTask'){
  if(n!.taskId)throw Error('conflict');
  relatedId=cmd.operationId;
  snapshot={...snapshot,tasks:[...snapshot.tasks,createInboxTask(a.title,{id:relatedId,now})]};next={...n!,taskId:relatedId,version};
 }else{
  if(n!.projectId)throw Error('conflict');
  relatedId=cmd.operationId;snapshot=createProject(snapshot,relatedId,a.title,'',now);next={...n!,projectId:relatedId,version};
 }
 return {snapshot:{...snapshot,notes:[...notes.filter(x=>x.id!==id),next]},result:{id,version,relatedId}};
}
