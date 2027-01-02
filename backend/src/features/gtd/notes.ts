import {z} from 'zod';
import {hashToken} from '../../auth/sessionRepository';
import {noteFieldsValid,normalized,noteTitle,type Note,type NoteFields,type NoteCommand,type NoteReceipt,type NotePreview} from '../../../../shared/gtd/notes';
import {admission,admitted,type Actor} from './access';
const id=z.string().min(1).max(100),version=z.number().int().nonnegative();
const fields=z.object({title:z.string().max(500),text:z.string().max(20000),tags:z.array(z.string().max(40)).max(20),taskId:id.nullable(),projectId:id.nullable()}).strict().refine(noteFieldsValid);
const target={id,version};
const action=z.discriminatedUnion('kind',[
 z.object({kind:z.literal('create'),fields}).strict(),
 z.object({kind:z.literal('edit'),...target,fields}).strict(),
 z.object({kind:z.literal('trash'),...target}).strict(),
 z.object({kind:z.literal('restore'),...target}).strict(),
 z.object({kind:z.literal('createTask'),...target,title:z.string().trim().min(1).max(500)}).strict(),
 z.object({kind:z.literal('createProject'),...target,title:z.string().trim().min(1).max(500)}).strict()
]);
export const noteCommand=z.object({operationId:z.uuid(),action,confirmationToken:z.uuid().optional()}).strict();
export const noteQuery=z.object({view:z.enum(['live','trash']).default('live'),after:id.optional(),text:z.string().max(500).optional(),tag:z.string().max(40).optional()}).strict();
const columns='id,title,body AS text,tags_json AS tags,task_id AS taskId,project_id AS projectId,created_at AS createdAt,updated_at AS version,deleted_at AS deletedAt';
type Row=Omit<Note,'tags'>&{tags:string};
const decode=(r:Row):Note=>({...r,tags:JSON.parse(r.tags)});
const error=(status:400|401|403|404|409|429|503)=>({status,error:({400:'invalid_request',401:'unauthorized',403:'forbidden',404:'not_found',409:'conflict',429:'rate_limited',503:'unavailable'})[status]});
export async function listNotes(db:D1Database,a:Actor,q:z.infer<typeof noteQuery>,now:number){
 const request=crypto.randomUUID();
 const [audit,auth,rows]=await db.batch([...admission(db,a,request,'notes.read',now),db.prepare(`SELECT ${columns} FROM gtd_notes WHERE user_id=? AND ${q.view==='live'?'deleted_at IS NULL':'deleted_at IS NOT NULL'} AND (? IS NULL OR id>?) AND (?='' OR instr(search_key,?)>0)
 AND (?='' OR EXISTS(SELECT 1 FROM json_each(tag_keys) WHERE value=?)) AND ${admitted} ORDER BY id LIMIT 11`)
 .bind(a.owner,q.after??null,q.after??null,normalized(q.text??''),normalized(q.text??''),q.tag??'',normalized(q.tag??''),request)]);
 if(!audit.results.length)return error(auth.results.length?429:401);
 const items=(rows.results as unknown as Row[]).slice(0,10).map(decode);
 const data={items,nextCursor:rows.results.length>10?items.at(-1)!.id:null};
 if(new TextEncoder().encode(JSON.stringify(data)).length>900000)return error(503);
 return {status:200 as const,data};
}
const digestValue=(v:unknown)=>JSON.stringify(v,(_k,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x);
type Op={digest:string;token_hash:string|null;expires_at:number|null;note_id:string;version:number;related_id:string|null;completed:number};
const result=(r:Op):NoteReceipt=>({id:r.note_id,version:r.version,relatedId:r.related_id});
export async function changeNote(db:D1Database,a:Actor,c:NoteCommand,clock:()=>number){
 const now=clock(),u=a.owner,op=c.operationId.toLowerCase(),cmd=c.action,request=crypto.randomUUID(),digest=await hashToken(digestValue(cmd)),token=c.confirmationToken?await hashToken(c.confirmationToken):null;
 const noteId=cmd.kind==='create'?op:cmd.id;
 const receiptQuery=()=>db.prepare('SELECT digest,token_hash,expires_at,note_id,version,related_id,completed FROM gtd_note_ops WHERE user_id=? AND actor=? AND operation_id=? AND '+a.guard).bind(u,a.key,op,...a.args(clock()));
 const [audit,auth,receipts,notes]=await db.batch([...admission(db,a,request,'notes.change',now),receiptQuery(),db.prepare('SELECT '+columns+' FROM gtd_notes WHERE user_id=? AND id=? AND '+admitted).bind(u,noteId,request)]);
 if(!audit.results.length)return error(auth.results.length?429:401);
 const oldOp=receipts.results[0] as unknown as Op|undefined;
 if(oldOp?.digest&&oldOp.digest!==digest)return error(409);
 if(oldOp?.completed)return oldOp.token_hash===token?{status:200 as const,data:result(oldOp)}:error(409);
 const n=notes.results[0]?decode(notes.results[0] as unknown as Row):null;
 if(cmd.kind==='create'?!!n:!n)return error(cmd.kind==='create'?409:404);
 if(cmd.kind!=='create'&&(n!.version!==cmd.version||(cmd.kind==='restore')!==(n!.deletedAt!==null)))return error(409);
 if(cmd.kind==='createTask'&&n!.taskId||cmd.kind==='createProject'&&n!.projectId)return error(409);
 const at=clock(),nextVersion=Math.max(at,(n?.version??0)+1);
 const conditions=[a.guard,cmd.kind==='create'?'NOT EXISTS(SELECT 1 FROM gtd_notes WHERE user_id=? AND id=?)':'EXISTS(SELECT 1 FROM gtd_notes WHERE user_id=? AND id=? AND updated_at=? AND deleted_at IS '+(cmd.kind==='restore'?'NOT NULL':'NULL')+')'];
 const args:(string|number|null)[]=[...a.args(at),u,noteId,...(cmd.kind==='create'?[]:[cmd.version])];
 const f=cmd.kind==='create'||cmd.kind==='edit'?cmd.fields:null;
 if(f){
  for(const [table,id] of [['tasks',f.taskId],['projects',f.projectId]] as const)if(id!==null&&id!==(table==='tasks'?n?.taskId:n?.projectId)){
   conditions.push('EXISTS(SELECT 1 FROM '+table+' WHERE user_id=? AND id=?'+(table==='tasks'?' AND deleted_at IS NULL':'')+')');args.push(u,id);
  }
 }
 if(cmd.kind==='createProject'){conditions.push('(SELECT count(*) FROM projects WHERE user_id=?)<1000');args.push(u);}
 const guard=conditions.join(' AND ');
 if(cmd.kind==='trash'&&!token){
  const confirmationToken=crypto.randomUUID(),expiresAt=at+300000;
  const [_,saved]=await db.batch([db.prepare('DELETE FROM gtd_note_ops WHERE user_id=? AND completed=0 AND expires_at<=?').bind(u,at),
   db.prepare(`INSERT INTO gtd_note_ops(user_id,actor,operation_id,digest,token_hash,expires_at,request_id,note_id,version,related_id,completed,at)
    SELECT ?,?,?,?,?,?,?,?,?,NULL,0,? WHERE ${guard} AND (SELECT count(*) FROM gtd_note_ops WHERE user_id=? AND completed=0)<20
    ON CONFLICT(user_id,actor,operation_id) DO UPDATE SET token_hash=excluded.token_hash,expires_at=excluded.expires_at,request_id=excluded.request_id
    WHERE gtd_note_ops.completed=0 AND gtd_note_ops.digest=excluded.digest RETURNING note_id`).bind(u,a.key,op,digest,await hashToken(confirmationToken),expiresAt,request,noteId,n!.version,at,...args,u)]);
  if(!saved.results.length)return error(409);
  return {status:202 as const,data:{id:noteId,title:noteTitle(n!),version:n!.version,confirmationToken,expiresAt} satisfies NotePreview};
 }
 if(cmd.kind==='trash'?(!token||!oldOp||oldOp.token_hash!==token||!oldOp.expires_at||oldOp.expires_at<=at):!!token)return error(409);
 const relatedId=cmd.kind==='createTask'||cmd.kind==='createProject'?crypto.randomUUID():null;
 const accepted=cmd.kind==='trash'?
  db.prepare(`UPDATE gtd_note_ops SET completed=1,request_id=?,version=?,at=? WHERE user_id=? AND actor=? AND operation_id=? AND digest=? AND token_hash=? AND expires_at>? AND completed=0 AND ${guard} RETURNING note_id`).bind(request,nextVersion,at,u,a.key,op,digest,token,at,...args):
  db.prepare(`INSERT INTO gtd_note_ops(user_id,actor,operation_id,digest,token_hash,expires_at,request_id,note_id,version,related_id,completed,at)
   SELECT ?,?,?,?,NULL,NULL,?,?,?,?,1,? WHERE ${guard} ON CONFLICT(user_id,actor,operation_id) DO NOTHING RETURNING note_id`).bind(u,a.key,op,digest,request,noteId,nextVersion,relatedId,at,...args);
 const writtenGuard='EXISTS(SELECT 1 FROM gtd_note_ops WHERE user_id=? AND actor=? AND operation_id=? AND request_id=? AND completed=1)',w=[u,a.key,op,request];
 const writes:D1PreparedStatement[]=[];
 const values=(x:NoteFields)=>[x.title,x.text,JSON.stringify(x.tags),x.taskId,x.projectId,normalized(x.title+'\n'+x.text+'\n'+x.tags.join(' ')),JSON.stringify(x.tags.map(normalized))];
 if(cmd.kind==='create')writes.push(db.prepare(`INSERT INTO gtd_notes(user_id,id,title,body,tags_json,task_id,project_id,search_key,tag_keys,created_at,updated_at) SELECT ?,?,?,?,?,?,?,?,?,?,? WHERE ${writtenGuard} RETURNING id`).bind(u,noteId,...values(cmd.fields),at,nextVersion,...w));
 else if(cmd.kind==='edit')writes.push(db.prepare(`UPDATE gtd_notes SET title=?,body=?,tags_json=?,task_id=?,project_id=?,search_key=?,tag_keys=?,updated_at=? WHERE user_id=? AND id=? AND ${writtenGuard} RETURNING id`).bind(...values(cmd.fields),nextVersion,u,noteId,...w));
 else if(cmd.kind==='trash'||cmd.kind==='restore')writes.push(db.prepare(`UPDATE gtd_notes SET deleted_at=?,updated_at=? WHERE user_id=? AND id=? AND ${writtenGuard} RETURNING id`).bind(cmd.kind==='trash'?at:null,nextVersion,u,noteId,...w));
 else if(cmd.kind==='createTask'||cmd.kind==='createProject'){
  writes.push(cmd.kind==='createTask'?db.prepare(`INSERT INTO tasks(user_id,id,title,notes,status,created_at,updated_at) SELECT ?,?,?,'','inbox',?,? WHERE ${writtenGuard} RETURNING id`).bind(u,relatedId,cmd.title,at,at,...w):
   db.prepare(`INSERT INTO projects(user_id,id,title,outcome,status,created_at,updated_at) SELECT ?,?,?,'','active',?,? WHERE ${writtenGuard} RETURNING id`).bind(u,relatedId,cmd.title,at,at,...w));
  writes.push(db.prepare(`UPDATE gtd_notes SET ${cmd.kind==='createTask'?'task_id':'project_id'}=?,updated_at=? WHERE user_id=? AND id=? AND ${writtenGuard} RETURNING id`).bind(relatedId,nextVersion,u,noteId,...w));
 }
 const outcomes=await db.batch([accepted,...writes,receiptQuery()]);
 const saved=outcomes.at(-1)!.results[0] as unknown as Op|undefined;
 if(!saved||!saved.completed||saved.digest!==digest||saved.token_hash!==token)return error(409);
 if(outcomes[0].results.length&&outcomes.slice(1,-1).some(r=>r.results.length!==1))throw Error('note_atomicity');
 return {status:200 as const,data:result(saved)};
}
