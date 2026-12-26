const reply=(status,data={})=>Response.json(data,{status,headers:{"cache-control":"private, no-store"}})
const owner="synthetic-26"
export default {
 async fetch(req,env){
  const u=new URL(req.url)
  if(u.pathname==="/")return new Response("PH26 · Synthetic records only · revision 2")
  try {
   const db=env.DB
   const audit=(action,outcome,actor="bridge26")=>db.prepare("INSERT INTO audit(actor,action,outcome) VALUES(?,?,?)").bind(actor,action,outcome)
   const deny=async(status,why)=>{
    await audit("deny",why,"unknown").run()
    return reply(status)
   }
   if(env.ENABLED!=="yes"||!env.ADAPTER_HASH)return deny(503,"disabled")
   const key=/^Bearer ([A-Za-z0-9_-]{43})$/.exec(req.headers.get("authorization")||"")?.[1]
   if(!key||req.headers.has("cookie"))return deny(401,"auth")
   const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(key))
   const hex=Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,"0")).join("")
   if(hex!==env.ADAPTER_HASH||!(Date.parse(env.EXPIRES)>Date.now()))return deny(401,"expired-or-invalid")
   if(u.pathname!=="/fixture/records"||u.search||!["GET","POST"].includes(req.method))return deny(404,"route")
   const action=req.method==="GET"?"read":"create"
   if(!env.RIGHTS?.split(",").includes(action))return deny(403,"scope")
   if(action==="read"){
    const [rows]=await db.batch([db.prepare("SELECT op,marker FROM records WHERE owner=? ORDER BY rowid LIMIT 20").bind(owner),audit("read","ok")])
    return reply(200,{items:rows.results})
   }
   const data=await req.json().catch(()=>null)
   if(!data||Object.keys(data).sort().join()!=="marker,op"||!["chat26","dot26"].includes(data.op)||!["ORBIT","LIME","JADE"].includes(data.marker))return deny(400,"schema")
   const {op,marker}=data
   const [_,log]=await db.batch([
    db.prepare("INSERT INTO records(owner,op,marker) VALUES(?,?,?) ON CONFLICT DO NOTHING").bind(owner,op,marker),
    db.prepare("INSERT INTO audit(actor,action,outcome) SELECT 'bridge26','create',CASE WHEN changes()=1 THEN 'created' WHEN EXISTS(SELECT 1 FROM records WHERE owner=? AND op=? AND marker=?) THEN 'replay' ELSE 'conflict' END RETURNING outcome").bind(owner,op,marker)
   ])
   const result=log.results[0].outcome
   return reply(result==="conflict"?409:200,{result})
  }catch{return reply(503)}
 }
}
