const origin = "https://ph23-mock.iveivs.chatgpt.site"
const paths = ["/read","/redirect","/slow","/large","/error","/bad"]
async function check(env,path,id="active",method="GET") {
 if (!paths.includes(path) || method!=="GET") return "blocked"
 const controller = new AbortController()
 const timer = setTimeout(()=>controller.abort(),path==="/slow"?350:4000)
 try {
  const headers = {"OAI-Sites-Authorization":"Bearer "+env.MOCK_ACCESS}
  if (id) headers.Authorization = id==="wrong"?"Bearer invalid":"Bearer "+env.FIXTURE_KEY+"."+id
  const r = await fetch(origin+path,{method,headers,redirect:"manual",signal:controller.signal})
  if (r.status!==200) {
   await r.body?.cancel()
   return r.status>=300 && r.status<400?"redirect":String(r.status)
  }
  if (!r.headers.get("content-type")?.startsWith("application/json")) return "type"
  const reader = r.body.getReader(), decoder = new TextDecoder()
  let size=0, body=""
  while(true){
   const {done,value}=await reader.read()
   if(done) break
   size+=value.length
   if(size>1024){await reader.cancel();return "large"}
   body+=decoder.decode(value,{stream:true})
  }
  try{return JSON.parse(body+decoder.decode())?.value==="fixture-23"?"ok":"schema"}
  catch{return "json"}
 } catch {return controller.signal.aborted?"timeout":"network"}
 finally {clearTimeout(timer)}
}
const tool={name:"ph23_transport",description:"Run fixed synthetic HTTPS checks only",inputSchema:{type:"object",properties:{},additionalProperties:false}}
export default {
 async fetch(req,env){
  const u=new URL(req.url)
  if(u.pathname==="/")return new Response("PH23 · Private MCP transport diagnostic")
  if(u.pathname!=="/mcp"||req.method!=="POST"||u.search)return new Response(null,{status:404})
  const m=await req.json().catch(()=>null)
  if(!m || m.jsonrpc!=="2.0")return new Response(null,{status:400})
  const reply=result=>Response.json({jsonrpc:"2.0",id:m.id,result},{headers:{"cache-control":"no-store"}})
  if(m.method==="server/discover")return reply({supportedVersions:["2026-07-28"],capabilities:{tools:{}}})
  if(m.method==="tools/list")return reply({tools:[tool]})
  const result=(data,isError=true)=>reply({isError,content:[{type:"text",text:JSON.stringify(data)}]})
  const a=m.params?.arguments??{}
  if(m.method!=="tools/call"||m.params?.name!==tool.name||typeof a!=="object"||Array.isArray(a)||Object.keys(a).length)return result("invalid")
  // Only for the owner-private synthetic fixture. No personal API.
  if(!req.headers.get("oai-authenticated-user-id")?.trim())return result("identity")
  if(!env.MOCK_ACCESS||!env.FIXTURE_KEY)return result("secret")
  const tests=[["/read"],["/read",""],["/read","wrong"],["/read","expired"],["/read","revoked"],["/read","limited"],...paths.slice(1).map(p=>[p]),["https://invalid.invalid/"],["/other"],["/read","active","POST"]]
  const codes=await Promise.all(tests.map(t=>check(env,...t)))
  const expected=["ok","401","401","401","401","403","redirect","timeout","large","503","json","blocked","blocked","blocked"]
  return result({codes},codes.some((c,i)=>c!==expected[i]))
 }
}
