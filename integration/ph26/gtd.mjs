// Fixed PH26 GTD operations. Server's Zod/domain validation is authoritative.
const str=(max=100)=>({type:'string',minLength:1,maxLength:max})
const nullable=s=>({...s,type:[s.type,'null']})
const enumOf=(...values)=>({type:'string',enum:values})
const statuses=['inbox','next','waiting','calendar','someday','reference','done']
const entity=enumOf('tasks','projects','contexts','tags'),catalogue=enumOf('contexts','tags')
const date={type:'string',pattern:'^\\d{4}-\\d{2}-\\d{2}$'}
const uuid={type:'string',format:'uuid'}
const version={type:'integer',minimum:0}
const id=str()
const title=str(500),name=str(40),outcome={type:'string',maxLength:10000}
const obj=(properties,required=Object.keys(properties))=>({type:'object',properties,required,additionalProperties:false})
const fields={title,notes:{type:'string',maxLength:20000},status:enumOf(...statuses),
 contextId:nullable(id),projectId:nullable(id),timeEstimate:{type:['string','null'],enum:['5','15','30','60',null]},
 energy:{type:['string','null'],enum:['low','mid','high',null]},waitingFor:{type:'string',maxLength:500},due:nullable(date),focus:nullable(date),urgent:{type:'boolean'},tagIds:{type:'array',items:id,maxItems:100,uniqueItems:true}}
const target={id,version}
const variant=(kind,props={})=>obj({kind:enumOf(kind),...props})
const actions=[
 variant('taskCreate',{fields:obj(fields,['title'])}),variant('taskEdit',{...target,fields:obj(fields,[])}),
 ...['taskComplete','taskReopen','taskTrash','taskRestore'].map(kind=>variant(kind,target)),
 variant('projectCreate',{fields:obj({title,outcome},['title'])}),
 variant('projectEdit',{...target,fields:obj({title,outcome,status:enumOf('active','done')},[])}),
 variant('projectStep',{...target,title}),variant('projectConvert',{...target,title,outcome,first:title}),
 variant('catalogueCreate',{entity:catalogue,name}),variant('catalogueRename',{entity:catalogue,...target,name}),variant('catalogueRemove',{entity:catalogue,...target})
]
export const gtdTools=[
 {name:'ph26_gtd_read',description:'Read the owner’s GTD tasks, projects, tags or contexts with filters and keyset pagination. Tasks include notes, status, due/focus dates, urgent, energy, duration, contextId/projectId/tagIds. No exact time of day or independent notes module exists. For daily plans combine due/focus/urgent queries with ph26_read calendar; do not infer task time or automate briefs. Follow nextCursor with identical filters until null, never guess identity or interpret a partial page as complete. Text filter is exact case-sensitive substring.',annotations:{readOnlyHint:true,idempotentHint:true},inputSchema:obj({entity,after:id,limit:{type:'integer',minimum:1,maximum:10},view:enumOf('live','trash'),status:enumOf(...statuses),projectId:nullable(id),contextId:nullable(id),tagId:id,urgent:{type:'boolean'},dateField:enumOf('due','focus'),from:date,to:date,projectStatus:enumOf('active','done'),text:str(200)},['entity'])},
 {name:'ph26_gtd_change',description:'Create/edit/complete/reopen/trash/restore tasks, create/edit projects, add project step, convert inbox task to project, create/rename/remove tags/contexts. Fields are explicit; taskEdit only changes supplied fields, including notes, status, dates and complete tagIds list. For existing entities use exact id/version from read; clarify ambiguous matches. Create and ordinary edit/complete immediately. For deletion or any due/focus change, first call WITHOUT token, show exact preview (including affected tasks, irreversible catalogue removal/detachment), WAIT for explicit confirmation in a later user message, then call again with identical action and operationId plus confirmationToken. Never auto-confirm. 202 is pending, not a mutation. On expiry/conflict re-read, do not retry with a new key or auto-confirm. Reuse identical key/body on transport retry. Only report confirmed receipt; no project deletion or permanent task purge exists.',annotations:{readOnlyHint:false,destructiveHint:true,idempotentHint:true},inputSchema:obj({operationId:uuid,action:{oneOf:actions},confirmationToken:uuid},['operationId','action'])}
]
const isObj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)
const exact=(x,keys)=>isObj(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k))
const uuidPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
export function matches(schema,x){
 if(schema.oneOf)return schema.oneOf.filter(s=>matches(s,x)).length===1
 const type=x===null?'null':Array.isArray(x)?'array':Number.isInteger(x)?'integer':typeof x
 if(!(Array.isArray(schema.type)?schema.type:[schema.type]).includes(type))return false
 if(schema.enum&&!schema.enum.includes(x))return false
 if(type==='object')return isObj(x)&&Object.keys(x).every(k=>Object.hasOwn(schema.properties,k)&&matches(schema.properties[k],x[k]))&&schema.required.every(k=>Object.hasOwn(x,k))
 if(type==='array')return x.length<=(schema.maxItems??Infinity)&&x.every(v=>matches(schema.items,v))&&(!schema.uniqueItems||new Set(x).size===x.length)
 if(type==='string')return x.length>=(schema.minLength??0)&&x.length<=(schema.maxLength??Infinity)&&(!schema.pattern||new RegExp(schema.pattern).test(x))&&(!schema.format||uuidPattern.test(x))
 if(type==='integer')return Number.isSafeInteger(x)&&x>=(schema.minimum??-Infinity)&&x<=(schema.maximum??Infinity)
 return true
}
export function gtdRequest(name,a,origin){
 const spec=gtdTools.find(t=>t.name===name)
 if(!spec||!matches(spec.inputSchema,a))return null
 const headers={'Content-Type':'application/json'}
 const prefix=origin+'/api/v1/ph26/gtd/'
 if(name==='ph26_gtd_read')return {url:prefix+'read',method:'POST',headers,body:JSON.stringify(a)}
 const {operationId,...body}=a
 return {url:prefix+'change',method:'POST',headers:{...headers,'Idempotency-Key':operationId.toLowerCase()},body:JSON.stringify(body)}
}
const taskKeys=['id','tagIds','title','notes','status','prevStatus','contextId','projectId','timeEstimate','energy','waitingFor','due','focus','urgent','createdAt','version','doneAt','deletedAt']
const timestamp=x=>x===null||matches(version,x)
const validItem=(e,t)=>{
 if(t==='tasks')return exact(e,taskKeys)&&matches(id,e.id)&&matches(version,e.version)&&matches(version,e.createdAt)&&timestamp(e.doneAt)&&timestamp(e.deletedAt)&&
  (e.prevStatus===null||statuses.filter(s=>s!=='done').includes(e.prevStatus))&&Object.entries(fields).every(([k,s])=>matches(s,e[k]))
 if(t==='projects')return exact(e,['id','title','outcome','status','createdAt','version'])&&matches(id,e.id)&&matches(title,e.title)&&matches(outcome,e.outcome)&&['active','done','someday'].includes(e.status)&&matches(version,e.createdAt)&&matches(version,e.version)
 return exact(e,['id','name','version'])&&matches(id,e.id)&&matches(name,e.name)&&matches(version,e.version)
}
const entityFor=a=>a.kind.startsWith('catalogue')?a.entity:a.kind==='projectStep'||a.kind.startsWith('task')?'tasks':'projects'
const targetIsNew=a=>['taskCreate','projectCreate','projectStep','projectConvert','catalogueCreate'].includes(a.kind)
export function gtdOutput(name,a,status,d){
 if(name==='ph26_gtd_read'){
  if(status!==200||!exact(d,['entity','items','nextCursor'])||d.entity!==a.entity||!Array.isArray(d.items)||d.items.length>(a.limit??10)||!d.items.every(e=>validItem(e,a.entity))||
   new Set(d.items.map(e=>e.id)).size!==d.items.length||d.nextCursor!==null&&(!matches(id,d.nextCursor)||d.nextCursor!==d.items.at(-1)?.id||d.nextCursor===a.after))return null
  return {status,...d}
 }
 const action=a.action,entity=entityFor(action),deleted=action.kind==='catalogueRemove'
 if(status===202){
  if(a.confirmationToken||!exact(d,['confirmationToken','expiresAt','preview'])||!matches(uuid,d.confirmationToken)||!matches(version,d.expiresAt))return null
  const p=d.preview
  const keys=['kind','entity','id','version','before','after','affectedTasks',...(deleted?['permanent']:[])]
  if(!exact(p,keys)||p.kind!==action.kind||p.entity!==entity||p.id!==action.id||p.version!==action.version||!matches(version,p.affectedTasks))return null
  if(deleted){if(p.permanent!==true||!exact(p.before,['name'])||!matches(name,p.before.name)||p.after!==null)return null}
  else{
   const short=v=>exact(v,['title','status','due','focus'])&&matches(title,v.title)&&statuses.includes(v.status)&&matches(nullable(date),v.due)&&matches(nullable(date),v.focus)
   if(!['taskEdit','taskTrash'].includes(action.kind)||!short(p.before)||p.affectedTasks!==1||(action.kind==='taskTrash'?p.after!==null:!short(p.after)))return null
  }
  return {status,confirmationRequired:true,...d,notice:'Изменение не выполнено. Покажите владельцу действие и дождитесь явного подтверждения в следующем сообщении.'}
 }
 if(status!==200||!exact(d,['action','entity','id','version','relatedId','relatedVersion'])||d.action!==action.kind||d.entity!==entity||!matches(id,d.id)||
  (!targetIsNew(action)&&d.id!==action.id)||(deleted?d.version!==null:!matches(version,d.version))||
  (['taskTrash','catalogueRemove'].includes(action.kind)&&!a.confirmationToken)||
  (action.kind==='projectConvert'?(d.relatedId!==action.id||!matches(version,d.relatedVersion)):(d.relatedId!==null||d.relatedVersion!==null)))return null
 return {status,...d}
}

// 0.8.1: versioned extensions; existing tools and exact wire stay unchanged.
const importance=enumOf('high','normal','low')
const checklistItem=obj({id:uuid,title:str(500),done:{type:'boolean'}})
const repeatRule=obj({unit:enumOf('day','week','month'),every:{type:'integer',minimum:1,maximum:365},start:date})
const repeatState=obj({...repeatRule.properties,seriesId:uuid,index:version})
const maybeObject=s=>({oneOf:[s,{type:'null'}]})
const metaFields={importance,deferUntil:nullable(date),waitingResult:{type:'string',maxLength:500},waitingReview:nullable(date),
 checklist:{type:'array',items:checklistItem,maxItems:50},repeat:maybeObject(repeatRule)}
const meta=obj(metaFields,[])
const readMeta=obj({...metaFields,repeat:maybeObject(repeatState),seriesId:nullable(uuid),completedOccurrence:{type:'boolean'},occurrenceDate:nullable(date),pendingSkipped:version})
const v2Fields={...fields,gtd:meta}
const actionsV2=[variant('taskCreate',{fields:obj(v2Fields,['title'])}),variant('taskEdit',{...target,fields:obj(v2Fields,[])}),...actions.slice(2)]
const readV2={...gtdTools[0].inputSchema.properties,entity:enumOf('tasks'),importance,deferred:{type:'boolean'},maxMinutes:{type:'integer',minimum:1,maximum:1440},energy:enumOf('low','mid','high')}
delete readV2.projectStatus
export const gtdV2Tools=[
 {name:'ph26_gtd_read_v2',description:'Read GTD tasks with importance, urgency, deferUntil, waiting result/review date, checklist and repeat rule/occurrenceDate/pendingSkipped. Use deferred:false for ordinary suggestions; include deferred tasks for explicit lookup. A deadline sooner than deferUntil requires a warning, not a reschedule. Unknown duration/energy is unknown; 60 means one hour or more. Do not propose future occurrences for today. Page until nextCursor is null; use old ph26_gtd_read for projects/tags/contexts. Read does not write history; pendingSkipped is elapsed periods not yet recorded.',annotations:{readOnlyHint:true,idempotentHint:true},inputSchema:obj(readV2,['entity'])},
 {name:'ph26_gtd_change_v2',description:'Same owner and receipts as ph26_gtd_change, plus task fields gtd {importance,deferUntil,waitingResult,waitingReview,checklist,repeat}. Classify explicit actionable capture as next (or requested list); unclear thoughts as inbox. Keep dates/estimates null unless provided, ask one question if critical. Never invent fields. Warn if deferUntil is after due. Checklist is a full list with stable UUID items; do not close task when all checked. Repeat only on next with explicit start, day/week/month and every; complete current normally, next is created atomically, no copied slot/deadline. To record elapsed periods without completion use taskEdit with fields:{gtd:{}} and current version (no schedule move). To stop repeat set repeat:null. For modification/stopping of existing series, removal, due/focus change, first obtain 202 preview, show exact terms, wait for explicit user confirmation in a later message and repeat identical operationId/action/token. Proposed project steps are not created until owner approves; create each using projectStep and exact project version. Do not auto-confirm or blindly retry. On success refresh read; only report confirmed receipt.',annotations:{readOnlyHint:false,destructiveHint:true,idempotentHint:true},inputSchema:obj({operationId:uuid,action:{oneOf:actionsV2},confirmationToken:uuid},['operationId','action'])},
 {name:'ph26_gtd_history_v2',description:'Read actual persisted completed/skipped occurrence ranges by task ID. A skipped range count refers to scheduled occurrences, not consecutive calendar dates. Follow nextCursor as before; pending elapsed periods appear separately in read_v2. No mutations.',annotations:{readOnlyHint:true,idempotentHint:true},inputSchema:obj({id,before:uuid},['id'])}
]
export function gtdV2Request(name,a,origin){
 const spec=gtdV2Tools.find(t=>t.name===name)
 if(!spec||!matches(spec.inputSchema,a))return null
 const headers={'Content-Type':'application/json'},prefix=origin+'/api/v1/ph26/gtd/'
 if(name==='ph26_gtd_read_v2')return {url:prefix+'read-v2',method:'POST',headers,body:JSON.stringify(a)}
 if(name==='ph26_gtd_history_v2')return {url:prefix+'history-v2',method:'POST',headers,body:JSON.stringify(a)}
 const {operationId,...body}=a
 return {url:prefix+'change-v2',method:'POST',headers:{...headers,'Idempotency-Key':operationId.toLowerCase()},body:JSON.stringify(body)}
}
export function gtdV2Output(name,a,status,d){
 if(name==='ph26_gtd_read_v2'){
  if(status!==200||!exact(d,['entity','items','nextCursor'])||d.entity!=='tasks'||!Array.isArray(d.items)||d.items.length>(a.limit??10))return null
  const items=d.items.map(x=>{if(!isObj(x))return null;const {gtd,...legacy}=x;return validItem(legacy,'tasks')&&matches(readMeta,gtd)&&new Set(gtd.checklist.map(x=>x.id)).size===gtd.checklist.length?x:null})
  if(items.some(x=>!x)||new Set(items.map(x=>x.id)).size!==items.length||d.nextCursor!==null&&(!matches(id,d.nextCursor)||d.nextCursor!==items.at(-1)?.id||d.nextCursor===a.after))return null
  return {status,...d}
 }
 if(name==='ph26_gtd_history_v2'){
  const history=obj({id:uuid,first:date,last:date,count:{type:'integer',minimum:1},outcome:enumOf('done','skipped'),at:version,unit:enumOf('day','week','month'),every:{type:'integer',minimum:1},anchor:date})
  if(status!==200||!exact(d,['items','nextCursor'])||!Array.isArray(d.items)||d.items.length>50||!d.items.every(x=>matches(history,x)&&x.first<=x.last)||new Set(d.items.map(x=>x.id)).size!==d.items.length||d.nextCursor!==null&&(!matches(uuid,d.nextCursor)||d.nextCursor!==d.items.at(-1)?.id||d.nextCursor===a.before))return null
  return {status,...d}
 }
 if(status===202&&d?.preview&&Object.hasOwn(d.preview,'repeatBefore')){
  const {repeatBefore,repeatAfter,...legacy}=d.preview
  if(!matches(maybeObject(repeatState),repeatBefore)||!matches(maybeObject(repeatRule),repeatAfter))return null
  const output=gtdOutput('ph26_gtd_change',a,status,{...d,preview:legacy})
  return output?{...output,preview:d.preview}:null
 }
 return gtdOutput('ph26_gtd_change',a,status,d)
}
