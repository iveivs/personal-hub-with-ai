import {matches} from './gtd.mjs'
const enumOf=(...values)=>({type:'string',enum:values})
const obj=(properties,required=Object.keys(properties))=>({type:'object',properties,required,additionalProperties:false})
const str=(max=100)=>({type:'string',minLength:1,maxLength:max})
const nullable=s=>({...s,type:[s.type,'null']})
const num=(minimum=0,maximum=Number.MAX_SAFE_INTEGER)=>({type:'integer',minimum,maximum})
const version=num(),uuid={type:'string',format:'uuid'},id=str()
const date={type:'string',pattern:'^\\d{4}-\\d{2}-\\d{2}$'}
const wall={type:'string',pattern:'^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}(?:[+-]\\d{2}:\\d{2})?$'}
const type=enumOf('night','nap','day'),zone=str(80),rating=nullable(num(1,5)),goal=nullable(num(1,1440))
const instant={type:'integer',minimum:Date.UTC(1900,0,1),maximum:Date.UTC(2200,0,1)}
const dataFields={type,day:date,start:nullable(wall),end:nullable(wall),startMs:nullable(instant),endMs:nullable(instant),timezone:zone,durationMinutes:nullable(num(1,525600)),awakeMinutes:nullable(num(0,525600)),approximate:{type:'boolean'},notes:{type:'string',maxLength:20000}}
const target={id,version},variant=(kind,props={})=>obj({kind:enumOf(kind),...props})
const actions=[
 variant('periodCreate',{data:obj(dataFields,['type'])}),
 variant('periodEdit',{...target,data:obj(dataFields,['type','timezone','notes','approximate','awakeMinutes'])}),
 variant('periodTrash',target),variant('periodRestore',target),
 variant('ratingSet',{day:date,version:nullable(version),rating}),variant('goalSet',{version:nullable(version),minutes:goal})
]
const ranges=['day','rolling7','rolling30','rolling90','rolling180','rolling365','week','month','quarter','halfyear','year','all']
export const sleepTools=[
 {name:'ph26_sleep_read',description:'Read the owner’s sleep periods (live/trash), day ratings (one optional 1–5 per day), or current goal. Days are wake dates in the original zone, default Europe/Moscow. Follow nextCursor with same filters until null, never guess identity or missing boundaries. Duration-only periods have null start/end; awakeMinutes null means unknown, not zero. quality is legacy original per-period rating, not the current day rating.',annotations:{readOnlyHint:true,idempotentHint:true},inputSchema:obj({kind:enumOf('periods','ratings','goal'),from:date,to:date,after:id,view:enumOf('live','trash'),limit:num(1,30)},['kind'])},
 {name:'ph26_sleep_stats',description:'Sleep summary and actual daily trends for anchor date: day, rolling7/30/90/180/365, calendar week/month/quarter/halfyear/year, all. Default to relevant rolling range (usually rolling7). Missing sleep days excluded; ratings only where supplied, known times only, approximate marked. Goal may be null. nextCursor pages daily trends; summary covers entire range. Use wake date, by default Moscow.',annotations:{readOnlyHint:true,idempotentHint:true},inputSchema:obj({period:enumOf(...ranges),anchor:date,after:date,limit:num(1,31)},['period','anchor'])},
 {name:'ph26_sleep_change',description:'Create/edit/trash/restore a sleep period, set daily rating, set nullable goal. Main/night and optional nap/day are separate periods; never add a third total record. Use known wall start/end YYYY-MM-DDTHH:mm in explicit IANA zone (default Europe/Moscow) or exact epoch ms pair, or day + durationMinutes only. Never invent time bounds, timezone, rating, goal or awake minutes. For DST ambiguous local times ask for offset, append ±HH:mm. durationMinutes is gross reported length before any supplied awakeMinutes; if user reports net sleep do not subtract unknown breaks. Mark approximate:true when approximate. For edit use full draft from read (omit legacy quality, preserve original timezone/notes/approx/awake; choose either epoch pair or wall pair, not both). For separate daily rating use ratingSet with version from read, null version if absent. For ANY trash, move of known date/time/zone, or clearing rating, first call WITHOUT token, show preview, WAIT for separate explicit owner confirmation in next message; only then retry identical action/operationId plus token. 202 is pending, not a write. Ordinary create/edit, rating/goal set immediately. Clarify ambiguity, do not auto-confirm/retry conflicts. Replay identical key/body on transport retry; report actual receipt only.',annotations:{readOnlyHint:false,destructiveHint:true,idempotentHint:true},inputSchema:obj({operationId:uuid,action:{oneOf:actions},confirmationToken:uuid},['operationId','action'])}
]
export function sleepRequest(name,a,origin){
 const spec=sleepTools.find(t=>t.name===name)
 if(!spec||!matches(spec.inputSchema,a))return null
 const headers={'Content-Type':'application/json'},prefix=origin+'/api/v1/ph26/sleep/'
 if(name==='ph26_sleep_change'){const {operationId,...body}=a;return {url:prefix+'change',method:'POST',headers:{...headers,'Idempotency-Key':operationId.toLowerCase()},body:JSON.stringify(body)}}
 return {url:prefix+(name==='ph26_sleep_stats'?'stats':'read'),method:'POST',headers,body:JSON.stringify(a)}
}
const exact=(x,keys)=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k))
const numeric=x=>typeof x==='number'&&Number.isFinite(x)
const nullableNumber=x=>x===null||numeric(x)
const check=(schema,v)=>matches(schema,v)
const itemKeys=['id','type','day','start','end','startMs','endMs','timezone','durationMinutes','awakeMinutes','approximate','quality','notes','createdAt','version','deletedAt']
function period(p){
 if(!exact(p,itemKeys)||!check(id,p.id)||!check(type,p.type)||!check(date,p.day)||!check(zone,p.timezone)||!check(rating,p.quality)||typeof p.notes!=='string'||p.notes.length>20000||
  !check(version,p.createdAt)||!check(version,p.version)||!check(nullable(version),p.deletedAt)||typeof p.approximate!=='boolean'||!check(nullable(num()),p.awakeMinutes))return false
 if(p.startMs===null&&p.endMs===null)return p.start===null&&p.end===null&&check(num(1,525600),p.durationMinutes)&&(p.awakeMinutes===null||p.awakeMinutes<p.durationMinutes)
 return check(instant,p.startMs)&&check(instant,p.endMs)&&p.endMs>p.startMs&&check(wall,p.start)&&check(wall,p.end)&&p.durationMinutes===null&&(p.awakeMinutes===null||p.awakeMinutes<(p.endMs-p.startMs)/60000)
}
const dayRating=r=>exact(r,['day','rating','version'])&&check(date,r.day)&&check(rating,r.rating)&&check(nullable(version),r.version)
const targetGoal=g=>exact(g,['minutes','version'])&&check(goal,g.minutes)&&check(nullable(version),g.version)
const validCursor=(d,a,key)=>d.nextCursor===null||typeof d.nextCursor==='string'&&d.nextCursor===d[key].at(-1)?.[key==='days'?'day':a.kind==='periods'?'id':'day']&&d.nextCursor!==a.after
function validStats(d,a){
 if(!exact(d,['period','anchor','summary','days','nextCursor'])||d.period!==a.period||d.anchor!==a.anchor||!Array.isArray(d.days)||d.days.length>(a.limit??31)||!validCursor(d,a,'days'))return false
 const s=d.summary
 if(!exact(s,['from','to','count','averageMinutes','ratingCount','averageRating','goalMinutes','averageGoalDeviationMinutes','approximateDays'])||
 !check(nullable(date),s.from)||!check(nullable(date),s.to)||!check(version,s.count)||!check(version,s.ratingCount)||!check(version,s.approximateDays)||!check(goal,s.goalMinutes)||
 !nullableNumber(s.averageMinutes)||!nullableNumber(s.averageRating)||!nullableNumber(s.averageGoalDeviationMinutes)||s.count===0!==(s.averageMinutes===null)||s.ratingCount===0!==(s.averageRating===null))return false
 return d.days.every(x=>exact(x,['day','totalMinutes','rating','approximate','goalDeviationMinutes','knownTimes'])&&check(date,x.day)&&nullableNumber(x.totalMinutes)&&check(rating,x.rating)&&typeof x.approximate==='boolean'&&nullableNumber(x.goalDeviationMinutes)&&Array.isArray(x.knownTimes)&&
  x.knownTimes.every(t=>exact(t,['id','type','start','end','timezone','approximate'])&&check(id,t.id)&&check(type,t.type)&&check(wall,t.start)&&check(wall,t.end)&&check(zone,t.timezone)&&typeof t.approximate==='boolean'))
}
export function sleepOutput(name,a,status,d){
 if(name==='ph26_sleep_read'){
  if(status!==200||!d||d.kind!==a.kind)return null
  if(a.kind==='goal')return exact(d,['kind','goal'])&&targetGoal(d.goal)?{status,...d}:null
  return exact(d,['kind','items','nextCursor'])&&Array.isArray(d.items)&&d.items.length<=(a.limit??10)&&d.items.every(a.kind==='periods'?period:dayRating)&&validCursor(d,a,'items')?{status,...d}:null
 }
 if(name==='ph26_sleep_stats')return status===200&&validStats(d,a)?{status,...d}:null
 const action=a.action,expectedId=action.kind==='goalSet'?'goal':action.kind==='ratingSet'?action.day:action.id
 if(status===202){
  if(a.confirmationToken||!exact(d,['confirmationToken','expiresAt','preview'])||!check(uuid,d.confirmationToken)||!check(version,d.expiresAt))return null
  const p=d.preview,short=v=>exact(v,['type','day','start','end','timezone','minutes','approximate','awakeMinutes'])&&check(type,v.type)&&check(date,v.day)&&check(nullable(wall),v.start)&&check(nullable(wall),v.end)&&check(zone,v.timezone)&&numeric(v.minutes)&&typeof v.approximate==='boolean'&&check(nullable(num()),v.awakeMinutes)
  if(!exact(p,['kind','id','version','before','after'])||p.kind!==action.kind||p.id!==expectedId||p.version!==action.version)return null
  if(action.kind==='ratingSet'){if(action.rating!==null||!exact(p.before,['rating'])||!check(num(1,5),p.before.rating)||p.after!==null)return null}
  else if(!['periodEdit','periodTrash'].includes(action.kind)||!short(p.before)||(action.kind==='periodTrash'?p.after!==null:!short(p.after)))return null
  return {status,confirmationRequired:true,...d,notice:'Изменение не выполнено. Покажите владельцу действие и дождитесь явного подтверждения в следующем сообщении.'}
 }
 if(status!==200||!exact(d,['action','id','version'])||d.action!==action.kind||!check(id,d.id)||!check(version,d.version)||expectedId!==undefined&&expectedId!==d.id||action.kind==='periodTrash'&&!a.confirmationToken)return null
 return {status,...d}
}
