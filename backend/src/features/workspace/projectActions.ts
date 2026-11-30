import {Hono} from 'hono';
import {z} from 'zod';
import type {Env} from '../../types';
import {readJson} from '../../shared/http';
import {idSchema} from '../../shared/validation';
import {ProjectRepository} from './projectRepository';
import {TaskRepository} from '../tasks/taskRepository';

const convert=z.object({
 version:z.number().int().nonnegative(),
 taskId:idSchema,title:z.string().trim().min(1).max(500),
 outcome:z.string().trim().max(10000),first:z.string().trim().min(1).max(500)
}).strict();
const step=z.object({title:z.string().trim().min(1).max(500)}).strict();

export function projectActions(clock=Date.now){
 const app=new Hono<Env>();
 app.post('/from-inbox',async c=>{
  const parsed=convert.safeParse(await readJson(c));
  if(!parsed.success)return c.json({error:'invalid_project'},400);
  const {taskId,version,title,outcome,first}=parsed.data;
  const owner=c.get('session').userId,db=c.env.DB;
  const tasks=new TaskRepository(db,owner),task=await tasks.get(taskId);
  if(!task||task.deletedAt!==null)return c.json({error:'not_found'},404);
  if(task.status!=='inbox'||task.version!==version)return c.json({error:'conflict'},409);
  const now=clock(),projectId=crypto.randomUUID(),nextVersion=Math.max(now,version+1);
  // D1 batch is transactional. The fresh project ID gates the second write.
  const results=await db.batch([
   db.prepare(`INSERT INTO projects(user_id,id,title,outcome,status,created_at,updated_at)
    SELECT ?,?,?,?,'active',?,? WHERE EXISTS(SELECT 1 FROM tasks WHERE user_id=? AND id=? AND status='inbox' AND updated_at=? AND deleted_at IS NULL)
    AND (SELECT COUNT(*) FROM projects WHERE user_id=?)<1000`).bind(owner,projectId,title,outcome,now,now,owner,taskId,version,owner),
   db.prepare(`UPDATE tasks SET title=?,status='next',project_id=?,updated_at=?,done_at=NULL
    WHERE user_id=? AND id=? AND status='inbox' AND updated_at=? AND deleted_at IS NULL
    AND EXISTS(SELECT 1 FROM projects WHERE user_id=? AND id=?)`).bind(first,projectId,nextVersion,owner,taskId,version,owner,projectId)
  ]);
  if(results[0].meta.changes!==1||results[1].meta.changes!==1)return c.json({error:'conflict'},409);
  return c.json({project:await new ProjectRepository(db,owner).get(projectId),task:await tasks.get(taskId)},201);
 });
 app.post('/:id/steps',async c=>{
  const id=idSchema.safeParse(c.req.param('id')),parsed=step.safeParse(await readJson(c));
  if(!id.success||!parsed.success)return c.json({error:'invalid_task'},400);
  const owner=c.get('session').userId,db=c.env.DB,now=clock(),taskId=crypto.randomUUID();
  const project=await new ProjectRepository(db,owner).get(id.data);
  if(!project)return c.json({error:'not_found'},404);
  if(project.status!=='active')return c.json({error:'conflict'},409);
  const r=await db.prepare(`INSERT INTO tasks(user_id,id,title,status,project_id,created_at,updated_at)
    SELECT ?,?,?,'next',?,?,? WHERE EXISTS(SELECT 1 FROM projects WHERE user_id=? AND id=? AND status='active')`).bind(owner,taskId,parsed.data.title,id.data,now,now,owner,id.data).run();
  if(r.meta.changes!==1)return c.json({error:'conflict'},409);
  return c.json(await new TaskRepository(db,owner).get(taskId),201);
 });
 return app;
}
