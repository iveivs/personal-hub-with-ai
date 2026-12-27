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
const base="https://ph26-vault.iveivs.chatgpt.site"
const tools=[{name:"ph26_read",description:"Read only synthetic calendar events for 2027-01-10 in Europe/Moscow. Fixed interval, no arguments.",annotations:{readOnlyHint:true},inputSchema:{type:"object",properties:{},additionalProperties:false}}]
tools.push({name:"ph26_create",description:"Create one synthetic calendar event, 10 Jan 2027 Moscow. SKY 10:00–10:30, SEA 16:00–16:45. op is the idempotency key.",annotations:{readOnlyHint:false,destructiveHint:false,idempotentHint:true},inputSchema:{type:"object",properties:{op:{type:"string",enum:["chat26","dot26"]},code:{type:"string",enum:["SKY","SEA"]}},required:["op","code"],additionalProperties:false}})
export default {
 async fetch(req,env){
  const u=new URL(req.url)
  if(u.pathname==="/")return new Response("PH26 · Synthetic MCP bridge")
  if(u.pathname!=="/mcp"||u.search||req.method!=="POST")return new Response(null,{status:404})
  const m=await req.json().catch(()=>null)
  if(m?.jsonrpc!=="2.0")return new Response(null,{status:400})
  const reply=result=>Response.json({jsonrpc:"2.0",id:m.id,result},{headers:{"cache-control":"private, no-store"}})
  if(m.method==="server/discover")return reply({supportedVersions:["2026-07-28"],capabilities:{tools:{}}})
  if(m.method==="tools/list")return reply({tools})
  const done=(value,isError=false)=>reply({isError,content:[{type:"text",text:JSON.stringify(value)}]})
  const uid=req.headers.get("oai-authenticated-user-id")?.trim()
  if(!uid||uid.includes(",")||!env.PILOT_KEY||!env.VAULT_ACCESS)return done("denied",true)
  const args=m.params?.arguments??{}

  const create=m.params?.name==="ph26_create"
  const read=m.params?.name==="ph26_read" && typeof args==="object" && !Array.isArray(args) && !Object.keys(args).length
  if(m.method!=="tools/call"||!(read||create&&valid(args)))return done("invalid",true)
  const ac=new AbortController(),timer=setTimeout(()=>ac.abort(),5000)
  try{
   const r=await fetch(base+(create?route:urlPath),{method:create?"POST":"GET",body:create?JSON.stringify(args):undefined,redirect:"error",signal:ac.signal,headers:{"content-type":"application/json",
    "OAI-Sites-Authorization":"Bearer "+env.VAULT_ACCESS,authorization:"Bearer "+env.PILOT_KEY}})
   if(!r.ok)return done({status:r.status},true)
   const reader=r.body.getReader(),decoder=new TextDecoder()
   let size=0,body=""
   while(true){
    const {value,done:end}=await reader.read()
    if(end)break
    if((size+=value.length)>4096)return done("size",true)
    body+=decoder.decode(value,{stream:true})
   }
   const data=JSON.parse(body+decoder.decode())

   if(create){
    if(!["created","replay"].includes(data.result)||JSON.stringify(data.item)!==JSON.stringify(event(args.code)))throw Error()
    return done({result:data.result,item:event(args.code)})
   }
   if(!Array.isArray(data.items)||data.items.length>2)throw Error()
   return done({items:data.items.map(item=>{
    if(!Object.hasOwn(events,item.instanceId)||JSON.stringify(item)!==JSON.stringify(event(item.instanceId)))throw Error()
    return event(item.instanceId)
   })})
  }catch{return done("unavailable",true)}
  finally{clearTimeout(timer)}
 }
}

