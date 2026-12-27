const endpoint="https://ph26-vault.iveivs.chatgpt.site/fixture/records"
const names=["chat26","dot26"], colors=["ORBIT","LIME","JADE"]
const tools=[
 {name:"ph26_read",description:"Read synthetic PH26 markers only",annotations:{readOnlyHint:true},inputSchema:{type:"object",properties:{},additionalProperties:false}},
 {name:"ph26_create",description:"Insert one synthetic PH26 test marker with a unique operation ID",inputSchema:{type:"object",properties:{op:{type:"string",enum:names},marker:{type:"string",enum:colors}},required:["op","marker"],additionalProperties:false}}
]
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
  if(!uid||uid.includes(",")||!env.FIXTURE_KEY||!env.VAULT_ACCESS)return done("denied",true)
  const p=m.params, a=p?.arguments??{}, write=p?.name==="ph26_create"
  if(m.method!=="tools/call"||!tools.some(t=>t.name===p?.name)||typeof a!=="object"||Array.isArray(a)||
    (write?Object.keys(a).sort().join()!=="marker,op"||!names.includes(a.op)||!colors.includes(a.marker):Object.keys(a).length!==0))return done("invalid",true)
  const ac=new AbortController(), timer=setTimeout(()=>ac.abort(),5000)
  try{
   const r=await fetch(endpoint,{method:write?"POST":"GET",redirect:"error",signal:ac.signal,
    headers:{"OAI-Sites-Authorization":"Bearer "+env.VAULT_ACCESS,authorization:"Bearer "+env.FIXTURE_KEY,"content-type":"application/json"},
    body:write?JSON.stringify({op:a.op,marker:a.marker}):undefined})
   if(!r.ok)return done({status:r.status},true)
   const reader=r.body.getReader()
   let size=0,body=""
   while(true){
    const {value,done:end}=await reader.read()
    if(end)break
    if((size+=value.length)>2048){await reader.cancel();return done("size",true)}
    body+=new TextDecoder().decode(value)
   }
   const data=JSON.parse(body)
   if(write&&["created","replay"].includes(data.result))return done({result:data.result})
   if(!write&&Array.isArray(data.items)&&data.items.every(x=>names.includes(x.op)&&colors.includes(x.marker)))return done(data.items.map(({op,marker})=>({op,marker})))
   return done("unexpected",true)
  }catch{return done("unconfirmed",true)}
  finally{clearTimeout(timer)}
 }
}
