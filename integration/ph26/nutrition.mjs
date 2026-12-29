const en=(...values)=>({type:'string',enum:values})
const obj=(properties,required=Object.keys(properties))=>({type:'object',properties,required,additionalProperties:false})
const str=(max=100,min=1)=>({type:'string',minLength:min,maxLength:max})
const nullable=s=>({oneOf:[s,{type:'null'}]})
const int=(minimum=0,maximum=Number.MAX_SAFE_INTEGER)=>({type:'integer',minimum,maximum})
const num=(minimum=0,maximum=1000000)=>({type:'number',minimum,maximum})
const version=int(),id=str(),uuid={type:'string',format:'uuid'},date={type:'string',pattern:'^\\d{4}-\\d{2}-\\d{2}$'},time={type:'string',pattern:'^(?:[01]\\d|2[0-3]):[0-5]\\d$'}
const bool={type:'boolean'},amount=nullable(num()),nutrients={kcal:amount,protein:amount,fat:amount,carbs:amount}
const basisFields={...nutrients,name:str(500),brand:str(500,0),characteristics:str(500,0),unit:str(40),measure:num(0.000001)}
const basis=obj(basisFields)
const details=obj({quantity:nullable(num(0.000001)),unit:nullable(str(40)),basis:nullable(basis),productId:nullable(id),factor:nullable(num(0.000001)),approximate:nullable(bool),reason:str(2000,0)})
const fields={title:str(500),date,time:nullable(time),meal:nullable(en('breakfast','lunch','dinner','snack')),grams:amount,...nutrients,source:en('manual','photo','text'),notes:str(20000,0),mealNo:nullable(int(1,1000000)),timezone:nullable(str(80)),details:nullable(details)}
const meal=obj(fields,Object.keys(fields))
const goalFields={...nutrients,mode:en('maintain','gain','reduce')},goal=obj(goalFields)
const target={id,version},variant=(kind,props={})=>obj({kind:en(kind),...props})
const actions=[variant('positionCreate',{data:meal}),variant('positionEdit',{...target,data:meal}),variant('positionTrash',target),variant('positionRestore',target),variant('productCreate',{data:basis}),variant('productEdit',{...target,data:basis}),variant('productTrash',target),variant('productRestore',target),variant('goalSet',{version:nullable(version),data:goal}),variant('daySet',{day:date,version:nullable(version),complete:bool})]
const ranges=['day','rolling7','rolling30','rolling90','rolling180','rolling365','week','month','quarter','halfyear','year','all']
export const nutritionTools=[
 {name:'ph26_nutrition_read',description:'Read owner food positions, product catalogue, optional goal, or day completeness. For positions use actual date in stated timezone (default Europe/Moscow); same date + mealNo is one numbered meal. Read positions before choosing next meal number or editing, follow nextCursor with unchanged filters to null. For product search query use exact known name (normalized substring), then distinguish brand, characteristics, unit and base measure. Unknown fields null, not zero. Never assume a full day.',annotations:{readOnlyHint:true,idempotentHint:true},inputSchema:obj({kind:en('positions','products','goal','days'),from:date,to:date,view:en('live','trash'),after:id,query:str(500,0),limit:int(1,30)},['kind'])},
 {name:'ph26_nutrition_stats',description:'Daily known and complete totals/means, coverage, approximate days, goal deviations. Missing days excluded. AverageKnown is only recorded known values, averageComplete only owner-marked full days with all positions known for that nutrient. Follow daily pages; summary covers entire range. Never prescribe targets/deficits.',annotations:{readOnlyHint:true,idempotentHint:true},inputSchema:obj({period:en(...ranges),anchor:date,after:date,limit:int(1,31)},['period','anchor'])},
 {name:'ph26_nutrition_change',description:'Owner nutrition mutations. Create separate positions with same mealNo for one meal, category optional; null mealNo allocates next available number. Actual date and known time only, Moscow unless explicit zone. Before create search catalogue exact variant; add known product if missing, do not merge ambiguous variants. For calculation copy basis snapshot (name, brand, characteristics, unit, measure, KБЖУ; exclude id/version/deletedAt), productId, quantity/unit, known conversion factor only when different units plus reason. Totals = base values × quantity × factor / measure rounded 6 decimals, null when unknown; no factor if same unit. For composite meal or typical portion/photo estimate supply reason and approximate=true, source text/photo, never invent values or recipe; direct totals allowed with reason. Unknown quantity/nutrients null. Preserve original snapshot on unrelated edits. Read exact id/version. For ANY deletion of position/product or move of position date/time/timezone/mealNo call without token, show preview, WAIT for separate explicit owner confirmation next message, then repeat identical action and operationId plus token. 202 pending, not written. Other unambiguous creates/edits/restores/set goal/day completeness immediate. Goals not automatically prescribed, no strict diets; no exercise calorie deductions. Never mark day complete without owner saying so. Retry identical operationId/body only; do not guess conflict or claim success without receipt.',annotations:{readOnlyHint:false,destructiveHint:true,idempotentHint:true},inputSchema:obj({operationId:uuid,action:{oneOf:actions},confirmationToken:uuid},['operationId','action'])}
]
function matches(s,v){
 if(s.oneOf)return s.oneOf.filter(x=>matches(x,v)).length===1
 if(s.type==='null')return v===null
 if(s.type==='object')return v!==null&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).every(k=>Object.hasOwn(s.properties,k)&&matches(s.properties[k],v[k]))&&s.required.every(k=>Object.hasOwn(v,k))
 if(s.type==='number'||s.type==='integer')return typeof v==='number'&&Number.isFinite(v)&&(s.type==='number'||Number.isSafeInteger(v))&&v>=(s.minimum??-Infinity)&&v<=(s.maximum??Infinity)
 if(typeof v!==s.type)return false
 if(s.enum&&!s.enum.includes(v))return false
 return s.type!=='string'||v.length>=(s.minLength??0)&&v.length<=(s.maxLength??Infinity)&&(!s.pattern||new RegExp(s.pattern).test(v))&&(!s.format||/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v))
}
export function nutritionRequest(name,a,origin){
 const spec=nutritionTools.find(t=>t.name===name);if(!spec||!matches(spec.inputSchema,a))return null
 const headers={'Content-Type':'application/json'},prefix=origin+'/api/v1/ph26/nutrition/'
 if(name==='ph26_nutrition_change'){const {operationId,...body}=a;return {url:prefix+'change',method:'POST',headers:{...headers,'Idempotency-Key':operationId.toLowerCase()},body:JSON.stringify(body)}}
 return {url:prefix+(name==='ph26_nutrition_stats'?'stats':'read'),method:'POST',headers,body:JSON.stringify(a)}
}
const exact=(d,k)=>d!==null&&typeof d==='object'&&!Array.isArray(d)&&Object.keys(d).length===k.length&&k.every(x=>Object.hasOwn(d,x))
const position=obj({...fields,id,createdAt:version,version,deletedAt:nullable(version)})
const product=obj({...basisFields,id,version,deletedAt:nullable(version)})
const day=obj({day:date,complete:bool,version})
const actualGoal=obj({...goalFields,version:nullable(version)})
const cursor=(d,a,items,key)=>d.nextCursor===null||matches(id,d.nextCursor)&&d.nextCursor===items.at(-1)?.[key]&&d.nextCursor!==a.after
const statNum=nullable({type:'number'})
const single=obj({value:statNum,known:version,total:version})
const statsDay=obj({day:date,complete:bool,positions:version,approximate:bool,totals:obj(Object.fromEntries(Object.keys(nutrients).map(k=>[k,single]))),deviation:obj(Object.fromEntries(Object.keys(nutrients).map(k=>[k,statNum])))})
const statMetric=obj({knownDays:version,completeDays:version,averageKnown:statNum,averageComplete:statNum,averageDeviation:statNum,knownPositions:version})
const summary=obj({from:nullable(date),to:nullable(date),days:version,completeDays:version,positions:version,approximateDays:version,nutrients:obj(Object.fromEntries(Object.keys(nutrients).map(k=>[k,statMetric]))),goal:actualGoal})
export function nutritionOutput(name,a,status,d){
 if(name==='ph26_nutrition_read'){
  if(status!==200||!d||d.kind!==a.kind)return null
  if(a.kind==='goal')return exact(d,['kind','goal'])&&matches(actualGoal,d.goal)?{status,...d}:null
  const schema=a.kind==='positions'?position:a.kind==='products'?product:day,key=a.kind==='days'?'day':'id'
  return exact(d,['kind','items','nextCursor'])&&Array.isArray(d.items)&&d.items.length<=(a.limit??10)&&d.items.every(v=>matches(schema,v))&&new Set(d.items.map(x=>x[key])).size===d.items.length&&cursor(d,a,d.items,key)?{status,...d}:null
 }
 if(name==='ph26_nutrition_stats')return status===200&&exact(d,['period','anchor','summary','days','nextCursor'])&&d.period===a.period&&d.anchor===a.anchor&&matches(summary,d.summary)&&Array.isArray(d.days)&&d.days.length<=(a.limit??31)&&d.days.every(x=>matches(statsDay,x))&&cursor(d,a,d.days,'day')?{status,...d}:null
 const action=a.action,expected=action.kind==='daySet'?action.day:action.kind==='goalSet'?'goal':action.id
 const short=obj({title:str(500),date,time:nullable(time),timezone:nullable(str(80)),mealNo:nullable(int(1,1000000))})
 if(status===202){if(a.confirmationToken||!exact(d,['confirmationToken','expiresAt','preview'])||!matches(uuid,d.confirmationToken)||!matches(version,d.expiresAt))return null
  const p=d.preview;if(!exact(p,['kind','id','version','before','after'])||p.kind!==action.kind||p.id!==expected||p.version!==action.version)return null
  if(action.kind==='productTrash'){if(!matches(basis,p.before)||p.after!==null)return null}
  else if(!['positionTrash','positionEdit'].includes(action.kind)||!matches(short,p.before)||(action.kind==='positionTrash'?p.after!==null:!matches(short,p.after)))return null
  return {status,confirmationRequired:true,...d,notice:'Операция не выполнена. Покажите владельцу действие и дождитесь явного подтверждения в следующем сообщении.'}
 }
 return status===200&&exact(d,['action','id','version'])&&d.action===action.kind&&matches(id,d.id)&&matches(version,d.version)&&(expected===undefined||expected===d.id)&&(!action.kind.endsWith('Trash')||a.confirmationToken)?{status,...d}:null
}
