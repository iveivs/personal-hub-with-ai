// Test-only, in-memory HTTP fixture. Never use as a real authentication server.
import {makeSeries,changeSeries} from '../../shared/calendar/model.ts';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
let loggedIn=false,failNext=true,conflictNext=true,version=100;
const tasks=[];
const calendar=[];
let failCalendarCreate=true;
const diaries={sleep:[],meals:[],workouts:[],finance:[]};
const metrics=new Map();
const financeGeneration=crypto.randomUUID();let financeRevision=0;
const ledger={accounts:[{id:"synthetic-card",name:"Тестовый счёт",kind:"card",openingMinor:null,openingDay:"2026-01-01"}],categories:[],entries:[],obligations:[],estimates:[],defaultAccountId:"synthetic-card"};
const sleepRatings=new Map();
const nutritionDays=new Map();
let nutritionGoal={mode:'maintain',kcal:null,protein:null,fat:null,carbs:null,version:null};
let sleepGoal={minutes:null,version:null};
const contexts=[{id:'context-1',name:'@везде',version:1}];
const dist=resolve('dist');
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.png':'image/png'};
function json(res,value,status=200){res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(value));}
async function body(req){const chunks=[];for await(const chunk of req)chunks.push(chunk);return JSON.parse(Buffer.concat(chunks).toString('utf8'));}
const server=createServer(async(req,res)=>{
 try{
  const path=new URL(req.url,'http://127.0.0.1:4173').pathname,method=req.method;
  if(path==='/auth/github'){loggedIn=true;res.writeHead(303,{Location:'/#/inbox'});return res.end();}
  if(path==='/auth/logout'&&method==='POST'){loggedIn=false;return json(res,{authenticated:false});}
  if(path.startsWith('/api/v1/')){
   if(!loggedIn)return json(res,{error:'unauthorized'},401);
   if(path==='/api/v1/session')return json(res,{authenticated:true,expiresAt:Date.now()+3600000});
   if(path==='/api/v1/contexts/initialize')return json(res,{items:contexts});
   if(path==='/api/v1/tags'||path==='/api/v1/projects')return json(res,{items:[]});
   if(path==='/api/v1/review')return json(res,{checks:{},lastDone:null,version:null});
   if(path==='/api/v1/tasks'&&method==='GET')return json(res,{items:new URL(req.url,'http://localhost').searchParams.get('view')==='trash'?[]:tasks,nextCursor:null});
   if(path==='/api/v1/tasks'&&method==='POST'){
    const draft=await body(req);
    if(failNext){failNext=false;return json(res,{error:'unavailable'},503);}
    const task={id:'synthetic-'+(tasks.length+1),title:draft.title,notes:'',status:'inbox',contextId:null,timeEstimate:null,energy:null,projectId:null,waitingFor:'',due:null,focus:null,createdAt:Date.now(),doneAt:null,tagIds:draft.tagIds??[],urgent:false,prevStatus:null,version:++version,deletedAt:null};
    tasks.push(task);return json(res,task,201);
   }
   if(path.startsWith('/api/v1/tasks/')&&method==='PATCH'){
    const task=tasks.find(t=>t.id===path.split('/').at(-1)),draft=await body(req);
    if(!task)return json(res,{error:'not_found'},404);
    if(conflictNext){conflictNext=false;task.title='Изменено на другом устройстве';task.version=++version;return json(res,{error:'conflict'},409);}
    if(draft.version!==task.version)return json(res,{error:'conflict'},409);
    Object.assign(task,draft,{version:++version});return json(res,task);
   }
   const [kind,id,action]=path.slice('/api/v1/'.length).split('/');
   if(kind==='finance'){
    if(id==='status')return json(res,{status:'active',generation:financeGeneration,operation:null,retentionUntil:null});
    if(id==='ledger'||id==='read')return json(res,{generation:financeGeneration,revision:financeRevision,ledger,nextCursor:null});
    if(id==='change'&&method==='POST'){const v=await body(req);if(v.revision!==financeRevision)return json(res,{error:'conflict'},409);for(const a of v.actions){if(a.kind==='trash'||a.kind==='restore'){const e=ledger.entries.find(e=>e.id===a.id);e.deleted=a.kind==='trash';}else {const xs=ledger[a.kind==='category'?'categories':a.kind==='entry'?'entries':'accounts'];const i=xs.findIndex(e=>e.id===a.data.id);if(i<0)xs.push(a.data);else xs[i]=a.data;}}return json(res,{revision:++financeRevision,replayed:false});}
   }
   if(kind==='calendar'){
    if(!id&&method==='GET')return json(res,{items:calendar,nextCursor:null});
    if(!id&&method==='POST'){
     const draft=await body(req);
     if(failCalendarCreate){failCalendarCreate=false;return json(res,{error:'unavailable'},503);}
     const existing=calendar.find(s=>s.id===draft.id);
     if(existing)return json(res,existing);
     const row=makeSeries(draft.id,draft.data,++version);calendar.push(row);return json(res,row,201);
    }
    const index=calendar.findIndex(r=>r.id===id);
    if(index<0)return json(res,{error:'not_found'},404);
    if(method==='POST'&&action==='change'){
     const draft=await body(req),previous=calendar[index];
     if(previous.version!==draft.version)return json(res,{error:'conflict'},409);
     const result=changeSeries(previous,draft,++version,crypto.randomUUID());
     calendar[index]=result.current;if(result.next)calendar.push(result.next);
     return json(res,result);
    }
    return json(res,calendar[index]);
   }

   if(kind==='sleep'&&id==='ratings'){
    if(!action&&method==='GET')return json(res,{items:[...sleepRatings.values()],nextCursor:null});
    if(action&&method==='PUT'){
     const draft=await body(req),previous=sleepRatings.get(action);
     if(draft.version!==(previous?.version??null))return json(res,{error:'conflict'},409);
     const row={day:action,rating:draft.rating,version:++version};sleepRatings.set(action,row);return json(res,row);
    }
   }
   if(kind==='sleep'&&id==='goal'){
    if(method==='GET')return json(res,sleepGoal);
    if(method==='PUT'){const draft=await body(req);if(draft.version!==sleepGoal.version)return json(res,{error:'conflict'},409);sleepGoal={minutes:draft.minutes,version:++version};return json(res,sleepGoal);}
   }
   if(kind==='workouts'&&id==='read'&&method==='POST'){
    const q=await body(req);return json(res,{kind:q.kind,items:[],nextCursor:null});
   }
   if(kind==='meals'&&id==='read'&&method==='POST'){
    const q=await body(req);
    if(q.kind==='goal')return json(res,{kind:q.kind,goal:nutritionGoal});
    return json(res,{kind:q.kind,items:q.kind==='days'?[...nutritionDays.values()]:[],nextCursor:null});
   }
   if(kind==='meals'&&id==='change'&&method==='POST'){
    const a=await body(req);
    if(a.kind==='daySet'){const old=nutritionDays.get(a.day);if(a.version!==(old?.version??null))return json(res,{error:'conflict'},409);const row={day:a.day,complete:a.complete,version:++version};nutritionDays.set(a.day,row);return json(res,{action:a.kind,id:a.day,version:row.version});}
    if(a.kind==='goalSet'){if(a.version!==nutritionGoal.version)return json(res,{error:'conflict'},409);nutritionGoal={...a.data,version:++version};return json(res,{action:a.kind,id:'goal',version:nutritionGoal.version});}
   }
   if(Object.hasOwn(diaries,kind)){
    const list=diaries[kind];
    const convert=draft=>{
     if(kind==='sleep'){
      const wall=ms=>{const d=new Date(ms),parts=new Intl.DateTimeFormat('en-CA',{timeZone:draft.timezone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(d);const get=t=>parts.find(p=>p.type===t)?.value;return get('year')+'-'+get('month')+'-'+get('day')+'T'+get('hour')+':'+get('minute');};
      return draft.startMs===null?{...draft,start:null,end:null}:{...draft,start:wall(draft.startMs),end:wall(draft.endMs),day:wall(draft.endMs).slice(0,10)};
     }
     return kind==='workouts'?{...draft,source:'manual',externalId:null}:draft;
    };
    if(!id&&method==='GET'){
     const trash=new URL(req.url,'http://localhost').searchParams.get('view')==='trash';
     return json(res,{items:list.filter(row=>(row.deletedAt!==null)===trash),nextCursor:null});
    }
    if(!id&&method==='POST'){
     const draft=await body(req),row={...convert(draft),id:kind+'-'+(list.length+1),createdAt:Date.now(),version:++version,deletedAt:null};
     list.push(row);return json(res,row,201);
    }
    const row=list.find(r=>r.id===id);
    if(!row)return json(res,{error:'not_found'},404);
    const draft=await body(req);
    if(draft.version!==row.version)return json(res,{error:'conflict'},409);
    if(method==='PUT')Object.assign(row,convert(draft.data));
    else if(action==='trash'||action==='restore')row.deletedAt=action==='trash'?Date.now():null;
    else return json(res,{error:'not_found'},404);
    row.version=++version;return json(res,row);
   }
   if(kind==='metrics'&&id){
    const row=metrics.get(id)??{day:id,energy:null,wellbeing:'',summary:'',version:null};
    if(method==='GET')return json(res,row);
    const draft=await body(req);
    if(draft.version!==row.version)return json(res,{error:'conflict'},409);
    const next={...row,...draft,version:++version};metrics.set(id,next);return json(res,next);
   }
   return json(res,{error:'not_found'},404);
  }
  const file=resolve(dist,'.'+(path==='/'?'/index.html':path));
  if(!file.startsWith(dist+sep)){res.writeHead(403);return res.end();}
  try{const data=await readFile(file);res.writeHead(200,{'Content-Type':mime[extname(file)]??'application/octet-stream'});res.end(data);}
  catch{res.writeHead(404);res.end();}
 }catch{json(res,{error:'fixture_error'},500);}
});
server.listen(4173,'127.0.0.1');
