// Local PH26 adapter. No live transport, DNS target or credentials in this build.
const origin = 'https://ph26-stand.invalid'
const endpoint = origin + '/api/v1/ai/calendar/events'
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const cursor = /^[a-f0-9]{64}$/
const date = /^\d{4}-\d\d-\d\d$/
const minute = /^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d$/
const stamp = /:00[+-](?:[01]\d|2[0-3]):[0-5]\d$/
const string = {type:'string'}
const props = {
  ph26_read:{from:string,to:string,timezone:string,cursor:{...string,pattern:cursor.source}},
  ph26_create:{operationId:{...string,format:'uuid'},title:{...string,minLength:1,maxLength:250},
    allDay:{type:'boolean'},start:string,end:string,timezone:string}
}
const tools = Object.entries(props).map(([name,properties])=>({
  name, description:name==='ph26_read'
    ? 'Read opt-in synthetic events [from,to) in an IANA zone. Continue partial pages with the same query and nextCursor as cursor.'
    : 'Create one synthetic event. Reuse operationId on retry. Local YYYY-MM-DDTHH:mm or inclusive all-day dates, IANA timezone. Does not grant visibility.',
  annotations:{readOnlyHint:name==='ph26_read',destructiveHint:false,idempotentHint:true},
  inputSchema:{type:'object',properties,additionalProperties:false,
    required:Object.keys(properties).filter(k=>k!=='cursor')}
}))
function exact(o,keys){
  return o!==null && typeof o==='object' && !Array.isArray(o) &&
    Object.keys(o).length===keys.length && keys.every(k=>Object.hasOwn(o,k))
}
function day(s){
  if(typeof s!=='string'||!date.test(s)||s.startsWith('0000'))return false
  const n=Date.parse(s+'T00:00Z')
  return Number.isFinite(n)&&new Date(n).toISOString().slice(0,10)===s
}
function zone(s){
  if(typeof s!=='string'||!/^[A-Za-z][A-Za-z0-9_+/-]{0,99}$/.test(s))return false
  try {new Intl.DateTimeFormat('en',{timeZone:s});return true} catch{return false}
}
function validEvent(e,output=false){
  if(typeof e.title!=='string'||!e.title.trim()||e.title.length>250||
    typeof e.allDay!=='boolean'||!zone(e.timezone))return false
  const {start,end}=e
  if(e.allDay)return day(start)&&day(end)&&start<=end
  const valid=s=>typeof s==='string' && day(s.slice(0,10)) &&
    (output?s.length===25&&minute.test(s.slice(0,16))&&stamp.test(s.slice(16)):minute.test(s))
  // Wall time uniqueness (DST) and duration limits are authoritative on #30.
  return valid(start)&&valid(end)&&(output?Date.parse(start)<Date.parse(end):start<end)
}
function build(name,a){
  if(!Object.hasOwn(props,name))return null
  const keys=Object.keys(props[name]).filter(k=>k!=='cursor'||a?.cursor!==undefined)
  if(!exact(a,keys)||!zone(a.timezone))return null
  if(name==='ph26_read'){
    if(!day(a.from)||!day(a.to)||a.from>=a.to||Date.parse(a.to)-Date.parse(a.from)>31*86400000||
      (a.cursor!==undefined&&!(typeof a.cursor==='string'&&cursor.test(a.cursor))))return null
    return {url:endpoint+'?'+new URLSearchParams(a),method:'GET',headers:{}}
  }
  if(typeof a.operationId!=='string'||!uuid.test(a.operationId)||typeof a.title!=='string')return null
  const body={title:a.title.trim(),allDay:a.allDay,start:a.start,end:a.end,timezone:a.timezone}
  if(!validEvent(body))return null
  return {url:endpoint,method:'POST',body:JSON.stringify(body),
    headers:{'Content-Type':'application/json','Idempotency-Key':a.operationId.toLowerCase()}}
}
function validPage(data,args){
  if(!exact(data,['items','visibility','partial','nextCursor'])||data.visibility!=='opt-in'||
    !Array.isArray(data.items)||data.items.length>50||typeof data.partial!=='boolean')return false
  if(data.partial){
    if(data.items.length!==50||typeof data.nextCursor!=='string'||!cursor.test(data.nextCursor)||
      data.nextCursor===args.cursor)return false
  }else if(data.nextCursor!==null)return false
  return data.items.every(e=>exact(e,['instanceId','title','allDay','start','end','timezone'])&&
    typeof e.instanceId==='string'&&/^[a-f0-9]{32}$/.test(e.instanceId)&&
    e.timezone===args.timezone&&validEvent(e,true))
}
async function boundedJSON(message,limit){
  const reader=message.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true})
  let text='',bytes=0
  for(;;){
    const {value,done}=await reader.read()
    if(done)return JSON.parse(text+decoder.decode())
    bytes+=value.byteLength
    if(bytes>limit){await reader.cancel();throw Error()}
    text+=decoder.decode(value,{stream:true})
  }
}
function allowed(env){
  return env.STAND_ORIGIN===origin && typeof env.STAND_ACCESS==='string' &&
    /^[A-Za-z0-9_-]{43}$/.test(env.STAND_ACCESS) && typeof env.GRANT==='string' &&
    /^phai_test\.[a-f0-9-]{36}\.[A-Za-z0-9_-]{43}$/.test(env.GRANT)&&uuid.test(env.GRANT.split('.')[1])
}
export function localBridge(transport){
  return {async fetch(req,env={}){
    const url=new URL(req.url)
    if(url.pathname!=='/mcp'||url.search||req.method!=='POST')return new Response(null,{status:404})
    const m=await boundedJSON(req,32768).catch(()=>null)
    if(m?.jsonrpc!=='2.0')return new Response(null,{status:400})
    const reply=result=>Response.json({jsonrpc:'2.0',id:m.id,result},{headers:{'cache-control':'private, no-store'}})
    if(m.method==='server/discover')return reply({supportedVersions:['2026-07-28'],capabilities:{tools:{}}})
    if(m.method==='tools/list')return reply({tools})
    const done=(value,isError=false)=>reply({isError,content:[{type:'text',text:JSON.stringify(value)}]})
    const fail=status=>done({status},true)
    const uid=req.headers.get('oai-authenticated-user-id')?.trim()
    if(!uid||uid.includes(','))return fail(401)
    const request=m.method==='tools/call'&&build(m.params?.name,m.params?.arguments)
    if(!request)return fail(400)
    if(!allowed(env)||!transport)return fail(503)
    const {url:target,...options}=request
    options.headers.Authorization='Bearer '+env.GRANT
    options.headers['X-PH26-Access']=env.STAND_ACCESS
    const ac=new AbortController(),timer=setTimeout(()=>ac.abort(),5000)
    try{
      const r=await transport(target,{...options,signal:ac.signal,redirect:'error',credentials:'omit',cache:'no-store'})
      if(r.redirected||(r.url&&r.url!==target))return fail(503)
      if([400,401,403,409,429,503].includes(r.status))return fail(r.status)
      const post=options.method==='POST'
      if((r.status!==200&&!(post&&r.status===201))||
        r.headers.get('content-type')?.split(';')[0].trim()!=='application/json')return fail(503)
      const data=await boundedJSON(r,128*1024)
      const encoded=JSON.stringify(data)
      if(encoded.includes(env.GRANT)||encoded.includes(env.STAND_ACCESS))return fail(503)
      if(post){
        if(!exact(data,['id'])||typeof data.id!=='string'||!uuid.test(data.id))return fail(503)
        return done({status:r.status,id:data.id})
      }
      return validPage(data,m.params.arguments)?done(data):fail(503)
    }catch{return fail(503)}finally{clearTimeout(timer)}
  }}
}
export default localBridge()
