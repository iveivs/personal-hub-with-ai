import {describe,it,expect} from 'vitest';
import {previewNoteChange} from './preview';
import {emptyNote,matchesNote} from '../../../../../shared/gtd/notes';
describe('standalone notes preview',()=>{
 it('keeps content and links atomically in one preview snapshot; does not create tasks on capture',()=>{
  const c=previewNoteChange({tasks:[],tags:[]},{operationId:'note',action:{kind:'create',fields:{...emptyNote(),text:'Идея',tags:['Учёба']}}},1);
  expect(c.snapshot.tasks).toHaveLength(0);expect(matchesNote(c.snapshot.notes![0],'ИДЕЯ','учёба')).toBe(true);
  const a=previewNoteChange(c.snapshot,{operationId:'task',action:{kind:'createTask',id:'note',version:1,title:'Шаг'}},2);
  expect(a.snapshot.notes![0]).toMatchObject({text:'Идея',taskId:'task'});expect(a.snapshot.tasks[0].notes).toBe('');
  const p=previewNoteChange(a.snapshot,{operationId:'project',action:{kind:'createProject',id:'note',version:2,title:'Проект'}},3);
  expect(p.snapshot.notes![0].projectId).toBe('project');expect(p.snapshot.projects).toHaveLength(1);
 });
});
