const route="/api/v1/ai/calendar/events"
const urlPath=route+"?from=2027-01-10&to=2027-01-11&timezone=Europe%2FMoscow"
const headers={"cache-control":"private, no-store"}
const reply=(status,data={})=>Response.json(data,{status,headers})
const endpoint="https://ph26-vault.iveivs.chatgpt.site"+urlPath
const tools=[{name:"ph26_read",description:"Read only synthetic calendar events for 2027-01-10 in Europe/Moscow. Fixed interval, no arguments.",annotations:{readOnlyHint:true},inputSchema:{type:"object",properties:{},additionalProperties:false}}]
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
  if(!uid||uid.includes(",")||!env.CALENDAR_KEY||!env.VAULT_ACCESS)return done("denied",true)
  const args=m.params?.arguments??{}
  if(m.method!=="tools/call"||m.params?.name!=="ph26_read"||typeof args!=="object"||Array.isArray(args)||Object.keys(args).length)return done("invalid",true)
  const ac=new AbortController(),timer=setTimeout(()=>ac.abort(),5000)
  try{
   const r=await fetch(endpoint,{method:"GET",redirect:"error",signal:ac.signal,headers:{
    "OAI-Sites-Authorization":"Bearer "+env.VAULT_ACCESS,authorization:"Bearer "+env.CALENDAR_KEY}})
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
   if(!Array.isArray(data.items)||data.partial!==false||data.nextCursor!==null||data.visibility!=="opt-in")throw Error()
   const items=data.items.map(({instanceId,title,allDay,start,end,timezone:zone})=>{
    if(!/^[A-D]$/.test(instanceId)||title!=="Тест "+instanceId||zone!=="Europe/Moscow"||typeof allDay!=="boolean"||
      ![start,end].every(t=>typeof t==="string"&&/^2027-01-\d\d(T\d\d:\d\d:00\+03:00)?$/.test(t)))throw Error()
    return {instanceId,title,allDay,start,end,timezone:zone}
   })
   return done({items,visibility:"opt-in",partial:false,nextCursor:null})
  }catch{return done("unavailable",true)}
  finally{clearTimeout(timer)}
 }
}

