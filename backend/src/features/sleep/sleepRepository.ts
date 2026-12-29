import {wallAt,periodRange,summarizeSleep,type SleepPeriod,type DayRating,type SleepGoal,type SleepRange} from '../../../../shared/sleep/model';
import type {SleepRead,SleepFields} from './sleepSchema';
type Value=string|number|null;
export interface SleepRecord extends SleepPeriod {createdAt:number;version:number;deletedAt:number|null}
type Row=Omit<SleepRecord,'approximate'>&{approximate:number};
const columns='id,type,day,start_at AS startMs,end_at AS endMs,start_local AS start,end_local AS end,timezone,duration_minutes AS durationMinutes,awake_minutes AS awakeMinutes,approximate,quality,notes,created_at AS createdAt,updated_at AS version,deleted_at AS deletedAt';
export function mapSleep(r:Row):SleepRecord {
 return {...r,start:r.start??(r.startMs===null?null:wallAt(r.startMs,r.timezone)),end:r.end??(r.endMs===null?null:wallAt(r.endMs,r.timezone)),approximate:r.approximate===1};
}
export class SleepRepository{
 constructor(readonly db:D1Database,readonly owner:string){}
 getStatement(id:string){return this.db.prepare('SELECT '+columns+' FROM sleep WHERE user_id=? AND id=?').bind(this.owner,id);}
 get(id:string){return this.getStatement(id).first<Row>().then(r=>r?mapSleep(r):null);}
 getRating(day:string){return this.db.prepare('SELECT day,rating,updated_at AS version FROM sleep_ratings WHERE user_id=? AND day=?').bind(this.owner,day).first<DayRating>().then(r=>r??{day,rating:null,version:null});}
 getGoal(){return this.db.prepare('SELECT minutes,updated_at AS version FROM sleep_goals WHERE user_id=?').bind(this.owner).first<SleepGoal>().then(r=>r??{minutes:null,version:null});}
 private gate(request?:string){return request?' AND EXISTS(SELECT 1 FROM ph26_sleep_reads WHERE request_id=?)':'';}
 readStatement(q:SleepRead,request?:string){
  const gate=this.gate(request),guard:Value[]=request?[request]:[];
  if(q.kind==='goal')return this.db.prepare('SELECT minutes,updated_at AS version FROM sleep_goals WHERE user_id=?'+gate).bind(this.owner,...guard);
  const periods=q.kind==='periods',key=periods?'id':'day',table=periods?'sleep':'sleep_ratings';
  const sql='SELECT '+(periods?columns:'day,rating,updated_at AS version')+' FROM '+table+' WHERE user_id=? AND (? IS NULL OR day>=?) AND (? IS NULL OR day<=?) AND (? IS NULL OR '+key+'>?)'+
   (periods?(q.view==='trash'?' AND deleted_at IS NOT NULL':' AND deleted_at IS NULL'):'')+gate+' ORDER BY '+key+' LIMIT ?';
  return this.db.prepare(sql).bind(this.owner,q.from??null,q.from??null,q.to??null,q.to??null,q.after??null,q.after??null,...guard,q.limit+1);
 }
 decodeRead(q:SleepRead,rows:unknown[]){
  if(q.kind==='goal')return {kind:q.kind,goal:(rows[0] as SleepGoal|undefined)??{minutes:null,version:null}};
  const items=q.kind==='periods'?(rows.slice(0,q.limit) as Row[]).map(mapSleep):rows.slice(0,q.limit) as DayRating[];
  const last=items.at(-1),nextCursor=rows.length>q.limit&&last?('id' in last?last.id:last.day):null;
  return {kind:q.kind,items,nextCursor};
 }
 async read(q:SleepRead){return this.decodeRead(q,(await this.readStatement(q).all()).results);}
 statsStatements(period:SleepRange,anchor:string,request?:string){
  const {from,to}=periodRange(period,anchor),gate=this.gate(request),guard=request?[request]:[];
  const range=' AND (? IS NULL OR day>=?) AND (? IS NULL OR day<=?)';
  // Limit memory, never silently truncate a statistic. Notes not needed here.
  const list=this.db.prepare('SELECT '+columns.replace(',notes,',",'' AS notes,")+' FROM sleep WHERE user_id=? AND deleted_at IS NULL'+range+gate+' ORDER BY day,id LIMIT 20001').bind(this.owner,from,from,to,to,...guard);
  const ratings=this.db.prepare('SELECT day,rating,updated_at AS version FROM sleep_ratings WHERE user_id=?'+range+gate+' ORDER BY day LIMIT 20001').bind(this.owner,from,from,to,to,...guard);
  return [list,ratings,this.readStatement({kind:'goal',limit:1},request)];
 }
 decodeStats(period:SleepRange,anchor:string,after:string|undefined,limit:number,rows:unknown[][]){
  if(rows[0].length>20000||rows[1].length>20000)return null;
  const goal=(rows[2][0] as SleepGoal|undefined)??{minutes:null,version:null};
  const result=summarizeSleep((rows[0] as Row[]).map(mapSleep),rows[1] as DayRating[],goal.minutes,periodRange(period,anchor));
  const remaining=result.days.filter(d=>after===undefined||d.day>after);
  const days=remaining.slice(0,limit);
  return {period,anchor,summary:result.summary,days,nextCursor:remaining.length>limit?days.at(-1)!.day:null};
 }
}
export type SleepPlan={id:string;version:number;condition:string;args:Value[];writes:D1PreparedStatement[];protected:boolean;preview:Record<string,unknown>|null};
export function periodValues(f:SleepFields):Value[]{return [f.type,f.startMs,f.endMs,f.timezone,f.day,f.quality,f.notes,f.start,f.end,f.durationMinutes,f.awakeMinutes,f.approximate?1:0];}
