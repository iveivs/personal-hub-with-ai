import {exerciseKey,periodRange,summarizeActivity,type ActivityType,type Exercise,type Provenance,type Range} from '../../../../shared/activity/model';
import type {WorkoutFields,ActivityRead} from './workoutSchema';
export type Value=string|number|null;
export interface Workout extends WorkoutFields{ id:string;source:'manual'|'apple_health';externalId:string|null;createdAt:number;version:number;deletedAt:number|null;time:string|null;timezone:string|null;muscleGroups:string[]|null;distanceKm:number|null;provenance:Provenance|null}
type Row=Omit<Workout,'sets'|'muscleGroups'|'provenance'>&{setsJson:string;muscleGroups:string|null;provenance:string|null};
export type ExerciseRow={id:string;name:string;aliases:string;groups:string;version:number;deletedAt:number|null};
const selection=`id,date,title,COALESCE(activity_type,type) AS type,minutes,kcal,average_bpm AS bpm,notes,source,external_id AS externalId,created_at AS createdAt,updated_at AS version,deleted_at AS deletedAt,
 local_time AS time,timezone,muscle_groups AS muscleGroups,distance_km AS distanceKm,provenance,
 (SELECT json_group_array(json_object('id',s.id,'name',s.exercise_name,'kg',s.kg,'reps',s.reps,'minutes',s.minutes,'exerciseId',s.exercise_id))
 FROM (SELECT id,exercise_name,kg,reps,minutes,exercise_id FROM workout_sets WHERE user_id=workouts.user_id AND workout_id=workouts.id ORDER BY position) s) AS setsJson`;
const exerciseSelection='id,name,aliases,groups_json AS groups,updated_at AS version,deleted_at AS deletedAt';
export function mapWorkout(row:Row):Workout{const {setsJson,muscleGroups,provenance,...rest}=row;const sets=(JSON.parse(setsJson) as WorkoutFields['sets']).map(s=>{const {exerciseId,...base}=s;return exerciseId?{...base,exerciseId}:base;});return {...rest,muscleGroups:muscleGroups?JSON.parse(muscleGroups):null,provenance:provenance?JSON.parse(provenance):null,sets};}
export function mapExercise(row:ExerciseRow):Exercise{return {...row,aliases:JSON.parse(row.aliases),groups:JSON.parse(row.groups)};}
export class WorkoutRepository{
 constructor(readonly db:D1Database,readonly owner:string){}
 getStatement(id:string){return this.db.prepare('SELECT '+selection+' FROM workouts WHERE user_id=? AND id=?').bind(this.owner,id);}
 async get(id:string){const row=await this.getStatement(id).first<Row>();return row?mapWorkout(row):null;}
 getExercise(id:string){return this.db.prepare('SELECT '+exerciseSelection+' FROM exercise_catalogue WHERE user_id=? AND id=?').bind(this.owner,id).first<ExerciseRow>().then(r=>r?mapExercise(r):null);}
 async exactExercises(name:string){const key=exerciseKey(name);const rows=await this.db.prepare('SELECT '+exerciseSelection+' FROM exercise_catalogue WHERE user_id=? AND deleted_at IS NULL AND (name_key=? OR EXISTS(SELECT 1 FROM json_each(alias_keys) WHERE value=?)) LIMIT 2').bind(this.owner,key,key).all<ExerciseRow>();return rows.results.map(mapExercise);}
 private gate(request?:string){return request?' AND EXISTS(SELECT 1 FROM ph26_activity_reads WHERE request_id=?)':'';}
 readStatement(q:ActivityRead,request?:string){
  const guard:Value[]=request?[request]:[],gate=this.gate(request),state=q.view==='trash'?'deleted_at IS NOT NULL':'deleted_at IS NULL';
  if(q.kind==='exercises'){const search=q.query?exerciseKey(q.query):null;return this.db.prepare('SELECT '+exerciseSelection+' FROM exercise_catalogue WHERE user_id=? AND '+state+' AND (? IS NULL OR id>?) AND (? IS NULL OR instr(name_key,?)>0 OR EXISTS(SELECT 1 FROM json_each(alias_keys) WHERE instr(value,?)>0))'+gate+' ORDER BY id LIMIT ?').bind(this.owner,q.after??null,q.after??null,search,search,search,...guard,q.limit+1);}
  return this.db.prepare('SELECT '+selection+' FROM workouts WHERE user_id=? AND '+state+' AND (? IS NULL OR date>=?) AND (? IS NULL OR date<=?) AND (? IS NULL OR id>?) AND (? IS NULL OR COALESCE(activity_type,type)=?) AND (? IS NULL OR EXISTS(SELECT 1 FROM workout_sets s WHERE s.user_id=workouts.user_id AND s.workout_id=workouts.id AND s.exercise_id=?))'+gate+' ORDER BY id LIMIT ?').bind(this.owner,q.from??null,q.from??null,q.to??null,q.to??null,q.after??null,q.after??null,q.type??null,q.type??null,q.exerciseId??null,q.exerciseId??null,...guard,q.limit+1);
 }
 decodeRead(q:ActivityRead,rows:unknown[]){const page=rows.slice(0,q.limit),items=q.kind==='activities'?(page as Row[]).map(mapWorkout):(page as ExerciseRow[]).map(mapExercise);return {kind:q.kind,items,nextCursor:rows.length>q.limit?(page.at(-1) as {id:string}).id:null};}
 async read(q:ActivityRead){return this.decodeRead(q,(await this.readStatement(q).all()).results);}
 statsStatements(period:Range,anchor:string,request?:string){
  const {from,to}=periodRange(period,anchor),gate=this.gate(request),guard:Value[]=request?[request]:[];
  const where=' FROM workouts WHERE user_id=? AND deleted_at IS NULL AND (? IS NULL OR date>=?) AND (? IS NULL OR date<=?)'+gate;
  const count='SELECT count(*) AS workouts,COALESCE(SUM((SELECT count(*) FROM workout_sets s WHERE s.user_id=workouts.user_id AND s.workout_id=workouts.id)),0) AS sets'+where;
  const args=[this.owner,from,from,to,to,...guard];
  return [this.db.prepare(count).bind(...args),this.db.prepare('SELECT '+selection.replace(',notes,',",'' AS notes,")+where+' AND (SELECT workloads.workouts<=5000 AND workloads.sets<=20000 FROM ('+count+') workloads) ORDER BY date,id').bind(...args,...args)];
 }
 decodeStats(period:Range,anchor:string,after:string|undefined,limit:number,rows:unknown[][]){
  const count=rows[0][0] as {workouts:number;sets:number};if(count.workouts>5000||count.sets>20000)return null;
  const result=summarizeActivity((rows[1] as Row[]).map(mapWorkout),periodRange(period,anchor)),remaining=result.days.filter(d=>!after||d.day>after),days=remaining.slice(0,limit);
  return {period,anchor,summary:result.summary,days,nextCursor:remaining.length>limit?days.at(-1)!.day:null};
 }
}
export type ActivityPlan={id:string;version:number;condition:string;args:Value[];writes:D1PreparedStatement[];protected:boolean;preview:Record<string,unknown>|null;table:'workouts'|'exercise_catalogue'};
export function activityValues(f:WorkoutFields):Value[]{const extra=f.type==='drums'||f.type==='rehearsal';return [f.date,f.title,extra?'other':f.type,extra?f.type:null,f.minutes,f.kcal,f.bpm,f.notes,f.time??null,f.timezone??null,f.muscleGroups==null?null:JSON.stringify(f.muscleGroups),f.distanceKm??null,f.provenance==null?null:JSON.stringify(f.provenance)];}
