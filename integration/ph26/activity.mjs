const en=(...values)=>({type:'string',enum:values})
const obj=(properties,required=Object.keys(properties))=>({type:'object',properties,required,additionalProperties:false})
const str=(max=100,min=1)=>({type:'string',minLength:min,maxLength:max})
const nullable=s=>({oneOf:[s,{type:'null'}]})
const int=(minimum=0,maximum=Number.MAX_SAFE_INTEGER)=>({type:'integer',minimum,maximum})
const num=(minimum=0,maximum=Number.MAX_SAFE_INTEGER)=>({type:'number',minimum,maximum})
const arr=(items,maxItems)=>({type:'array',items,maxItems})
const version=int(),id=str(),uuid={type:'string',format:'uuid'},date={type:'string',pattern:'^\\d{4}-\\d{2}-\\d{2}$'},time={type:'string',pattern:'^(?:[01]\\d|2[0-3]):[0-5]\\d$'}
const bool={type:'boolean'},types=['strength','cardio','mobility','other','drums','rehearsal'],type=en(...types),names=arr(str(120),40)
const measurement=obj({source:str(120),approximate:bool,reason:str(1000,0)})
const provenance=obj({minutes:measurement,kcal:measurement,bpm:measurement,distanceKm:measurement},[])
const set=obj({id,name:str(120),kg:nullable(num(0,10000)),reps:nullable(int(0,10000)),minutes:nullable(num(0,1440)),exerciseId:nullable(id)},['id','name','kg','reps','minutes'])
const fields={date,title:str(120),type,minutes:nullable(num(0,1440)),kcal:nullable(num(0,100000)),bpm:nullable(int(1,300)),notes:str(10000,0),sets:arr(set,500),time:nullable(time),timezone:nullable(str(80)),muscleGroups:nullable(names),distanceKm:nullable(num(0,100000)),provenance:nullable(provenance)}
const activity=obj(fields)
const exerciseFields={name:str(120),aliases:names,groups:names},exercise=obj(exerciseFields)
const target={id,version},variant=(kind,props={})=>obj({kind:en(kind),...props})
const actions=[variant('activityCreate',{data:activity}),variant('activityEdit',{...target,data:activity}),variant('activityTrash',target),variant('activityRestore',target),variant('exerciseCreate',{data:exercise}),variant('exerciseEdit',{...target,data:exercise}),variant('exerciseTrash',target),variant('exerciseRestore',target)]
const ranges=['day','rolling7','rolling30','rolling90','rolling180','rolling365','week','month','quarter','halfyear','year','all']
export const activityTools=[
 {name:'ph26_activity_read',description:'Read the owner’s activities or exercise catalogue. Activity filters actual local date range, type, optional exerciseId, live/trash; exercise query matches normalized name or aliases. Follow nextCursor with same filters to null. Type strength/cardio/mobility/other are workouts; drums and rehearsal are separate non-workout activities. Legacy timezone, groups, provenance or exerciseId may be null/absent; do not infer. Match a catalogue name/alias exactly and distinguish ambiguous matches before writing.',annotations:{readOnlyHint:true,idempotentHint:true},inputSchema:obj({kind:en('activities','exercises'),from:date,to:date,view:en('live','trash'),after:id,query:str(120,0),exerciseId:id,type,limit:int(1,30)},['kind'])},
 {name:'ph26_activity_stats',description:'Count and known duration of workouts and other activities, type distribution, muscle-group frequency, daily exercise progress by stable ID (legacy name separately). Unknown durations/weights/repetitions stay null and coverage is explicit. No records does not prove no activity. Summary covers entire range, daily dynamics paginated. Do not invent calorie burn or subtract from nutrition goals.',annotations:{readOnlyHint:true,idempotentHint:true},inputSchema:obj({period:en(...ranges),anchor:date,after:date,limit:int(1,31)},['period','anchor'])},
 {name:'ph26_activity_change',description:'Create/edit/trash/restore owner activity or exercise. Record actual date, known time only, explicit zone (default Europe/Moscow for new). Strength must include reported muscle group(s); ask if unknown. No mandatory exercises or templates. Sets represent individual actual approaches, unknown kg/reps/minutes null, id stable within workout. Catalogue name + aliases + groups; find exact match, choose stable exerciseId, clarify ambiguity, never invent a catalogue link for legacy history. Source/approximate/reason per known reported measurement; no fabricated pulse, energy or distance. Drums/rehearsal separate; duration only is enough if known. Read exact id/version. For ANY trash, move date/time/zone, or deletion of existing set, first call WITHOUT token, show specific preview, WAIT separate explicit owner confirmation next message, repeat identical action/operationId plus token. 202 pending, no mutation. Ordinary unambiguous creates/edits/restores immediate; no automatic confirmation. Retry same operationId/body only, report actual receipt, do not guess on conflict. No wearable import or nutrition deductions.',annotations:{readOnlyHint:false,destructiveHint:true,idempotentHint:true},inputSchema:obj({operationId:uuid,action:{oneOf:actions},confirmationToken:uuid},['operationId','action'])}
]
function matches(s,v){
 if(s.oneOf)return s.oneOf.filter(x=>matches(x,v)).length===1
 if(s.type==='null')return v===null
 if(s.type==='object')return v!==null&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).every(k=>Object.hasOwn(s.properties,k)&&matches(s.properties[k],v[k]))&&s.required.every(k=>Object.hasOwn(v,k))
 if(s.type==='array')return Array.isArray(v)&&v.length<=(s.maxItems??Infinity)&&v.every(x=>matches(s.items,x))
 if(s.type==='number'||s.type==='integer')return typeof v==='number'&&Number.isFinite(v)&&(s.type==='number'||Number.isSafeInteger(v))&&v>=(s.minimum??-Infinity)&&v<=(s.maximum??Infinity)
 if(typeof v!==s.type)return false
 if(s.enum&&!s.enum.includes(v))return false
 return s.type!=='string'||v.length>=(s.minLength??0)&&v.length<=(s.maxLength??Infinity)&&(!s.pattern||new RegExp(s.pattern).test(v))&&(!s.format||/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v))
}
export function activityRequest(name,a,origin){
 const spec=activityTools.find(t=>t.name===name);if(!spec||!matches(spec.inputSchema,a))return null
 const headers={'Content-Type':'application/json'},prefix=origin+'/api/v1/ph26/activity/'
 if(name==='ph26_activity_change'){const {operationId,...body}=a;return {url:prefix+'change',method:'POST',headers:{...headers,'Idempotency-Key':operationId.toLowerCase()},body:JSON.stringify(body)}}
 return {url:prefix+(name==='ph26_activity_stats'?'stats':'read'),method:'POST',headers,body:JSON.stringify(a)}
}
const exact=(d,k)=>d!==null&&typeof d==='object'&&!Array.isArray(d)&&Object.keys(d).length===k.length&&k.every(x=>Object.hasOwn(d,x))
const activityRow=obj({...fields,id,source:en('manual','apple_health'),externalId:nullable(str(500)),createdAt:version,version,deletedAt:nullable(version)})
const exerciseRow=obj({...exerciseFields,id,version,deletedAt:nullable(version)})
const cursor=(d,a,items,key)=>d.nextCursor===null||matches(id,d.nextCursor)&&d.nextCursor===items.at(-1)?.[key]&&d.nextCursor!==a.after
const statNum=nullable({type:'number'}),counts={count:version,minutes:statNum,timed:version}
const progress=obj({key:str(200),exerciseId:nullable(id),name:str(120),sets:version,knownReps:version,knownKg:version,totalReps:statNum,maxReps:statNum,maxKg:statNum})
const statDay=obj({day:date,...counts,training:obj(counts),other:obj(counts),exercises:arr(progress,20000)})
const summary=obj({from:nullable(date),to:nullable(date),...counts,days:version,training:obj(counts),other:obj(counts),types:arr(obj({type,...counts}),6),groups:arr(obj({key:str(120),name:str(120),count:version}),200000),unknownStrengthGroups:version,approximateActivities:version})
export function activityOutput(name,a,status,d){
 if(name==='ph26_activity_read'){
  if(status!==200||!d||d.kind!==a.kind)return null
  const schema=a.kind==='activities'?activityRow:exerciseRow
  return exact(d,['kind','items','nextCursor'])&&Array.isArray(d.items)&&d.items.length<=(a.limit??10)&&d.items.every(v=>matches(schema,v))&&new Set(d.items.map(x=>x.id)).size===d.items.length&&cursor(d,a,d.items,'id')?{status,...d}:null
 }
 if(name==='ph26_activity_stats')return status===200&&exact(d,['period','anchor','summary','days','nextCursor'])&&d.period===a.period&&d.anchor===a.anchor&&matches(summary,d.summary)&&Array.isArray(d.days)&&d.days.length<=(a.limit??31)&&d.days.every(x=>matches(statDay,x))&&cursor(d,a,d.days,'day')?{status,...d}:null
 const action=a.action,expected=action.id,short=obj({title:str(120),date,time:nullable(time),timezone:nullable(str(80)),type,setCount:int(0,500)})
 if(status===202){if(a.confirmationToken||!exact(d,['confirmationToken','expiresAt','preview'])||!matches(uuid,d.confirmationToken)||!matches(version,d.expiresAt))return null
  const p=d.preview;if(!p||p.kind!==action.kind||p.id!==expected||p.version!==action.version)return null
  if(action.kind==='exerciseTrash'){if(!exact(p,['kind','id','version','before','after'])||!matches(exercise,p.before)||p.after!==null)return null}
  else if(!exact(p,['kind','id','version','before','after','removedSets'])||!['activityTrash','activityEdit'].includes(action.kind)||!matches(short,p.before)||(action.kind==='activityTrash'?p.after!==null:!matches(short,p.after))||!matches(arr(set,500),p.removedSets))return null
  return {status,confirmationRequired:true,...d,notice:'Операция не выполнена. Покажите владельцу действие и дождитесь явного подтверждения в следующем сообщении.'}
 }
 return status===200&&exact(d,['action','id','version'])&&d.action===action.kind&&matches(id,d.id)&&matches(version,d.version)&&(expected===undefined||expected===d.id)&&(!action.kind.endsWith('Trash')||a.confirmationToken)?{status,...d}:null
}
