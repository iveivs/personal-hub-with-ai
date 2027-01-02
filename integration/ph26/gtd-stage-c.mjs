import {matches} from './gtd.mjs'
const str=(max,min=0)=>({type:'string',minLength:min,maxLength:max})
const nullable=s=>({...s,type:[s.type,'null']})
const enumOf=(...values)=>({type:'string',enum:values})
const id=str(100,1),uuid={type:'string',format:'uuid'},num={type:'integer',minimum:0},bool={type:'boolean'},date={type:'string',pattern:'^\\d{4}-\\d{2}-\\d{2}$'},time={type:'string',pattern:'^(?:[01]\\d|2[0-3]):[0-5]\\d$'}
const obj=(properties,required=Object.keys(properties))=>({type:'object',properties,required,additionalProperties:false})
const array=(items,maxItems)=>({type:'array',items,maxItems})
const fields={title:str(500),text:str(20000),tags:array(str(40,1),20),taskId:nullable(id),projectId:nullable(id)}
const note=obj({...fields,id,createdAt:num,version:num,deletedAt:nullable(num)})
const target={id,version:num}
const action={oneOf:[
 obj({kind:enumOf('create'),fields:obj(fields)}),
 obj({kind:enumOf('edit'),...target,fields:obj(fields)}),
 ...['trash','restore'].map(kind=>obj({kind:enumOf(kind),...target})),
 ...['createTask','createProject'].map(kind=>obj({kind:enumOf(kind),...target,title:str(500,1)}))
]}
const query=obj({view:enumOf('live','trash'),after:id,text:str(500),tag:str(40)},[])
const brief=obj({mode:enumOf('dashboard','morning','evening','weekly'),anchor:date,from:date,to:date,context:str(100),energy:enumOf('low','mid','high'),maxMinutes:{type:'integer',minimum:1,maximum:1440},windowStart:time,windowEnd:time},['mode','anchor','from','to'])
const tool=(name,description,inputSchema,readOnlyHint)=>({name,description,inputSchema,annotations:{readOnlyHint,destructiveHint:!readOnlyHint,idempotentHint:true}})
export const stageCTools=[
 tool('ph26_notes_read','Read independent notes (not task notes), search case-insensitively with text and exact tag, view live/trash; follow nextCursor with identical filters until null. Preserve original text and links. Do not fetch unrelated notes.',query,true),
 tool('ph26_notes_change','Create/edit standalone note, retain original when linking or creating a task/project. Fields are complete: title or text, tags array, taskId/projectId null unless known. Use exact note id/version from read. createTask creates an inbox task, createProject creates an active project, both atomically linked to note without copying its body. For trash, first call WITHOUT confirmationToken, show exact preview and wait for explicit approval in a subsequent message, then repeat identical operationId/action/token. Never auto-confirm; 202 is not deletion. Restore is explicit; no permanent purge. Idempotent exact replay, no blind retries. On conflict re-read.',obj({operationId:uuid,action,confirmationToken:uuid},['operationId','action']),false),
 tool('ph26_gtd_brief','Read actual GTD snapshot and period completion facts, morning (anchor), evening (facts anchor, plan tomorrow), weekly (next Monday–Sunday) or dashboard. Inclusive Moscow dates from/to (max 366 days), anchor explicitly required. If user supplies available hours, context, energy or minutes pass them; otherwise do not invent. No confirmed calendar slots when scheduleComplete is false; missing duration/context/energy explicitly uncertain. No proposals reserve time or complete tasks. Show candidate plan and wait for explicit owner approval, then use ph26_task_interval with fresh version and its confirmation protocol; never auto-confirm or move anything. Completed means retained doneAt, not full audit history; null trend means unknown/no retained facts, not zero productivity. No background delivery.',brief,true)
]
export function stageCRequest(name,a,origin){
 const spec=stageCTools.find(t=>t.name===name)
 if(!spec||!matches(spec.inputSchema,a))return null
 if(name==='ph26_notes_change'&&a.action.kind!=='trash'&&a.confirmationToken)return null
 if(name==='ph26_gtd_brief'&&((a.windowStart===undefined)!==(a.windowEnd===undefined)||a.windowStart&&a.windowStart>=a.windowEnd||a.from>a.to))return null
 const path=name==='ph26_notes_read'?'notes/read':name==='ph26_notes_change'?'notes/change':'brief'
 return {url:origin+'/api/v1/ph26/gtd/'+path,method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(a)}
}
const shortFields={id,title:str(500,1),status:enumOf('inbox','next','waiting','calendar','someday','reference','done'),due:nullable(date),focus:nullable(date),waitingFor:str(500),waitingResult:str(500),waitingReview:nullable(date),deferUntil:nullable(date),reserved:bool,doneAt:nullable(num),deletedAt:nullable(num)}
const short=obj(shortFields),span=obj({from:date,to:date}),free=obj({start:num,end:num}),maybe=s=>({oneOf:[s,{type:'null'}]})
const outputSchema=obj({asOf:num,today:date,period:span,historyComplete:{type:'boolean',enum:[false]},
 counts:obj({active:num,overdue:num,waiting:num,completed:num}),active:array(short,2000),overdue:array(short,2000),waiting:array(short,2000),inbox:array(short,2000),ideas:array(short,2000),
 completed:array(obj({...shortFields,day:date}),2000),trend:array(obj({...span.properties,count:nullable(num)}),366),
 projects:array(obj({id,title:str(500,1),done:num,total:num,next:maybe(obj({id,title:str(500,1)}))}),1000),
 mode:brief.properties.mode,anchor:date,range:span,scheduleComplete:bool,schedule:array(obj({day:date,free:array(free,10000),busy:array(obj({title:str(250,1),start:num,end:num,taskId:nullable(id)}),10000)}),7),
 proposals:array(obj({id,title:str(500,1),day:date,minutes:nullable(num),reason:str(1000),slot:maybe(free),uncertain:bool,due:nullable(date),focus:nullable(date)}),35),
 eveningDone:array(short,2000),remaining:array(short,2000),warnings:array(obj({id,title:str(500,1),due:date,deferUntil:date}),2000)
})
export function stageCOutput(name,a,status,d){
 if(name==='ph26_notes_read'){
  if(status!==200||!matches(obj({items:array(note,10),nextCursor:nullable(id)}),d)||new Set(d.items.map(x=>x.id)).size!==d.items.length||d.nextCursor&&(d.nextCursor!==d.items.at(-1)?.id||d.nextCursor===a.after)||d.items.some(n=>(a.view==='trash')!==(n.deletedAt!==null)))return null
  return {status,...d}
 }
 if(name==='ph26_notes_change'){
  if(status===202){if(a.action.kind!=='trash'||a.confirmationToken||!matches(obj({id,title:str(500,1),version:num,confirmationToken:uuid,expiresAt:num}),d)||d.id!==a.action.id||d.version!==a.action.version)return null
   return {status,confirmationRequired:true,...d,notice:'Заметка не удалена. Дождитесь явного подтверждения владельца в следующем сообщении.'}
  }
  if(status!==200||!matches(obj({id,version:num,relatedId:nullable(id)}),d)||d.id!==(a.action.kind==='create'?a.operationId.toLowerCase():a.action.id)||(['createTask','createProject'].includes(a.action.kind)!==(d.relatedId!==null))||a.action.kind==='trash'&&!a.confirmationToken)return null
  return {status,...d}
 }
 if(status!==200||!matches(outputSchema,d)||d.mode!==a.mode||d.anchor!==a.anchor||d.period.from!==a.from||d.period.to!==a.to||d.counts.active!==d.active.length||d.counts.waiting!==d.waiting.length||d.counts.overdue!==d.overdue.length||d.counts.completed!==d.completed.length||!d.scheduleComplete&&(d.schedule.some(s=>s.free.length)||d.proposals.some(p=>p.slot))||d.proposals.some(p=>p.slot&&(!d.schedule.some(s=>s.day===p.day&&s.free.some(f=>f.start<=p.slot.start&&p.slot.end<=f.end))||p.slot.start>=p.slot.end)))return null
 return {status,...d}
}
