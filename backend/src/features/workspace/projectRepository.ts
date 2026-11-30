export interface ProjectFields {title:string;outcome:string;status:'active'|'done'}
export interface Project extends ProjectFields {id:string;createdAt:number;version:number}
export class ProjectRepository {
 constructor(private db:D1Database,private owner:string){}
 async list(){
  const r=await this.db.prepare('SELECT id,title,outcome,status,created_at AS createdAt,updated_at AS version FROM projects WHERE user_id=? ORDER BY created_at DESC,id LIMIT 1001').bind(this.owner).all<Project>();return r.results;
 }
 async get(id:string){return this.db.prepare('SELECT id,title,outcome,status,created_at AS createdAt,updated_at AS version FROM projects WHERE user_id=? AND id=?').bind(this.owner,id).first<Project>();}
 async create(id:string,title:string,outcome:string,now:number){
  await this.db.prepare("INSERT INTO projects(user_id,id,title,outcome,status,created_at,updated_at) VALUES (?,?,?,?,'active',?,?)").bind(this.owner,id,title,outcome,now,now).run();
  return this.get(id);
 }
 async update(item:Project,fields:ProjectFields,now:number){
  const version=Math.max(now,item.version+1);
  const r=await this.db.prepare("UPDATE projects SET title=?,outcome=?,status=?,updated_at=? WHERE user_id=? AND id=? AND updated_at=? AND (?='active' OR NOT EXISTS(SELECT 1 FROM tasks WHERE user_id=? AND project_id=? AND deleted_at IS NULL AND status NOT IN ('done','reference')))").bind(fields.title,fields.outcome,fields.status,version,this.owner,item.id,item.version,fields.status,this.owner,item.id).run();
  return r.meta.changes===1?this.get(item.id):null;
 }
}
