import {describe,it,expect,vi} from 'vitest';
import {createRemoteActions} from './remoteActions';
import {remoteWorkspace} from '../data/remoteWorkspace';
import {decodeTask,type WorkspaceData} from '../data/remoteContracts';
const task=decodeTask({id:'t',title:'Original',notes:'',status:'inbox',contextId:null,timeEstimate:null,energy:null,projectId:null,waitingFor:'',due:null,focus:null,createdAt:100,doneAt:null,tagIds:[],urgent:false,prevStatus:null,version:101,deletedAt:null});
const data:WorkspaceData={tasks:[task],trash:[],tags:[],contexts:[{id:'c',name:'@везде',version:10}],projects:[],review:{checks:{},lastDone:null,version:null}};
describe('remote GTD actions',()=>{
 it('refuses stale editor version before making network request',async()=>{
  const edit=vi.spyOn(remoteWorkspace,'edit').mockResolvedValue(task);
  const state=createRemoteActions(data,async command=>{try{return await command();}catch{return null;}},null,false);
  expect(await state.edit('t',{title:'Changed',notes:''},100)).toBe(false);
  expect(edit).not.toHaveBeenCalled();
  expect(await state.edit('t',{title:'Changed',notes:''},101)).toBe(true);
  expect(edit).toHaveBeenCalledWith(task,expect.objectContaining({title:'Changed'}),data.contexts);
  edit.mockRestore();
 });
 it('does not report success until server confirms and preserves rejection',async()=>{
  const add=vi.spyOn(remoteWorkspace,'add').mockRejectedValue(new Error('offline'));
  const state=createRemoteActions(data,async command=>{try{return await command();}catch{return null;}},null,false);
  expect(await state.add('New')).toBe(false);
  add.mockResolvedValue(task);
  expect(await state.add('New')).toBe(true);
  add.mockRestore();
 });
});
