import {vault,randomSecret} from './vault.mjs'
import {availabilityInput,availabilityOutput} from './availability.mjs'
const origin='https://personal-hub-api.iveivs.workers.dev'
const site='https://ph26-bridge.iveivs.chatgpt.site'
const endpoint = origin + '/api/v1/ph26/calendar/events'
const availabilityEndpoint = origin + '/api/v1/ph26/calendar/availability'
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const cursor = /^[a-f0-9]{64}$/
const date = /^\d{4}-\d\d-\d\d$/
const minute = /^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d$/
const stamp = /:00[+-](?:[01]\d|2[0-3]):[0-5]\d$/
const string = {type:'string'}
const props = {
  ph26_availability:{from:{...string,description:'Local YYYY-MM-DDTHH:mm, optionally with explicit ±HH:mm offset for a confirmed fold'},to:{...string,description:'Exclusive local end, same format as from'},timezone:{...string,description:'Explicit IANA timezone or UTC'},mode:{type:'string',enum:['busy','free']}},
  ph26_read:{from:string,to:string,timezone:string,cursor:{...string,pattern:cursor.source}},
  ph26_create:{operationId:{...string,format:'uuid'},title:{...string,minLength:1,maxLength:250},
    allDay:{type:'boolean'},start:string,end:string,timezone:string}
}
const tools = Object.entries(props).map(([name,properties])=>({
  name, description:name==='ph26_read'
    ? 'Only opt-in events. Always state that the schedule may be incomplete. Never infer free time. Read events [from,to) in an IANA zone. Continue partial pages with the same query and nextCursor as cursor.'
    : name==='ph26_availability'
    ? 'Read-only availability including hidden events, without event details. Ask for explicit IANA timezone and local from/to (YYYY-MM-DDTHH:mm). For ambiguous times ask which offset applies, then include ±HH:mm; for nonexistent times ask for a different time. Half-open range, max 168 hours. busy: boolean; free: maximal free intervals in requested timezone plus exact UTC boundaries. A snapshot, not a reservation. On errors never infer free time, retry automatically, split requests to evade quota, or fall back to ph26_read.'
    : 'Create one calendar event. Reuse operationId on retry. Local YYYY-MM-DDTHH:mm or inclusive all-day dates, IANA timezone. Does not grant visibility.',
  annotations:{readOnlyHint:name!=='ph26_create',destructiveHint:false,idempotentHint:true},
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
  if(name==='ph26_availability'){
    const input=availabilityInput(a)
    return input?{url:availabilityEndpoint,method:'POST',body:JSON.stringify(input),headers:{'Content-Type':'application/json'}}:null
  }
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
export function adapter(transport){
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
    if(!request)return m.method==='tools/call'&&m.params?.name==='ph26_availability'
      ?done({status:400,error:'invalid_request',notice:'Уточните зону, даты, границы или смещение неоднозначного времени. Несуществующее время нужно заменить.'},true):fail(400)
    if(!env.GRANT||!transport)return fail(503)
    const {url:target,...options}=request
    options.headers.Authorization='Bearer '+env.GRANT
    const ac=new AbortController(),timer=setTimeout(()=>ac.abort(),5000)
    try{
      const r=await transport(target,{...options,signal:ac.signal,redirect:'manual',credentials:'omit',cache:'no-store'})
      if(r.redirected||(r.url&&r.url!==target))return fail(503)
      if([400,401,403,409,429,503].includes(r.status))return fail(r.status)
      const availability=target===availabilityEndpoint
      const post=options.method==='POST'&&!availability
      if((r.status!==200&&!(post&&r.status===201))||
        r.headers.get('content-type')?.split(';')[0].trim()!=='application/json')return fail(503)
      const data=await boundedJSON(r,128*1024)
      const encoded=JSON.stringify(data)
      if(encoded.includes(env.GRANT))return fail(503)
      if(availability){
        const result=availabilityOutput(data,JSON.parse(options.body))
        return result?done(result):fail(503)
      }
      if(post){
        if(!exact(data,['id'])||typeof data.id!=='string'||!uuid.test(data.id))return fail(503)
        return done({status:r.status,id:data.id})
      }
      return validPage(data,m.params.arguments)?done({...data,scheduleComplete:false,notice:"Видны только разрешённые события. Нельзя определить свободное время."}):fail(503)
    }catch{return fail(503)}finally{clearTimeout(timer)}
  }}
}

const form='<form method="post" action="/link"><label>Код из PersonalHub <input autocomplete="off" name="code" maxlength="12" required></label><button>Подключить</button></form>'
function page(message,allow=false){
  return new Response('<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>PH26</title><h1>Календарь</h1><p>'+message+'</p>'+(allow?form:'')+'<a href="'+origin+'/api/v1/ph26/manage">Управление в PersonalHub</a></html>',{headers:{
    'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'same-origin',
    'Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'"
  }})
}
export default {
 async fetch(req,env){
  const url=new URL(req.url),deny=()=>new Response(null,{status:403})
  if(url.origin!==site||url.search)return deny()
  const mcp=url.pathname==='/mcp'
  if(!mcp&&(url.pathname!=='/link'||!req.headers.get('oai-authenticated-user-email')))return deny()
  if(!mcp&&req.method!=='GET'&&(req.method!=='POST'||req.headers.get('Origin')!==site||
    req.headers.get('Sec-Fetch-Site')!=='same-origin'||req.headers.get('Sec-Fetch-Mode')!=='navigate'||
    req.headers.get('Content-Type')!=='application/x-www-form-urlencoded'))return deny()
  const unavailable=()=>mcp?adapter().fetch(req):page('Подключение недоступно. Проверьте настройки.')
  if(env.PH26_ENABLED!=='true'||!env.PH26_SESSIONS||!env.PH26_WRAP_KEY)return unavailable()
  try{
   const box=vault(env,'personal-v1',origin,0)
   await box.checkKey()
   let state=await box.load()
   if(state&&state.expires<=Date.now()){await box.close(state.revision);state=null}
   if(mcp){
    if(!state)return unavailable()
    return adapter(async(target,options)=>{
     const response=await fetch(target,options)
     if(response.status===401)await box.close(state.revision)
     return response
    }).fetch(req,{GRANT:state.token})
   }
   if(req.method==='GET')return page(state?'Ключ сохранён. Проверить доступ можно в PersonalHub.':'Получите код в PersonalHub.',true)
   const code=new URLSearchParams(await req.text()).get('code')?.trim().toUpperCase()
   if(!code||!/^[A-HJ-NP-Z2-9]{12}$/.test(code))return page('Проверьте формат кода.',true)
   const secret=randomSecret()
   const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(secret))),n=>n.toString(16).padStart(2,'0')).join('')
   const res=await fetch(origin+'/api/v1/ph26/claim',{method:'POST',redirect:'manual',credentials:'omit',
    headers:{'Content-Type':'application/json'},body:JSON.stringify({code,hash}),signal:AbortSignal.timeout(6000)})
   if(res.status===401)return page('Код неверен, использован или истёк. Проверьте статус в PersonalHub.',true)
   if(res.status!==201)throw Error()
   const {id,expires}=await boundedJSON(res,512)
   if(!uuid.test(id)||!Number.isSafeInteger(expires)||expires<=Date.now())throw Error()
   const token='phai_owner.'+id+'.'+secret
   const revision=await box.save({token,expires},state?.revision)
   if(!revision||(await box.load())?.token!==token)throw Error()
   return page('Подключено. Видимость событий настраивается в PersonalHub.')
  }catch{return mcp?unavailable():page('Не удалось завершить привязку. Отключите доступ в PersonalHub и получите новый код.')}
 }
}
