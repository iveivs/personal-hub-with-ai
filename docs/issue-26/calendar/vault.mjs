const route="/api/v1/ai/calendar/events"
const urlPath=route+"?from=2027-01-10&to=2027-01-11&timezone=Europe%2FMoscow"
const headers={"cache-control":"private, no-store"}
const reply=(status,data={})=>Response.json(data,{status,headers})
// Synthetic occurrences for one fixed interval only.
const at=(day,time)=>"2027-01-"+day+"T"+time+":00+03:00"
const event=(instanceId,start,end,extra={})=>({instanceId,title:"Тест "+instanceId,
 allDay:false,start,end,timezone:"Europe/Moscow",owner:"fixture",visible:true,notes:"PRIVATE_TEST",...extra})
const left=at("10","00:00"),right=at("11","00:00")
const events=[
 event("edge-left",at("09","21:00"),left),
 event("A",at("09","23:45"),at("10","00:15")),
 event("B","2027-01-10","2027-01-10",{allDay:true}),
 event("C",left,at("10","00:30")),
 event("D",at("10","23:30"),right),
 event("edge-right",right,at("11","00:30")),
 event("other",left,right,{owner:"different"}),
 event("hidden",left,right,{visible:false}),
 event("trash",left,right,{trash:true}),
 event("exception",left,right,{exception:true,visible:false})
]
function select(){
 const start=e=>Date.parse(e.allDay?e.start+"T00:00:00+03:00":e.start)
 const items=events.filter(e=>e.owner==="fixture"&&e.visible===true&&!e.trash&&
  (e.allDay?e.start<"2027-01-11"&&e.end>="2027-01-10":start(e)<Date.parse(right)&&Date.parse(e.end)>Date.parse(left)))
 .sort((a,b)=>start(a)-start(b)||a.instanceId.localeCompare(b.instanceId))
 .map(({instanceId,title,allDay,start,end,timezone})=>({instanceId,title,allDay,start,end,timezone}))
 return {items,visibility:"opt-in",partial:false,nextCursor:null}
}
const revoked="EXISTS(SELECT 1 FROM audit WHERE actor='cal26v1' AND action='revoke')"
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
    if(!browser&&!await matches(req,env.CONTROL_HASH))return reply(403)
    const result=await env.DB.prepare("INSERT INTO audit(ts,actor,action,outcome) SELECT "+clock+",'cal26v1','revoke','disabled' WHERE NOT "+revoked+" RETURNING ts").first()
    return reply(200,{revoked:true,utc:result?.ts??"already"})
   }
   if(u.pathname!==route||req.method!=="GET")return reply(404)
   if(!await matches(req,env.CALENDAR_HASH))return reply(401)
   if(u.pathname+u.search!==urlPath)return reply(400)
   const decision=await env.DB.prepare("INSERT INTO audit(ts,actor,action,outcome) SELECT "+clock+",'cal26v1','calendar.read',CASE WHEN "+revoked+" OR datetime('now')>='2026-12-30 00:00:00' THEN 'denied' ELSE 'allowed' END RETURNING outcome").first()
   return decision?.outcome==="allowed"?reply(200,select()):reply(401)
  }catch{return reply(503)}
 }
}
