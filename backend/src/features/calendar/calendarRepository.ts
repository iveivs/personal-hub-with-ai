import {isSeries,type Series} from '../../../../shared/calendar/model';
type Row={source?:string|null;id:string;payload:string;createdAt:number;version:number;deletedAt:number|null};
const selection='id,payload,created_at AS createdAt,updated_at AS version,deleted_at AS deletedAt';
export function decode(row:Row):Series{
 const {payload,source,...identity}=row;
 const value={...JSON.parse(payload),...identity,...(source?{source:JSON.parse(source)}:{})};
 if(!isSeries(value))throw new Error('invalid_calendar_row');
 return value;
}
export function encode(row:Series){
 const payload=JSON.stringify({draft:row.draft,exceptions:row.exceptions,deletedTails:row.deletedTails});
 if(new TextEncoder().encode(payload).length>200000)throw new Error('series_limit');
 return payload;
}
export class CalendarRepository{
 constructor(private db:D1Database,private owner:string){}
 async list(after:string|null,limit:number){
  const result=await this.db.prepare('SELECT '+selection+',source FROM calendar_read_with_tasks WHERE user_id=? AND (? IS NULL OR id>?) ORDER BY id LIMIT ?').bind(this.owner,after,after,limit+1).all<Row>();
  const items=result.results.slice(0,limit).map(decode);
  return {items,nextCursor:result.results.length>limit?items.at(-1)?.id??null:null};
 }
 async get(id:string){const row=await this.db.prepare('SELECT '+selection+',source FROM calendar_read_with_tasks WHERE user_id=? AND id=?').bind(this.owner,id).first<Row>();return row?decode(row):null;}
 prepareInsert(row:Series,requestId?:string){
  const guard=requestId
   ? " WHERE EXISTS(SELECT 1 FROM ai_audit WHERE request_id=? AND user_id=? AND action='calendar.create' AND result='success')"
   : ' WHERE true ON CONFLICT(user_id,id) DO NOTHING';
  return this.db.prepare('INSERT INTO calendar_series(user_id,id,payload,created_at,updated_at,deleted_at) SELECT ?,?,?,?,?,?'+guard+' RETURNING id')
   .bind(this.owner,row.id,encode(row),row.createdAt,row.version,row.deletedAt,...(requestId?[requestId,this.owner]:[]));
 }
 async create(row:Series){
  const result=await this.prepareInsert(row).run();
  return result.results.length===1;
 }
 async change(previous:Series,current:Series,next?:Series){
  const update=this.db.prepare('UPDATE calendar_series SET payload=?,updated_at=?,deleted_at=? WHERE user_id=? AND id=? AND updated_at=? RETURNING id').bind(encode(current),current.version,current.deletedAt,this.owner,previous.id,previous.version);
  if(!next)return (await update.run()).results.length===1;
  // INSERT is guarded by the same version as UPDATE; transaction prevents partial split.
  const insert=this.db.prepare('INSERT INTO calendar_series(user_id,id,payload,created_at,updated_at,deleted_at) SELECT ?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM calendar_series WHERE user_id=? AND id=? AND updated_at=?) RETURNING id').bind(this.owner,next.id,encode(next),next.createdAt,next.version,next.deletedAt,this.owner,previous.id,previous.version);
  const results=await this.db.batch([insert,update]);
  return results.every(r=>r.results.length===1);
 }
}
