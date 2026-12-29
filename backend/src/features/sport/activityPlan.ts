import {exerciseKey,exerciseIdentity,type ExerciseSet} from '../../../../shared/activity/model';
import {hashToken} from '../../auth/sessionRepository';
import type {ActivityAction,WorkoutFields} from './workoutSchema';
import {WorkoutRepository,activityValues,type Workout,type ActivityPlan,type Value} from './workoutRepository';
const short=(f:WorkoutFields)=>({title:f.title,date:f.date,time:f.time??null,timezone:f.timezone??null,type:f.type,setCount:f.sets.length});
const signature=(f:WorkoutFields)=>JSON.stringify([f.date,f.time??null,f.timezone??null,f.type,exerciseKey(f.title),f.minutes,f.kcal,f.bpm,f.distanceKm??null,(f.muscleGroups??[]).map(exerciseKey).sort(),f.sets.map(s=>[exerciseIdentity(s),s.kg,s.reps,s.minutes])]);
export async function planActivity(repo:WorkoutRepository,a:ActivityAction,now:number,request?:string):Promise<ActivityPlan|400|404|409>{
 const db=repo.db,user=repo.owner,gate=request?' AND EXISTS(SELECT 1 FROM ph26_activity_changes WHERE request_id=?)':'',gateArgs:Value[]=request?[request]:[];
 const p:ActivityPlan={id:crypto.randomUUID(),version:now,condition:'1=1',args:[],writes:[],protected:false,preview:null,table:'workouts'};
 const add=(sql:string,...args:Value[])=>{p.condition+=' AND '+sql;p.args.push(...args);};
 const write=(sql:string,...args:Value[])=>p.writes.push(db.prepare(sql+' AND '+p.condition+gate+' RETURNING 1 AS saved').bind(...args,...p.args,...gateArgs));
 if(a.kind==='activityCreate'||a.kind==='activityEdit'||a.kind==='activityTrash'||a.kind==='activityRestore'){
  const old=a.kind==='activityCreate'?null:await repo.get(a.id);
  if(a.kind!=='activityCreate'){
   if(!old)return 404;
   const restoring=a.kind==='activityRestore';
   if(old.version!==a.version||restoring!==(old.deletedAt!==null))return 409;
   p.id=old.id;p.version=Math.max(now,old.version+1);
   add('EXISTS(SELECT 1 FROM workouts WHERE user_id=? AND id=? AND updated_at=? AND deleted_at IS '+(restoring?'NOT ':'')+'NULL)',user,p.id,old.version);
  }
  if(a.kind==='activityCreate'||a.kind==='activityEdit'){
   let f:WorkoutFields={...a.data,time:a.data.time===undefined?old?.time??null:a.data.time,timezone:a.data.timezone===undefined?(old?old.timezone:'Europe/Moscow'):a.data.timezone,
    muscleGroups:a.data.muscleGroups===undefined?old?.muscleGroups??null:a.data.muscleGroups,distanceKm:a.data.distanceKm===undefined?old?.distanceKm??null:a.data.distanceKm,provenance:a.data.provenance===undefined?old?.provenance??null:a.data.provenance};
   if(!old&&f.timezone===null)f.timezone='Europe/Moscow';
   if(f.type==='strength'&&a.data.muscleGroups!==undefined&&!f.muscleGroups?.length&&(!old||old.muscleGroups?.length))return 400;
   if(f.time!==null&&f.timezone===null&&(!old||old.time!==f.time||old.date!==f.date))return 400;
   const guards=new Map<string,number>(),sets:ExerciseSet[]=[],cache=new Map<string,Awaited<ReturnType<WorkoutRepository['exactExercises']>>>();
   const oldSets=new Map(old?.sets.map(s=>[s.id,s])??[]);
   for(const set of f.sets){
    const previous=oldSets.get(set.id);
    let link=set.exerciseId??null;
    if(set.exerciseId===undefined&&previous&&exerciseKey(previous.name)===exerciseKey(set.name))link=previous.exerciseId??null;
    if(!link&&(!previous||exerciseKey(previous.name)!==exerciseKey(set.name))){
     const k=exerciseKey(set.name);let choices=cache.get(k);if(!choices){choices=await repo.exactExercises(set.name);cache.set(k,choices);}
     if(choices.length>1)return 409;
     if(choices.length===1){link=choices[0].id;guards.set(link,choices[0].version);}
    }
    if(link&&link!==previous?.exerciseId&&!guards.has(link)){const e=await repo.getExercise(link);if(!e||e.deletedAt!==null)return 409;guards.set(link,e.version);}
    sets.push({...set,exerciseId:link});
   }
   f={...f,sets};
   if(guards.size)add("NOT EXISTS(SELECT 1 FROM json_each(?) j WHERE NOT EXISTS(SELECT 1 FROM exercise_catalogue WHERE user_id=? AND id=json_extract(j.value,'$[0]') AND updated_at=json_extract(j.value,'$[1]') AND deleted_at IS NULL))",JSON.stringify([...guards]),user);
   const fingerprint=await hashToken(signature(f));
   add('NOT EXISTS(SELECT 1 FROM workouts WHERE user_id=? AND id<>? AND deleted_at IS NULL AND fingerprint=?)',user,p.id,fingerprint);
   // Legacy rows lack a fingerprint. Check the same day without inventing their missing zone.
   const legacy=await repo.read({kind:'activities',view:'live',from:f.date,to:f.date,limit:100});
   if(legacy.nextCursor!==null)return 409;
   if((legacy.items as Workout[]).some(w=>w.id!==p.id&&(signature(w)===signature(f)||w.timezone===null&&signature({...w,timezone:f.timezone})===signature(f))))return 409;
   const nonce=crypto.randomUUID(),v=activityValues(f);
   if(old){
    const removed=old.sets.filter(s=>!sets.some(n=>n.id===s.id));
    p.protected=old.date!==f.date||old.time!==f.time||old.timezone!==f.timezone||removed.length>0;
    if(p.protected)p.preview={kind:a.kind,id:p.id,version:old.version,before:short(old),after:short(f),removedSets:removed};
    write('UPDATE workouts SET date=?,title=?,type=?,activity_type=?,minutes=?,kcal=?,average_bpm=?,notes=?,local_time=?,timezone=?,muscle_groups=?,distance_km=?,provenance=?,fingerprint=?,updated_at=?,write_nonce=? WHERE user_id=? AND id=? AND updated_at=? AND deleted_at IS NULL',...v,fingerprint,p.version,nonce,user,p.id,old.version);
    p.writes.push(db.prepare('DELETE FROM workout_sets WHERE user_id=? AND workout_id=? AND EXISTS(SELECT 1 FROM workouts WHERE user_id=? AND id=? AND write_nonce=?)').bind(user,p.id,user,p.id,nonce));
   }else write("INSERT INTO workouts(user_id,id,created_at,updated_at,date,title,type,activity_type,minutes,kcal,average_bpm,notes,local_time,timezone,muscle_groups,distance_km,provenance,fingerprint,write_nonce,source) SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'manual' WHERE 1=1",user,p.id,now,now,...v,fingerprint,nonce);
   p.writes.push(db.prepare(`INSERT INTO workout_sets(user_id,workout_id,id,position,exercise_name,exercise_key,reps,kg,minutes,exercise_id)
    SELECT ?,?,json_extract(j.value,'$.id'),CAST(j.key AS INTEGER),json_extract(j.value,'$.name'),json_extract(j.value,'$.key'),json_extract(j.value,'$.reps'),json_extract(j.value,'$.kg'),json_extract(j.value,'$.minutes'),json_extract(j.value,'$.exerciseId')
    FROM json_each(?) j WHERE EXISTS(SELECT 1 FROM workouts WHERE user_id=? AND id=? AND write_nonce=?)`).bind(user,p.id,JSON.stringify(sets.map(s=>({...s,key:exerciseKey(s.name)}))),user,p.id,nonce));
  }else{
   if(a.kind==='activityTrash'){p.protected=true;p.preview={kind:a.kind,id:p.id,version:old!.version,before:short(old!),after:null,removedSets:[]};}
   else{const fingerprint=await hashToken(signature(old!));add('NOT EXISTS(SELECT 1 FROM workouts WHERE user_id=? AND id<>? AND deleted_at IS NULL AND fingerprint=?)',user,p.id,fingerprint);}
   write('UPDATE workouts SET deleted_at=?,updated_at=? WHERE user_id=? AND id=? AND updated_at=?',a.kind==='activityTrash'?now:null,p.version,user,p.id,old!.version);
  }
  return p;
 }
 p.table='exercise_catalogue';
 if(a.kind==='exerciseCreate'||a.kind==='exerciseEdit'||a.kind==='exerciseTrash'||a.kind==='exerciseRestore'){
  const old=a.kind==='exerciseCreate'?null:await repo.getExercise(a.id);
  if(a.kind!=='exerciseCreate'){
   if(!old)return 404;
   if(old.version!==a.version||(old.deletedAt!==null)!==(a.kind==='exerciseRestore'))return 409;
   p.id=old.id;p.version=Math.max(now,old.version+1);
   add('EXISTS(SELECT 1 FROM exercise_catalogue WHERE user_id=? AND id=? AND updated_at=? AND deleted_at IS '+(a.kind==='exerciseRestore'?'NOT ':'')+'NULL)',user,p.id,old.version);
  }
  if(a.kind==='exerciseCreate'||a.kind==='exerciseEdit'){
   const f=a.data,key=exerciseKey(f.name),v=[f.name,key,JSON.stringify(f.aliases),JSON.stringify(f.aliases.map(exerciseKey)),JSON.stringify(f.groups)];
   add('NOT EXISTS(SELECT 1 FROM exercise_catalogue WHERE user_id=? AND id<>? AND deleted_at IS NULL AND name_key=?)',user,p.id,key);
   if(old)write('UPDATE exercise_catalogue SET name=?,name_key=?,aliases=?,alias_keys=?,groups_json=?,updated_at=? WHERE user_id=? AND id=? AND updated_at=?',...v,p.version,user,p.id,old.version);
   else write('INSERT INTO exercise_catalogue(user_id,id,name,name_key,aliases,alias_keys,groups_json,updated_at) SELECT ?,?,?,?,?,?,?,? WHERE 1=1',user,p.id,...v,p.version);
  }else{
   if(a.kind==='exerciseTrash'){p.protected=true;p.preview={kind:a.kind,id:p.id,version:old!.version,before:{name:old!.name,aliases:old!.aliases,groups:old!.groups},after:null};}
   else add('NOT EXISTS(SELECT 1 FROM exercise_catalogue WHERE user_id=? AND id<>? AND deleted_at IS NULL AND name_key=?)',user,p.id,exerciseKey(old!.name));
   write('UPDATE exercise_catalogue SET deleted_at=?,updated_at=? WHERE user_id=? AND id=? AND updated_at=?',a.kind==='exerciseTrash'?now:null,p.version,user,p.id,old!.version);
  }
  return p;
 }
 return 400;
}
export function activityConflict(e:unknown){return /UNIQUE constraint failed: (workouts.user_id, workouts.fingerprint|exercise_catalogue.user_id, exercise_catalogue.name_key)|workouts_fingerprint_live|exercise_catalogue_name/i.test(String(e));}
