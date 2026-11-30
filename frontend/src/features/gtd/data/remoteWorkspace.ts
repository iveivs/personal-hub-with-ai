import {apiClient,collectPages,decodePage,objectValue,ApiError} from '../../../shared/api/client';
import {decodeTask,decodeTag,decodeProject,decodeReview,decodeItems,toTaskFields,type WorkspaceData,type RemoteTask,type RemoteTag,type RemoteProject,type RemoteReview} from './remoteContracts';
import type {Task} from '../model/task';
import type {ReviewStepId} from '../model/review';

const root='/api/v1';
const enc=encodeURIComponent;
export function createRemoteWorkspace(client=apiClient){
 const request=client.request;
 const tags=(kind:'tags'|'contexts')=>root+'/'+kind;
 const loadTasks=(view:'live'|'trash',signal?:AbortSignal)=>collectPages(cursor=>request(root+'/tasks?view='+view+'&limit=100'+(cursor?'&after='+enc(cursor):''),decodePage(decodeTask),{signal}));
 async function load(signal?:AbortSignal):Promise<WorkspaceData>{
  const contexts=await request(root+'/contexts/initialize',decodeItems(decodeTag),{method:'POST',signal});
  const [tasks,trash,tags,projects,review]=await Promise.all([
   loadTasks('live',signal),loadTasks('trash',signal),
   request(root+'/tags',decodeItems(decodeTag),{signal}),
   request(root+'/projects',decodeItems(decodeProject),{signal}),
   request(root+'/review',decodeReview,{signal})
  ]);
  return {tasks,trash,tags,contexts,projects,review};
 }
 return {
  load,
  add:(title:string,tagIds:readonly string[]=[])=>request(root+'/tasks',decodeTask,{method:'POST',body:{title,tagIds}}),
  edit:(previous:RemoteTask,next:Task,contexts:readonly RemoteTag[])=>request(root+'/tasks/'+enc(previous.id),decodeTask,{method:'PATCH',body:{version:previous.version,...toTaskFields(next,contexts)}}),
  trash:(task:RemoteTask,restore=false)=>request(root+'/tasks/'+enc(task.id)+(restore?'/restore':'/trash'),decodeTask,{method:'POST',body:{version:task.version}}),
  createTag:(kind:'tags'|'contexts',name:string)=>request(tags(kind),decodeTag,{method:'POST',body:{name}}),
  renameTag:(kind:'tags'|'contexts',tag:RemoteTag,name:string)=>request(tags(kind)+'/'+enc(tag.id),decodeTag,{method:'PATCH',body:{version:tag.version,name}}),
  removeTag:(kind:'tags'|'contexts',tag:RemoteTag)=>request(tags(kind)+'/'+enc(tag.id)+'/remove',value=>{if(objectValue(value).removed!==true)throw new ApiError(502,'invalid_response');return true;},{method:'POST',body:{version:tag.version}}),
  createProject:(title:string,outcome:string)=>request(root+'/projects',decodeProject,{method:'POST',body:{title,outcome}}),
  updateProject:(project:RemoteProject,changes:Partial<Pick<RemoteProject,'title'|'outcome'|'status'>>)=>request(root+'/projects/'+enc(project.id),decodeProject,{method:'PATCH',body:{version:project.version,...changes}}),
  addStep:(projectId:string,title:string)=>request(root+'/projects/'+enc(projectId)+'/steps',decodeTask,{method:'POST',body:{title}}),
  convert:(task:RemoteTask,title:string,outcome:string,first:string)=>request(root+'/projects/from-inbox',value=>{const r=objectValue(value);return {task:decodeTask(r.task),project:decodeProject(r.project)};},{method:'POST',body:{taskId:task.id,version:task.version,title,outcome,first}}),
  reviewStep:(review:RemoteReview,step:ReviewStepId,checked:boolean)=>request(root+'/review',decodeReview,{method:'PATCH',body:{version:review.version,step,checked}}),
  reviewReset:(review:RemoteReview)=>request(root+'/review/reset',decodeReview,{method:'POST',body:{version:review.version}}),
  reviewFinish:(review:RemoteReview)=>request(root+'/review/finish',decodeReview,{method:'POST',body:{version:review.version}}),
 };
}
export const remoteWorkspace=createRemoteWorkspace();
