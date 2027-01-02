import {stageCTools,stageCRequest,stageCOutput} from './gtd-stage-c.mjs'
import {taskIntervalTool,taskIntervalRequest,taskIntervalOutput} from './taskInterval.mjs'
import {financeTools,financeRequest,financeOutput} from './finance.mjs'
import {activityTools,activityRequest,activityOutput} from './activity.mjs'
import {nutritionTools,nutritionRequest,nutritionOutput} from './nutrition.mjs'
import {sleepTools,sleepRequest,sleepOutput} from './sleep.mjs'
import {gtdTools,gtdRequest,gtdOutput,gtdV2Tools,gtdV2Request,gtdV2Output} from './gtd.mjs'
import {vault,randomSecret} from './vault.mjs'
import {availabilityInput,availabilityOutput} from './availability.mjs'
const origin='https://personal-hub-api.iveivs.workers.dev'
const site='https://ph26-bridge.iveivs.chatgpt.site'
const endpoint = origin + '/api/v1/ph26/calendar/events'
const availabilityEndpoint = origin + '/api/v1/ph26/calendar/availability'
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const cursor = /^[0-9a-f-]{36}\.\d{1,7}\.[a-f0-9]{64}$/
const date = /^\d{4}-\d\d-\d\d$/
const minute = /^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d$/
const stamp = /:00[+-](?:[01]\d|2[0-3]):[0-5]\d$/
const string = {type:'string'}
const recurrence={type:'object',properties:{frequency:{type:'string',enum:['none','daily','weekly','monthly','yearly']},count:{type:['integer','null']},until:{type:['string','null']}},required:['frequency','count','until'],additionalProperties:false}
const draftProperties={title:{...string,minLength:1,maxLength:250},notes:{...string,maxLength:10000},allDay:{type:'boolean'},start:string,end:string,timezone:string,recurrence}
const props = {
  ph26_availability:{from:{...string,description:'Local YYYY-MM-DDTHH:mm, optionally with explicit ±HH:mm offset for a confirmed fold'},to:{...string,description:'Exclusive local end, same format as from'},timezone:{...string,description:'Explicit IANA timezone or UTC'},mode:{type:'string',enum:['busy','free']}},
  ph26_read:{from:string,to:string,timezone:string,cursor:{...string,pattern:cursor.source}},
  ph26_create:{operationId:{...string,format:'uuid'},title:{...string,minLength:1,maxLength:250},
    allDay:{type:'boolean'},start:string,end:string,timezone:string,notes:draftProperties.notes,recurrence},
  ph26_change:{operationId:{...string,format:'uuid'},seriesId:{...string,format:'uuid'},version:{type:'integer',minimum:0},ordinal:{type:'integer',minimum:0,maximum:3660000},scope:{type:'string',enum:['one','future','series']},kind:{type:'string',enum:['edit','trash','restore']},draft:{type:'object',properties:draftProperties,required:Object.keys(draftProperties),additionalProperties:false},confirmationToken:{...string,format:'uuid'}}
}
const tools = [...Object.entries(props).map(([name,properties])=>({
  name, description:name==='ph26_read'
    ? 'Read all active calendar occurrences [from,to) in an IANA zone, including notes, original and display times, recurrence, seriesDraft, seriesId/version/ordinal. Use seriesDraft when editing whole series. Linked task blocks are read-only here: use ph26_task_interval and taskId/taskVersion/blockVersion from notes. Continue every partial page (even empty) using same query and nextCursor. Unsorted across series; sort when presenting.'
    : name==='ph26_availability'
    ? 'Read-only availability across all events, without event details. Ask for explicit IANA timezone and local from/to (YYYY-MM-DDTHH:mm). For ambiguous times ask which offset applies, then include ±HH:mm; for nonexistent times ask for a different time. Half-open range, max 168 hours. busy: boolean; free: maximal free intervals in requested timezone plus exact UTC boundaries. A snapshot, not a reservation. On errors never infer free time, retry automatically, split requests to evade quota, or fall back to ph26_read.'
    : name==='ph26_change' ? 'Edit, move, soft-delete or restore one calendar occurrence, this and future occurrences, or the whole series. Use seriesId, version and ordinal from read; full draft for edit. For ANY trash/cancellation or change to date/time/timezone/all-day/recurrence, call WITHOUT confirmationToken first. A status 202 is a preview only, NOT a completed change. Show the owner the exact action, scope, event or series, old/new dates/times and recurrence from preview, then WAIT for explicit confirmation in a subsequent chat message. Only then call again with the identical operationId, seriesId, version, ordinal, scope, kind and draft plus the returned confirmationToken. Never auto-confirm, including when the initial command is explicit, never reuse another preview, do not show the token to the owner. If expired, declined or conflict, do not execute; prepare again only if requested. Ordinary edits execute immediately. Reuse the exact operationId and token on transport retry after confirmation; on conflict reload, never silently overwrite.' : 'Create a one-off or repeating calendar event. Reuse operationId on retry. Local YYYY-MM-DDTHH:mm or inclusive all-day dates, IANA timezone. Optional notes and recurrence (frequency, count or until).',
  annotations:{readOnlyHint:name==='ph26_read'||name==='ph26_availability',destructiveHint:name==='ph26_change',idempotentHint:true},
  inputSchema:{type:'object',properties,additionalProperties:false,
    required:Object.keys(properties).filter(k=>!['cursor','notes','recurrence','draft','confirmationToken'].includes(k))}
})),...gtdTools,...gtdV2Tools,...stageCTools,...sleepTools,...nutritionTools,...activityTools,...financeTools,taskIntervalTool]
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
function validRecurrence(r){
 return exact(r,['frequency','count','until'])&&['none','daily','weekly','monthly','yearly'].includes(r.frequency)&&
  (r.count===null||Number.isSafeInteger(r.count)&&r.count>=1&&r.count<=3660000)&&(r.until===null||day(r.until))&&
  (r.count===null||r.until===null)&&(r.frequency!=='none'||r.count===null&&r.until===null)
}
function validDraft(d){
 return exact(d,Object.keys(draftProperties))&&validEvent(d)&&typeof d.notes==='string'&&d.notes.length<=10000&&validRecurrence(d.recurrence)
}
function build(name,a){
  if(stageCTools.some(t=>t.name===name))return stageCRequest(name,a,origin)
  if(name===taskIntervalTool.name)return taskIntervalRequest(a,origin)
  if(financeTools.some(t=>t.name===name))return financeRequest(name,a,origin)
  if(['ph26_activity_read','ph26_activity_stats','ph26_activity_change'].includes(name))return activityRequest(name,a,origin)
  if(['ph26_nutrition_read','ph26_nutrition_stats','ph26_nutrition_change'].includes(name))return nutritionRequest(name,a,origin)
  if(['ph26_sleep_read','ph26_sleep_stats','ph26_sleep_change'].includes(name))return sleepRequest(name,a,origin)
  if(gtdV2Tools.some(t=>t.name===name))return gtdV2Request(name,a,origin)
  if(name==='ph26_gtd_read'||name==='ph26_gtd_change')return gtdRequest(name,a,origin)
  if(!Object.hasOwn(props,name))return null
  if(name==='ph26_availability'){
    const input=availabilityInput(a)
    return input?{url:availabilityEndpoint,method:'POST',body:JSON.stringify(input),headers:{'Content-Type':'application/json'}}:null
  }
  if(name==='ph26_change'){
    const keys=['operationId','seriesId','version','ordinal','scope','kind'];
    if(a?.kind==='edit')keys.push('draft')
    if(a?.confirmationToken!==undefined&&['edit','trash'].includes(a?.kind))keys.push('confirmationToken')
    if(!exact(a,keys)||typeof a.operationId!=='string'||typeof a.seriesId!=='string'||!uuid.test(a.operationId)||!uuid.test(a.seriesId)||!Number.isSafeInteger(a.version)||a.version<0||
       !Number.isSafeInteger(a.ordinal)||a.ordinal<0||a.ordinal>3660000||!['one','future','series'].includes(a.scope)||
       !['edit','trash','restore'].includes(a.kind)||a.kind==='edit'&&!validDraft(a.draft)||a.confirmationToken!==undefined&&(typeof a.confirmationToken!=='string'||!uuid.test(a.confirmationToken)))return null
    const {operationId,seriesId,...body}=a
    return {url:endpoint+'/'+seriesId+'/change',method:'POST',body:JSON.stringify(body),headers:{'Content-Type':'application/json','Idempotency-Key':operationId.toLowerCase()}}
  }
  const keys=Object.keys(props[name]).filter(k=>!['cursor','notes','recurrence'].includes(k)||a?.[k]!==undefined)
  if(!exact(a,keys)||!zone(a.timezone))return null
  if(name==='ph26_read'){
    if(!day(a.from)||!day(a.to)||a.from>=a.to||Date.parse(a.to)-Date.parse(a.from)>31*86400000||
      (a.cursor!==undefined&&!(typeof a.cursor==='string'&&cursor.test(a.cursor))))return null
    return {url:endpoint+'?'+new URLSearchParams(a),method:'GET',headers:{}}
  }
  if(typeof a.operationId!=='string'||!uuid.test(a.operationId)||typeof a.title!=='string')return null
  const body={title:a.title.trim(),allDay:a.allDay,start:a.start,end:a.end,timezone:a.timezone}
  if(a.notes!==undefined){if(typeof a.notes!=='string'||a.notes.length>10000)return null;body.notes=a.notes}
  if(a.recurrence!==undefined){if(!validRecurrence(a.recurrence))return null;body.recurrence=a.recurrence}
  if(!validEvent(body))return null
  return {url:endpoint,method:'POST',body:JSON.stringify(body),
    headers:{'Content-Type':'application/json','Idempotency-Key':a.operationId.toLowerCase()}}
}
function validPreview(data,args){
  if(!exact(data,['confirmationToken','expiresAt','preview'])||typeof data.confirmationToken!=='string'||!uuid.test(data.confirmationToken)||
    !Number.isSafeInteger(data.expiresAt)||data.expiresAt<=0||args.confirmationToken!==undefined)return false
  const p=data.preview
  const fields=['title','start','end','timezone','allDay']
  const event=e=>exact(e,fields)&&validEvent(e)
  const series=e=>exact(e,[...fields,'recurrence'])&&validEvent(e)&&validRecurrence(e.recurrence)
  return exact(p,['kind','scope','seriesId','version','ordinal','before','after','seriesBefore','seriesAfter'])&&
    p.kind===args.kind&&['edit','trash'].includes(p.kind)&&p.scope===args.scope&&p.seriesId===args.seriesId&&p.version===args.version&&p.ordinal===args.ordinal&&
    event(p.before)&&series(p.seriesBefore)&&(p.kind==='trash'?p.after===null&&p.seriesAfter===null:(p.after===null||event(p.after))&&series(p.seriesAfter))
}
function validPage(data,args){
  if(!exact(data,['items','visibility','partial','nextCursor'])||data.visibility!=='all'||
    !Array.isArray(data.items)||data.items.length>10||typeof data.partial!=='boolean')return false
  if(data.partial){
    if(typeof data.nextCursor!=='string'||!cursor.test(data.nextCursor)||data.nextCursor===args.cursor)return false
  }else if(data.nextCursor!==null)return false
  return data.items.every(e=>exact(e,['seriesId','version','ordinal','title','notes','allDay','start','end','timezone','recurrence','seriesDraft','displayTimezone','displayStart','displayEnd'])&&
    typeof e.seriesId==='string'&&uuid.test(e.seriesId)&&Number.isSafeInteger(e.version)&&e.version>=0&&Number.isSafeInteger(e.ordinal)&&e.ordinal>=0&&
    typeof e.notes==='string'&&e.notes.length<=10000&&validRecurrence(e.recurrence)&&validDraft(e.seriesDraft)&&validEvent(e)&&
    e.displayTimezone===args.timezone&&validEvent({...e,timezone:e.displayTimezone,start:e.displayStart,end:e.displayEnd},true))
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
    const m=await boundedJSON(req,65536).catch(()=>null)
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
      if(r.status===409&&m.params.name==='ph26_finance_change'){const e=await boundedJSON(r,1024);return done({status:409,error:['possible_duplicate','invalid_reference','finance_locked','conflict'].includes(e?.error)?e.error:'conflict'},true)}
      if(m.params.name===taskIntervalTool.name&&[409,503].includes(r.status)){const e=await boundedJSON(r,1024);return done({status:r.status,error:['slot_busy','schedule_unconfirmed','task_inactive','conflict'].includes(e?.error)?e.error:'conflict'},true)}
      if([400,401,403,404,409,429,503].includes(r.status))return fail(r.status)
      const availability=target===availabilityEndpoint
      const post=options.method==='POST'&&!availability
      if((r.status!==200&&!(post&&r.status===201)&&!(['ph26_task_interval','ph26_change','ph26_gtd_change','ph26_gtd_change_v2','ph26_notes_change','ph26_sleep_change','ph26_nutrition_change','ph26_activity_change','ph26_finance_purge','ph26_finance_change'].includes(m.params.name)&&r.status===202))||
        r.headers.get('content-type')?.split(';')[0].trim()!=='application/json')return fail(503)
      const data=await boundedJSON(r,m.params.name.startsWith("ph26_finance_")?2*1024*1024:1024*1024)
      const encoded=JSON.stringify(data)
      if(encoded.includes(env.GRANT))return fail(503)
      if(m.params.name===taskIntervalTool.name){const result=taskIntervalOutput(m.params.arguments,r.status,data);return result?done(result):fail(503)}
      if(financeTools.some(t=>t.name===m.params.name)){
        const result=financeOutput(m.params.name,m.params.arguments,r.status,data)
        return result?done(result):fail(503)
      }
      if(['ph26_activity_read','ph26_activity_stats','ph26_activity_change'].includes(m.params.name)){
        const result=activityOutput(m.params.name,m.params.arguments,r.status,data)
        return result?done(result):fail(503)
      }
      if(['ph26_nutrition_read','ph26_nutrition_stats','ph26_nutrition_change'].includes(m.params.name)){
        const result=nutritionOutput(m.params.name,m.params.arguments,r.status,data)
        return result?done(result):fail(503)
      }
      if(['ph26_sleep_read','ph26_sleep_stats','ph26_sleep_change'].includes(m.params.name)){
        const result=sleepOutput(m.params.name,m.params.arguments,r.status,data)
        return result?done(result):fail(503)
      }
      if(stageCTools.some(t=>t.name===m.params.name)){const result=stageCOutput(m.params.name,m.params.arguments,r.status,data);return result?done(result):fail(503)}
      if(gtdV2Tools.some(t=>t.name===m.params.name)){const result=gtdV2Output(m.params.name,m.params.arguments,r.status,data);return result?done(result):fail(503)}
      if(m.params.name==='ph26_gtd_read'||m.params.name==='ph26_gtd_change'){
        const result=gtdOutput(m.params.name,m.params.arguments,r.status,data)
        return result?done(result):fail(503)
      }
      if(availability){
        const result=availabilityOutput(data,JSON.parse(options.body))
        return result?done(result):fail(503)
      }
      if(m.params.name==='ph26_change'){
        if(r.status===202)return validPreview(data,m.params.arguments)?done({status:202,confirmationRequired:true,...data,notice:'Изменение не выполнено. Покажите владельцу действие и дождитесь явного подтверждения в следующем сообщении.'}):fail(503)
        if(r.status!==200||m.params.arguments.kind==='trash'&&!m.params.arguments.confirmationToken||!exact(data,['id','version','nextId','nextVersion'])||typeof data.id!=='string'||!uuid.test(data.id)||!Number.isSafeInteger(data.version)||data.version<0||
          !(data.nextId===null&&data.nextVersion===null||typeof data.nextId==='string'&&uuid.test(data.nextId)&&Number.isSafeInteger(data.nextVersion)&&data.nextVersion>=0))return fail(503)
        return done({status:200,...data})
      }
      if(post){
        if(!exact(data,['id'])||typeof data.id!=='string'||!uuid.test(data.id))return fail(503)
        return done({status:r.status,id:data.id})
      }
      return validPage(data,m.params.arguments)?done({...data,scheduleComplete:!data.partial}):fail(503)
    }catch{return fail(503)}finally{clearTimeout(timer)}
  }}
}

const form='<form method="post" action="/link"><label>Код из PersonalHub <input autocomplete="off" name="code" maxlength="12" required></label><button>Подключить</button></form>'
function page(message,allow=false){
  return new Response('<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>PH26</title><h1>PersonalHub</h1><p>'+message+'</p>'+(allow?form:'')+'<a href="'+origin+'/api/v1/ph26/manage">Управление в PersonalHub</a></html>',{headers:{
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
   return page('Подключено. Полный доступ к календарю, GTD, сну, питанию и физической активности. Управление подключением в PersonalHub.')
  }catch{return mcp?unavailable():page('Не удалось завершить привязку. Отключите доступ в PersonalHub и получите новый код.')}
 }
}
