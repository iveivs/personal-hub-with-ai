import {ApiError} from '../../../shared/api/client';
import {remoteWorkspace} from '../data/remoteWorkspace';
import {toSnapshot,toTask,type WorkspaceData} from '../data/remoteContracts';
import {changeTaskStatus,toggleTaskCompletion} from './taskOperations';
import {updateTask} from './taskLifecycle';
import {processTask,localDate} from './processing';
import type {TaskActions} from './TaskProvider';
import type {GtdPatch} from '../../../../../shared/gtd/model';
import type {Task} from './task';
import type {WorkspaceCommand} from './useRemoteWorkspace';

type Runner=<T>(command:WorkspaceCommand<T>)=>Promise<T|null>;
function requireItem<T>(item:T|undefined):T{
 if(!item)throw new ApiError(404,'not_found');return item;
}
function versioned<T extends {version:number}>(item:T,expected?:number):T{
 if(expected!==undefined&&item.version!==expected)throw new ApiError(409,'conflict');return item;
}
export function createRemoteActions(data:WorkspaceData,run:Runner,error:string|null,busy:boolean):TaskActions{
 const snapshot=toSnapshot(data);
 const task=(id:string)=>requireItem(data.tasks.find(t=>t.id===id));
 const project=(id:string)=>requireItem(data.projects.find(p=>p.id===id));
 const tag=(id:string)=>requireItem(data.tags.find(t=>t.id===id));
 const context=(name:string)=>requireItem(data.contexts.find(c=>c.name===name));
 const perform=async(command:WorkspaceCommand)=>await run(command)!==null;
 const transform=(id:string,change:(t:Task)=>Task,expected?:number,patch?:GtdPatch)=>perform(()=>{
  const previous=versioned(task(id),expected);
  const next=change(toTask(previous,data.contexts));
  return patch?remoteWorkspace.edit(previous,next,data.contexts,patch):remoteWorkspace.edit(previous,next,data.contexts);
 });
 return {
  ...snapshot,mode:'server',busy,error,
  getVersion:(kind,id)=>kind==='task'?data.tasks.find(t=>t.id===id)?.version:kind==='project'?data.projects.find(p=>p.id===id)?.version:kind==='tag'?data.tags.find(t=>t.id===id)?.version:data.contexts.find(c=>c.name===id)?.version,
  add:(title,ids=[],status,operationId)=>perform(()=>remoteWorkspace.add(title,ids,status,operationId)),
  edit:(id,changes,expected)=>transform(id,t=>updateTask(snapshot,t,changes,Date.now()),expected,changes.gtdPatch),
  toggle:id=>transform(id,t=>toggleTaskCompletion(t,Date.now())),
  process:(id,title,decision,expected)=>transform(id,t=>processTask(t,title,decision,Date.now()),expected),
  returnToInbox:id=>transform(id,t=>changeTaskStatus(t,'inbox',Date.now())),
  toggleFocus:id=>transform(id,t=>({...t,focus:t.focus===localDate()?null:localDate()})),
  trashItems:ids=>perform(async()=>{
   let saved=0;
   for(const id of new Set(ids)){
    try{await remoteWorkspace.trash(task(id));saved++;}
    catch(error){if(saved>0&&!(error instanceof ApiError&&error.status===401))throw new ApiError(409,'partial_trash');throw error;}
   }
   return true;
  }),
  restore:id=>perform(()=>remoteWorkspace.trash(requireItem(data.trash.find(t=>t.id===id)),true)),
  reviewCheck:id=>perform(()=>remoteWorkspace.reviewStep(data.review,id,!data.review.checks[id])),
  reviewReset:()=>perform(()=>remoteWorkspace.reviewReset(data.review)),
  reviewFinish:()=>perform(()=>remoteWorkspace.reviewFinish(data.review)),
  createProject:(title,outcome)=>perform(()=>remoteWorkspace.createProject(title,outcome)),
  editProject:(id,title,outcome,expected)=>perform(()=>remoteWorkspace.updateProject(versioned(project(id),expected),{title,outcome})),
  addProjectStep:(id,title)=>perform(()=>remoteWorkspace.addStep(id,title)),
  convertToProject:(id,title,outcome,first,expected)=>perform(()=>remoteWorkspace.convert(versioned(task(id),expected),title,outcome,first)),
  setProjectStatus:(id,status)=>perform(()=>remoteWorkspace.updateProject(project(id),{status})),
  changeContext:(old,name,expected)=>perform(()=>{
   if(old===null&&name!==null)return remoteWorkspace.createTag('contexts',name);
   const item=versioned(context(old??''),expected);
   return name===null?remoteWorkspace.removeTag('contexts',item):remoteWorkspace.renameTag('contexts',item,name);
  }),
  createTag:async name=>(await run(()=>remoteWorkspace.createTag('tags',name)))?.id??null,
  renameTag:(id,name,expected)=>perform(()=>remoteWorkspace.renameTag('tags',versioned(tag(id),expected),name)),
  deleteTag:id=>perform(()=>remoteWorkspace.removeTag('tags',tag(id)))
 };
}
