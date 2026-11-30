// Shared persistence for simple diary entities; table and field names
// are fixed by server-owned module definitions, never request inputs.
type Value=string|number|null;
export interface DiaryRecord {id:string;createdAt:number;version:number;deletedAt:number|null}
export interface DiaryDefinition<T extends object>{
 table:'meals'|'sleep'|'finance_entries';
 dateColumn:'date'|'day';
 columns: { [K in keyof T]-?: string };
}
export type Entry<T> = T & DiaryRecord;
export interface DiaryQuery{from?:string;to?:string;view:'live'|'trash';after?:string;limit:number}
export class DiaryRepository<T extends object>{
 constructor(private db:D1Database,private owner:string,private definition:DiaryDefinition<T>){}
 private get fields(){return Object.keys(this.definition.columns) as (keyof T)[];}
 private get columns(){return this.fields.map(key=>this.definition.columns[key]);}
 private get selection(){return ['id','created_at AS createdAt','updated_at AS version','deleted_at AS deletedAt',...this.fields.map(key=>this.definition.columns[key]+' AS "'+String(key)+'"')].join(',');}
 private values(fields:T):Value[]{return this.fields.map(key=>fields[key] as Value);}
 async list(query:DiaryQuery){
  const {table,dateColumn}=this.definition;
  const {from,to,view,after,limit}=query;
  const trash=view==='trash'?'deleted_at IS NOT NULL':'deleted_at IS NULL';
  const sql='SELECT '+this.selection+' FROM '+table+' WHERE user_id=? AND '+trash+' AND (? IS NULL OR '+dateColumn+'>=?) AND (? IS NULL OR '+dateColumn+'<=?) AND (? IS NULL OR id>?) ORDER BY id LIMIT ?';
  const result=await this.db.prepare(sql).bind(this.owner,from??null,from??null,to??null,to??null,after??null,after??null,limit+1).all<Entry<T>>();
  const items=result.results.slice(0,limit);
  return {items,nextCursor:result.results.length>limit?items.at(-1)?.id??null:null};
 }
 get(id:string){return this.db.prepare('SELECT '+this.selection+' FROM '+this.definition.table+' WHERE user_id=? AND id=?').bind(this.owner,id).first<Entry<T>>();}
 async create(id:string,fields:T,now:number){
  const cols=['user_id','id','created_at','updated_at',...this.columns];
  return this.db.prepare('INSERT INTO '+this.definition.table+'('+cols.join(',')+') VALUES ('+cols.map(()=>'?').join(',')+') RETURNING '+this.selection).bind(this.owner,id,now,now,...this.values(fields)).first<Entry<T>>();
 }
 async update(entry:Entry<T>,fields:T,now:number){
  const version=Math.max(now,entry.version+1);
  return this.db.prepare('UPDATE '+this.definition.table+' SET '+this.columns.map(c=>c+'=?').join(',')+',updated_at=? WHERE user_id=? AND id=? AND updated_at=? AND deleted_at IS NULL RETURNING '+this.selection).bind(...this.values(fields),version,this.owner,entry.id,entry.version).first<Entry<T>>();
 }
 async setTrash(entry:Entry<T>,deleted:boolean,now:number){
  const condition=deleted?'deleted_at IS NULL':'deleted_at IS NOT NULL';
  return this.db.prepare('UPDATE '+this.definition.table+' SET deleted_at=?,updated_at=? WHERE user_id=? AND id=? AND updated_at=? AND '+condition+' RETURNING '+this.selection).bind(deleted?now:null,Math.max(now,entry.version+1),this.owner,entry.id,entry.version).first<Entry<T>>();
 }
}
