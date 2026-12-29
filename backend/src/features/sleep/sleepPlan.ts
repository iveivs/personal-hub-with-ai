import {sleepSchema,type SleepAction,type SleepFields} from './sleepSchema';
import {SleepRepository,periodValues,type SleepPlan,type SleepRecord} from './sleepRepository';
import {sleepMinutes} from '../../../../shared/sleep/model';
type Value=string|number|null;
const short=(f:SleepRecord|SleepFields)=>({type:f.type,day:f.day,start:f.start,end:f.end,timezone:f.timezone,minutes:sleepMinutes({...f,id:'preview'}),approximate:f.approximate,awakeMinutes:f.awakeMinutes});
export async function planSleep(repo:SleepRepository,a:SleepAction,now:number,request?:string):Promise<SleepPlan|400|404|409>{
 const db=repo.db,user=repo.owner;
 const guard=request?' AND EXISTS(SELECT 1 FROM ph26_sleep_changes WHERE request_id=?)':'',guardArgs:Value[]=request?[request]:[];
 const p:SleepPlan={id:crypto.randomUUID(),version:now,condition:'1=1',args:[],writes:[],protected:false,preview:null};
 const write=(sql:string,...args:Value[])=>p.writes.push(db.prepare(sql+guard+' RETURNING 1 AS saved').bind(...args,...guardArgs));
 const exists=(table:string,field:string,key:string,version:number|null,extra='')=>{
  p.condition=(version===null?'NOT ':'')+'EXISTS(SELECT 1 FROM '+table+' WHERE user_id=? AND '+field+'=?'+(version===null?'':' AND updated_at=?')+extra+')';
  p.args=version===null?[user,key]:[user,key,version];
 };
 if(a.kind==='periodCreate'){
  const parsed=sleepSchema.safeParse(a.data);if(!parsed.success)return 400;
  const f=parsed.data;
  write('INSERT INTO sleep(user_id,id,created_at,updated_at,type,start_at,end_at,timezone,day,quality,notes,start_local,end_local,duration_minutes,awake_minutes,approximate) SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,? WHERE 1=1',user,p.id,now,now,...periodValues(f));
  // Legacy interval clients may still send quality. A separately chosen daily
  // rating is never overwritten; new clients use ratingSet explicitly.
  if(f.quality!==null)p.writes.push(db.prepare('INSERT INTO sleep_ratings(user_id,day,rating,updated_at) SELECT ?,?,?,? WHERE EXISTS(SELECT 1 FROM sleep WHERE user_id=? AND id=?)'+guard+' ON CONFLICT DO NOTHING').bind(user,f.day,f.quality,now,user,p.id,...guardArgs));
  return p;
 }
 if(a.kind==='periodEdit'||a.kind==='periodTrash'||a.kind==='periodRestore'){
  const t=await repo.get(a.id);if(!t)return 404;
  const restoring=a.kind==='periodRestore';
  if(t.version!==a.version||restoring!==(t.deletedAt!==null))return 409;
  p.id=t.id;p.version=Math.max(now,t.version+1);
  const state=restoring?' AND deleted_at IS NOT NULL':' AND deleted_at IS NULL';
  exists('sleep','id',t.id,t.version,state);
  if(a.kind==='periodEdit'){
   const parsed=sleepSchema.safeParse(a.data);if(!parsed.success)return 400;
   const f={...parsed.data,quality:t.quality}; // preserve original per-period rating provenance
   p.protected=t.day!==f.day||t.startMs!==f.startMs||t.endMs!==f.endMs||t.timezone!==f.timezone;
   if(p.protected)p.preview={kind:a.kind,id:t.id,version:t.version,before:short(t),after:short(f)};
   write('UPDATE sleep SET type=?,start_at=?,end_at=?,timezone=?,day=?,quality=?,notes=?,start_local=?,end_local=?,duration_minutes=?,awake_minutes=?,approximate=?,updated_at=? WHERE user_id=? AND id=? AND updated_at=?'+state,...periodValues(f),p.version,user,t.id,t.version);
  }else{
   if(a.kind==='periodTrash'){p.protected=true;p.preview={kind:a.kind,id:t.id,version:t.version,before:short(t),after:null};}
   write('UPDATE sleep SET deleted_at=?,updated_at=? WHERE user_id=? AND id=? AND updated_at=?'+state,restoring?null:now,p.version,user,t.id,t.version);
  }
  return p;
 }
 if(a.kind==='ratingSet'){
  const current=await repo.getRating(a.day);if(current.version!==a.version)return 409;
  p.id=a.day;p.version=Math.max(now,(current.version??-1)+1);
  exists('sleep_ratings','day',a.day,a.version);
  if(a.rating===null&&current.rating!==null){p.protected=true;p.preview={kind:a.kind,id:a.day,version:a.version,before:{rating:current.rating},after:null};}
  if(a.version===null)write('INSERT INTO sleep_ratings(user_id,day,rating,updated_at) SELECT ?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM sleep_ratings WHERE user_id=? AND day=?)',user,a.day,a.rating,p.version,user,a.day);
  else write('UPDATE sleep_ratings SET rating=?,updated_at=? WHERE user_id=? AND day=? AND updated_at=?',a.rating,p.version,user,a.day,a.version);
  return p;
 }
 if(a.kind==='goalSet'){
  const current=await repo.getGoal();if(current.version!==a.version)return 409;
  p.id='goal';p.version=Math.max(now,(current.version??-1)+1);
  p.condition=(a.version===null?'NOT ':'')+'EXISTS(SELECT 1 FROM sleep_goals WHERE user_id=?'+(a.version===null?'':' AND updated_at=?')+')';
  p.args=a.version===null?[user]:[user,a.version];
  if(a.version===null)write('INSERT INTO sleep_goals(user_id,minutes,updated_at) SELECT ?,?,? WHERE NOT EXISTS(SELECT 1 FROM sleep_goals WHERE user_id=?)',user,a.minutes,p.version,user);
  else write('UPDATE sleep_goals SET minutes=?,updated_at=? WHERE user_id=? AND updated_at=?',a.minutes,p.version,user,a.version);
  return p;
 }
 return 400;
}
export function sleepConflict(e:unknown){return String(e).includes('sleep_overlap')?'sleep_overlap':String(e).includes('sleep_duplicate')?'sleep_duplicate':null;}
