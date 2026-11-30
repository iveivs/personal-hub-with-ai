import {ApiError,objectValue} from '../../../shared/api/client';
import type {Task} from '../model/task';
import type {TaskSnapshot,Tag} from '../model/tags';
import type {Project} from '../model/workspace';
import type {Review} from '../model/review';
import {isTask,isTag,isProject,isReview} from './validators';

export type RemoteTask=Omit<Task,'context'|'time'|'prevStatus'> & {
 contextId:string|null;timeEstimate:Task['time'];prevStatus:NonNullable<Task['prevStatus']>|null;
 version:number;deletedAt:number|null;tagIds:string[];urgent:boolean;
};
export type RemoteTag=Tag & {version:number};
export type RemoteProject=Project & {version:number};
export type RemoteReview=Review & {version:number|null};
export interface WorkspaceData{
 tasks:RemoteTask[];trash:RemoteTask[];tags:RemoteTag[];
 contexts:RemoteTag[];projects:RemoteProject[];review:RemoteReview;
}
const fail=():never=>{throw new ApiError(502,'invalid_response');};
const version=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
export function decodeTask(value:unknown):RemoteTask{
 const r=objectValue(value);
 if(!version(r.version)||!(r.deletedAt===null||version(r.deletedAt))||!Array.isArray(r.tagIds)||typeof r.urgent!=='boolean'||r.prevStatus===undefined||!isTask({...r,context:r.contextId,time:r.timeEstimate,prevStatus:r.prevStatus??undefined}))return fail();
 return r as unknown as RemoteTask;
}
export function decodeTag(value:unknown):RemoteTag{
 const r=objectValue(value);if(!isTag(r)||!version(r.version))return fail();return r as unknown as RemoteTag;
}
export function decodeProject(value:unknown):RemoteProject{
 const r=objectValue(value);if(!isProject(r)||!version(r.version))return fail();return r as unknown as RemoteProject;
}
export function decodeReview(value:unknown):RemoteReview{
 const r=objectValue(value);if(!isReview(r)||!(r.version===null||version(r.version)))return fail();return r as unknown as RemoteReview;
}
export function decodeItems<T>(decode:(v:unknown)=>T){
 return (value:unknown):T[]=>{const r=objectValue(value);if(!Array.isArray(r.items))return fail();return r.items.map(decode);};
}
export function toTask(row:RemoteTask,contexts:readonly RemoteTag[]):Task{
 const {contextId,timeEstimate,prevStatus,version:_,deletedAt:__,...task}=row;
 const context=contextId===null?null:contexts.find(c=>c.id===contextId)?.name;
 if(context===undefined)return fail();
 return {...task,context,time:timeEstimate,...(prevStatus===null?{}:{prevStatus})};
}
export function toSnapshot(data:WorkspaceData):TaskSnapshot{
 const tasks=data.tasks.map(t=>toTask(t,data.contexts));
 const trash=data.trash.map(row=>{
  if(row.deletedAt===null)return fail();
  return {task:toTask(row,data.contexts),deletedAt:row.deletedAt};
 });
 if(data.tasks.some(t=>t.deletedAt!==null)||new Set([...tasks.map(t=>t.id),...trash.map(t=>t.task.id)]).size!==tasks.length+trash.length)return fail();
 const tags=data.tags.map(({id,name})=>({id,name}));
 const projects=data.projects.map(({version:_,...p})=>p);
 if(!data.contexts.some(c=>c.name==='@везде'))return fail();
 if(tasks.some(t=>t.tagIds?.some(id=>!tags.some(tag=>tag.id===id))||t.projectId!==null&&!projects.some(p=>p.id===t.projectId)))return fail();
 return {tasks,trash,tags,projects,contexts:data.contexts.map(c=>c.name),review:{checks:data.review.checks,lastDone:data.review.lastDone}};
}
export function toTaskFields(task:Task,contexts:readonly RemoteTag[]){
 const contextId=task.context===null?null:contexts.find(c=>c.name===task.context)?.id;
 if(contextId===undefined)throw new ApiError(409,'context_changed');
 return {title:task.title,notes:task.notes,status:task.status,contextId,projectId:task.projectId,timeEstimate:task.time,energy:task.energy,waitingFor:task.waitingFor,due:task.due,focus:task.focus,urgent:task.urgent??false,tagIds:task.tagIds??[]};
}
