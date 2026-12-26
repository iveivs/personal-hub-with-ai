const route="/api/v1/ai/calendar/events"
const urlPath=route+"?from=2027-01-10&to=2027-01-11&timezone=Europe%2FMoscow"
const headers={"cache-control":"private, no-store"}
const reply=(status,data={})=>Response.json(data,{status,headers})

const events={
 SKY:{instanceId:"SKY",title:"Тест Небо",start:"2027-01-10T10:00:00+03:00",end:"2027-01-10T10:30:00+03:00"},
 SEA:{instanceId:"SEA",title:"Тест Море",start:"2027-01-10T16:00:00+03:00",end:"2027-01-10T16:45:00+03:00"}
}
function event(code){return {...events[code],allDay:false,timezone:"Europe/Moscow"}}
function valid(a){
 return a && typeof a==="object" && !Array.isArray(a) && Object.keys(a).length===2 &&
 ["chat26","dot26"].includes(a.op) && ["SKY","SEA"].includes(a.code)
}
const revoked="EXISTS(SELECT 1 FROM audit WHERE actor='cal26v2' AND action='revoke')"
const clock="strftime('%Y-%m-%d %H:%M:%f','now')"
async function matches(req,hash){
 const key=/^Bearer ([A-Za-z0-9_-]{43})$/.exec(req.headers.get("authorization")||"")?.[1]
 if(!key||!hash)return false
 const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(key))
 return Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,"0")).join("")===hash
}
export default {
 async fetch(req,env){
  const u=new URL(req.url)
  try{
   if(u.pathname==="/"&&req.method==="GET"){
    if(!req.headers.get("oai-authenticated-user-id"))return new Response("PH26 private fixture")
    return new Response('<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>PH26</title><main style="font:18px system-ui;max-width:32rem;margin:10vh auto;padding:24px"><h1>Тестовый календарь PH26</h1><p>После отзыва ChatGPT и Dot потеряют доступ к вымышленным событиям. Данные PersonalHub не изменятся.</p><form method="post" action="/revoke"><button style="font:inherit;padding:12px">Отозвать тестовый доступ</button></form></main></html>',{headers:{...headers,"content-type":"text/html; charset=utf-8","content-security-policy":"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; form-action 'self'"}})
   }
   if(u.pathname==="/revoke"&&req.method==="POST"&&!u.search){
    const browser=req.headers.get("origin")===u.origin&&req.headers.get("sec-fetch-site")==="same-origin"&&!!req.headers.get("oai-authenticated-user-id")
    if(!browser)return reply(403)
    const result=await env.DB.prepare("INSERT INTO audit(ts,actor,action,outcome) SELECT "+clock+",'cal26v2','revoke','disabled' WHERE NOT "+revoked+" RETURNING ts").first()
    return reply(200,{revoked:true,utc:result?.ts??"already"})
   }

   const create=req.method==="POST" && u.pathname===route && !u.search
   if(!create && !(req.method==="GET" && u.pathname+u.search===urlPath))return reply(404)
   const writable=await matches(req,env.PILOT_HASH)
   if(!writable && !await matches(req,env.READ_HASH))return reply(401)
   const a=create?await req.json().catch(()=>null):null
   if(create&&!valid(a))return reply(400)
   // An immutable created row is both the fixture event and its audit entry.
   // All substitutions below are constants or validated enum literals.
   const action=create?"calendar.create/"+a.op+"/"+a.code:"calendar.read"
   const saved="actor='cal26v2' AND outcome='created'"
   const exists=filter=>"EXISTS(SELECT 1 FROM audit WHERE "+saved+" AND "+filter+")"
   const rule=!create?"'allowed'":!writable?"'forbidden'":`CASE
    WHEN ${exists("action='"+action+"'")} THEN 'replay'
    WHEN ${exists("action LIKE 'calendar.create/"+a.op+"/%'")} THEN 'conflict'
    WHEN ${exists("action LIKE 'calendar.create/%/"+a.code+"'")} THEN 'conflict'
    ELSE 'created' END`
   const row=await env.DB.prepare(`INSERT INTO audit(ts,actor,action,outcome)
    SELECT ${clock},'cal26v2','${action}',CASE WHEN ${revoked} OR datetime('now')>='2026-12-27 00:00:00'
    THEN 'denied' ELSE ${rule} END RETURNING outcome`).first()
   if(!row)return reply(503)
   const status={denied:401,forbidden:403,conflict:409}[row.outcome]
   if(status)return reply(status)
   if(create && ["created","replay"].includes(row.outcome))return reply(200,{result:row.outcome,item:event(a.code)})
   if(create||row.outcome!=="allowed")return reply(503)
   const rows=await env.DB.prepare("SELECT action FROM audit WHERE "+saved+" ORDER BY seq").all()
   if(!rows.results)return reply(503)
   const items=Object.keys(events).filter(code=>rows.results.some(r=>r.action.endsWith("/"+code))).map(event)
   return reply(200,{items})
  }catch{return reply(503)}
 }
}

