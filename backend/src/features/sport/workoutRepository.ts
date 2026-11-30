import { exerciseKey,type WorkoutFields } from './workoutSchema';
import type { DiaryQuery } from '../diary/diaryRepository';
export interface Workout extends WorkoutFields {
 id:string;source:'manual'|'apple_health';externalId:string|null;createdAt:number;version:number;deletedAt:number|null;
}
type Row=Omit<Workout,'sets'>&{setsJson:string};
const selection=`id,date,title,type,minutes,kcal,average_bpm AS bpm,notes,source,external_id AS externalId,created_at AS createdAt,updated_at AS version,deleted_at AS deletedAt,
 (SELECT json_group_array(json_object('id',s.id,'name',s.exercise_name,'kg',s.kg,'reps',s.reps,'minutes',s.minutes))
 FROM (SELECT id,exercise_name,kg,reps,minutes FROM workout_sets WHERE user_id=workouts.user_id AND workout_id=workouts.id ORDER BY position) s) AS setsJson`;
function map(row:Row):Workout{const {setsJson,...rest}=row;return {...rest,sets:JSON.parse(setsJson) as WorkoutFields['sets']};}
export class WorkoutRepository{
 constructor(private db:D1Database,private owner:string){}
 async get(id:string){
  const row=await this.db.prepare('SELECT '+selection+' FROM workouts WHERE user_id=? AND id=?').bind(this.owner,id).first<Row>();
  return row?map(row):null;
 }
 async list(q:DiaryQuery){
  const where=q.view==='trash'?'deleted_at IS NOT NULL':'deleted_at IS NULL';
  const r=await this.db.prepare('SELECT '+selection+' FROM workouts WHERE user_id=? AND '+where+' AND (? IS NULL OR date>=?) AND (? IS NULL OR date<=?) AND (? IS NULL OR id>?) ORDER BY id LIMIT ?').bind(this.owner,q.from??null,q.from??null,q.to??null,q.to??null,q.after??null,q.after??null,q.limit+1).all<Row>();
  const items=r.results.slice(0,q.limit).map(map);
  return {items,nextCursor:r.results.length>q.limit?items.at(-1)?.id??null:null};
 }
 private insertSets(id:string,nonce:string,fields:WorkoutFields){
  // One bounded JSON parameter keeps the batch below D1 parameter limits.
  const sets=fields.sets.map(s=>({...s,key:exerciseKey(s.name)}));
  return this.db.prepare(`INSERT INTO workout_sets(user_id,workout_id,id,position,exercise_name,exercise_key,reps,kg,minutes)
   SELECT ?,?,json_extract(j.value,'$.id'),CAST(j.key AS INTEGER),json_extract(j.value,'$.name'),json_extract(j.value,'$.key'),json_extract(j.value,'$.reps'),json_extract(j.value,'$.kg'),json_extract(j.value,'$.minutes')
   FROM json_each(?) j WHERE EXISTS(SELECT 1 FROM workouts WHERE user_id=? AND id=? AND write_nonce=?)`).bind(this.owner,id,JSON.stringify(sets),this.owner,id,nonce);
 }
 async create(id:string,fields:WorkoutFields,now:number){
  const nonce=crypto.randomUUID();
  await this.db.batch([
   this.db.prepare("INSERT INTO workouts(user_id,id,date,title,type,minutes,kcal,average_bpm,notes,source,created_at,updated_at,write_nonce) VALUES (?,?,?,?,?,?,?,?,?,'manual',?,?,?)").bind(this.owner,id,fields.date,fields.title,fields.type,fields.minutes,fields.kcal,fields.bpm,fields.notes,now,now,nonce),
   this.insertSets(id,nonce,fields)
  ]);
  return {...fields,id,source:'manual' as const,externalId:null,createdAt:now,version:now,deletedAt:null};
 }
 async update(previous:Workout,fields:WorkoutFields,now:number){
  const version=Math.max(now,previous.version+1),nonce=crypto.randomUUID(),id=previous.id;
  const results=await this.db.batch([
   this.db.prepare('UPDATE workouts SET date=?,title=?,type=?,minutes=?,kcal=?,average_bpm=?,notes=?,updated_at=?,write_nonce=? WHERE user_id=? AND id=? AND updated_at=? AND deleted_at IS NULL').bind(fields.date,fields.title,fields.type,fields.minutes,fields.kcal,fields.bpm,fields.notes,version,nonce,this.owner,id,previous.version),
   this.db.prepare('DELETE FROM workout_sets WHERE user_id=? AND workout_id=? AND EXISTS(SELECT 1 FROM workouts WHERE user_id=? AND id=? AND write_nonce=?)').bind(this.owner,id,this.owner,id,nonce),
   this.insertSets(id,nonce,fields)
  ]);
  return results[0].meta.changes===1?{...previous,...fields,version}:null;
 }
 async setTrash(previous:Workout,deleted:boolean,now:number){
  const version=Math.max(now,previous.version+1),deletedAt=deleted?now:null;
  const where=deleted?'deleted_at IS NULL':'deleted_at IS NOT NULL';
  const r=await this.db.prepare('UPDATE workouts SET deleted_at=?,updated_at=? WHERE user_id=? AND id=? AND updated_at=? AND '+where).bind(deletedAt,version,this.owner,previous.id,previous.version).run();
  return r.meta.changes===1?{...previous,version,deletedAt}:null;
 }
}
