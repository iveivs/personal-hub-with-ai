export type CatalogueKind='tags'|'contexts';
export interface CatalogueItem{id:string;name:string;version:number}
export class CatalogueRepository {
 constructor(private db:D1Database,private owner:string,private kind:CatalogueKind){}
 private get table(){return this.kind==='tags'?'tags':'contexts';}
 async list(){
  const r=await this.db.prepare('SELECT id,name,updated_at AS version FROM '+this.table+' WHERE user_id=? ORDER BY name,id LIMIT 1001').bind(this.owner).all<CatalogueItem>();
  return r.results;
 }
 async get(id:string){
  return this.db.prepare('SELECT id,name,updated_at AS version FROM '+this.table+' WHERE user_id=? AND id=?').bind(this.owner,id).first<CatalogueItem>();
 }
 async create(id:string,name:string,key:string,now:number){
  const sql=this.kind==='tags'?'INSERT INTO tags(user_id,id,name,name_key,created_at,updated_at) VALUES (?,?,?,?,?,?) ON CONFLICT DO NOTHING':'INSERT INTO contexts(user_id,id,name,name_key,created_at,updated_at) VALUES (?,?,?,?,?,?) ON CONFLICT DO NOTHING';
  const r=await this.db.prepare(sql).bind(this.owner,id,name,key,now,now).run();
  return r.meta.changes===1?this.get(id):null;
 }
 async rename(item:CatalogueItem,name:string,key:string,now:number){
  const version=Math.max(now,item.version+1);
  const sql='UPDATE '+this.table+' SET name=?,name_key=?,updated_at=? WHERE user_id=? AND id=? AND updated_at=? AND NOT EXISTS(SELECT 1 FROM '+this.table+' WHERE user_id=? AND name_key=? AND id<>?)';
  const r=await this.db.prepare(sql).bind(name,key,version,this.owner,item.id,item.version,this.owner,key,item.id).run();
  return r.meta.changes===1?this.get(item.id):null;
 }
 async remove(item:CatalogueItem){
  const r=await this.db.prepare('DELETE FROM '+this.table+' WHERE user_id=? AND id=? AND updated_at=?').bind(this.owner,item.id,item.version).run();
  return r.meta.changes===1;
 }
}
