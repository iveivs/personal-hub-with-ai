import { z } from 'zod';

export const taskDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => {
  const d = new Date(value + 'T00:00:00Z');
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0,10) === value;
});
export const taskStatus = z.enum(['inbox','next','waiting','calendar','someday','reference','done']);
export const taskFields = z.object({
  title: z.string().trim().min(1).max(500),
  notes: z.string().max(20000),
  status:taskStatus,
  contextId: z.string().min(1).max(100).nullable(),
  projectId: z.string().min(1).max(100).nullable(),
  timeEstimate: z.enum(['5','15','30','60']).nullable(),
  energy: z.enum(['low','mid','high']).nullable(),
  waitingFor: z.string().max(500).trim(),
  due: taskDate.nullable(),
  focus: taskDate.nullable(),
  urgent: z.boolean(),
}).strict();
export type TaskFields = z.infer<typeof taskFields>;
const tagIds=z.array(z.string().min(1).max(100)).max(100).refine(ids=>new Set(ids).size===ids.length);
export const createTaskSchema = z.object({title:taskFields.shape.title,notes:taskFields.shape.notes.default(''),tagIds:tagIds.default([])}).strict();
export const updateTaskSchema = taskFields.partial().extend({version:z.number().int().nonnegative(),tagIds:tagIds.optional()}).strict();
export const versionSchema = z.object({version:z.number().int().nonnegative()}).strict();
export const taskIdSchema = z.string().min(1).max(100);
export const listSchema = z.object({view:z.enum(['live','trash']).default('live'),after:taskIdSchema.optional(),limit:z.coerce.number().int().min(1).max(100).default(50)}).strict();
export function validTask(fields:TaskFields) {
  return (fields.status!=='calendar'||fields.due!==null)&&(fields.status!=='waiting'||fields.waitingFor.length>0);
}
