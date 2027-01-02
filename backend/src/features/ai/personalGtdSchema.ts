import {gtdPatch} from '../tasks/gtdMeta';
import {z} from 'zod';
import {taskDate,taskStatus,taskFields,taskIdSchema,createTaskSchema,updateTaskSchema} from '../tasks/taskSchema';
import {projectCreateSchema,projectPatchSchema} from '../workspace/projectRoutes';
import {catalogueName} from '../workspace/catalogueRoutes';

export const entitySchema=z.enum(['tasks','projects','contexts','tags']);
const version=z.number().int().nonnegative();
const target={id:taskIdSchema,version};
const catalogue=z.enum(['contexts','tags']);
const taskCreate=taskFields.partial().extend({title:createTaskSchema.shape.title,tagIds:createTaskSchema.shape.tagIds});
const taskEdit=updateTaskSchema.omit({version:true});
const title=projectCreateSchema.shape.title;
export const readGtd=z.object({
 entity:entitySchema,after:taskIdSchema.optional(),limit:z.number().int().min(1).max(10).default(10),
 view:z.enum(['live','trash']).optional(),status:taskStatus.optional(),projectId:taskIdSchema.nullable().optional(),
 contextId:taskIdSchema.nullable().optional(),tagId:taskIdSchema.optional(),urgent:z.boolean().optional(),
 dateField:z.enum(['due','focus']).optional(),from:taskDate.optional(),to:taskDate.optional(),
 projectStatus:z.enum(['active','done']).optional(),text:z.string().trim().min(1).max(200).optional()
}).strict().refine(q=>q.entity==='tasks'?!q.projectStatus&&(!(q.from||q.to)||!!q.dateField)&&(!q.dateField||!!(q.from||q.to))&&(!q.from||!q.to||q.from<=q.to):
 !['view','status','projectId','contextId','tagId','urgent','dateField','from','to'].some(k=>Object.hasOwn(q,k))&&(q.entity==='projects'||!q.projectStatus));
export const gtdAction=z.discriminatedUnion('kind',[
 z.object({kind:z.literal('taskCreate'),fields:taskCreate}).strict(),
 z.object({kind:z.literal('taskEdit'),...target,fields:taskEdit}).strict(),
 z.object({kind:z.literal('taskComplete'),...target}).strict(),
 z.object({kind:z.literal('taskReopen'),...target}).strict(),
 z.object({kind:z.literal('taskTrash'),...target}).strict(),
 z.object({kind:z.literal('taskRestore'),...target}).strict(),
 z.object({kind:z.literal('projectCreate'),fields:projectCreateSchema}).strict(),
 z.object({kind:z.literal('projectEdit'),...target,fields:projectPatchSchema.omit({version:true})}).strict(),
 z.object({kind:z.literal('projectStep'),id:taskIdSchema,version,title}).strict(),
 z.object({kind:z.literal('projectConvert'),...target,title,outcome:projectCreateSchema.shape.outcome,first:title}).strict(),
 z.object({kind:z.literal('catalogueCreate'),entity:catalogue,name:catalogueName}).strict(),
 z.object({kind:z.literal('catalogueRename'),entity:catalogue,...target,name:catalogueName}).strict(),
 z.object({kind:z.literal('catalogueRemove'),entity:catalogue,...target}).strict()
]);
export type GtdAction=z.infer<typeof gtdAction>;
export type GtdRead=z.infer<typeof readGtd>;
export type GtdEntity=z.infer<typeof entitySchema>;
export const changeGtd=z.object({action:gtdAction,confirmationToken:z.uuid().optional()}).strict();

export const readGtdV2=z.object({
 entity:z.literal('tasks'),after:taskIdSchema.optional(),limit:z.number().int().min(1).max(10).default(10),
 view:z.enum(['live','trash']).optional(),status:taskStatus.optional(),projectId:taskIdSchema.nullable().optional(),
 contextId:taskIdSchema.nullable().optional(),tagId:taskIdSchema.optional(),urgent:z.boolean().optional(),
 importance:z.enum(['high','normal','low']).optional(),deferred:z.boolean().optional(),
 maxMinutes:z.number().int().min(1).max(1440).optional(),energy:z.enum(['low','mid','high']).optional(),
 dateField:z.enum(['due','focus']).optional(),from:taskDate.optional(),to:taskDate.optional(),text:z.string().trim().min(1).max(200).optional()
}).strict().refine(q=>(!(q.from||q.to)||!!q.dateField)&&(!q.dateField||!!(q.from||q.to))&&(!q.from||!q.to||q.from<=q.to));
export const gtdActionV2=z.discriminatedUnion('kind',[
 z.object({kind:z.literal('taskCreate'),fields:taskCreate.extend({gtd:gtdPatch.optional()})}).strict(),
 z.object({kind:z.literal('taskEdit'),...target,fields:taskEdit.extend({gtd:gtdPatch.optional()})}).strict(),
 ...gtdAction.options.slice(2)
]);
export const changeGtdV2=z.object({action:gtdActionV2,confirmationToken:z.uuid().optional()}).strict();
export type GtdActionV2=z.infer<typeof gtdActionV2>;
