import {describe,it,expect,vi} from 'vitest';
import {createApiClient} from '../../../shared/api/client';
import {createRemoteWorkspace} from './remoteWorkspace';
import {decodeTask,toTask,toSnapshot,toTaskFields,type WorkspaceData} from './remoteContracts';
const context={id:'ctx1',name:'@везде',version:10};
const row={id:'task1',title:'Synthetic task',notes:'',status:'next',contextId:'ctx1',timeEstimate:'15',energy:null,projectId:null,waitingFor:'',due:null,focus:null,createdAt:100,doneAt:null,tagIds:['tag1'],urgent:false,prevStatus:null,version:101,deletedAt:null};
const tag={id:'tag1',name:'Test',version:100};
const review={checks:{},lastDone:null,version:null};
const json=(value:unknown)=>new Response(JSON.stringify(value),{status:200});
describe('GTD remote contracts',()=>{
 it('maps stable context identity and version separately from domain task',()=>{
  const remote=decodeTask(row),task=toTask(remote,[context]);
  expect(task).toMatchObject({context:'@везде',time:'15',tagIds:['tag1']});
  expect(task).not.toHaveProperty('version');
  expect(toTaskFields(task,[context])).toMatchObject({contextId:'ctx1',timeEstimate:'15',tagIds:['tag1']});
  expect(()=>toTaskFields({...task,context:'@removed'},[context])).toThrow('context_changed');
  for(const invalid of [{...row,version:'101'},{...row,urgent:null},{...row,deletedAt:undefined},{...row,tagIds:['tag1','tag1']}])expect(()=>decodeTask(invalid)).toThrow('invalid_response');
 });
 it('maps live and trash snapshots without leaking transport metadata',()=>{
  const data:WorkspaceData={tasks:[decodeTask(row)],trash:[decodeTask({...row,id:'task2',deletedAt:200})],tags:[tag],contexts:[context],projects:[],review};
  const snapshot=toSnapshot(data);
  expect(snapshot.trash?.[0]).toMatchObject({task:{id:'task2'},deletedAt:200});
  expect(snapshot.tags).toEqual([{id:'tag1',name:'Test'}]);
  expect(snapshot.review).toEqual({checks:{},lastDone:null});
  expect(()=>toSnapshot({...data,tags:[]})).toThrow('invalid_response');
  expect(()=>toSnapshot({...data,contexts:[]})).toThrow('invalid_response');
 });
 it('loads remote pages and submits task plus tags in one versioned mutation',async()=>{
  const mock=vi.fn<typeof fetch>().mockImplementation(async path=>{
   const url=String(path);
   if(url.includes('/contexts/initialize'))return json({items:[context]});
   if(url.includes('/tasks?view=live'))return json(url.includes('after=task1')?{items:[{...row,id:'task2'}],nextCursor:null}:{items:[row],nextCursor:'task1'});
   if(url.includes('/tasks?view=trash'))return json({items:[],nextCursor:null});
   if(url.endsWith('/tags'))return json({items:[tag]});
   if(url.endsWith('/projects'))return json({items:[]});
   if(url.endsWith('/review'))return json(review);
   if(url.endsWith('/tasks/task1'))return json({...row,title:'Changed',version:102});
   throw new Error('Unexpected request');
  });
  const api=createRemoteWorkspace(createApiClient(mock));
  const data=await api.load();
  expect(toSnapshot(data).tasks).toHaveLength(2);
  const t=data.tasks[0];
  const saved=await api.edit(t,{...toTask(t,data.contexts),title:'Changed'},data.contexts);
  expect(saved.version).toBe(102);
  const last=mock.mock.calls.at(-1)!;
  expect(last[0]).toBe('/api/v1/tasks/task1');
  expect(JSON.parse(String(last[1]?.body))).toMatchObject({title:'Changed',version:101,contextId:'ctx1',tagIds:['tag1']});
 });
});
