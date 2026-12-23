// Private stateless test fixture. No application bindings.
export default {
 async fetch(req, env) {
  const url = new URL(req.url)
  const reply = (status, data = {}) => Response.json(data, {status, headers:{"cache-control":"no-store"}})
  if (url.pathname === "/") return new Response("PH23 · Private HTTPS fixture")
  if (req.method !== "GET" || url.protocol !== "https:" || url.search) return reply(400)
  const path = url.pathname
  const key = env.FIXTURE_KEY
  const auth = req.headers.get("authorization")
  if (!key || !auth?.startsWith("Bearer "+key+".")) return reply(401)
  const grants = {
   active:{exp:Infinity,read:true}, expired:{exp:1,read:true},
   revoked:{exp:Infinity,revoked:true}, limited:{exp:Infinity,read:false}
  }
  const id = auth.slice(8+key.length)
  if (!Object.hasOwn(grants,id)) return reply(401)
  const grant = grants[id]
  if (grant.revoked || grant.exp <= Date.now()) return reply(401)
  if (!grant.read) return reply(403)
  if (path === "/redirect") return Response.redirect(url.origin+"/read",302)
  if (path === "/slow") await new Promise(resolve=>setTimeout(resolve,1500))
  if (path === "/large") return reply(200,{value:"x".repeat(8192)})
  if (path === "/error") return reply(503,{detail:"PRIVATE_CANARY"})
  if (path === "/bad") return new Response("{",{headers:{"content-type":"application/json"}})
  return ["/read","/slow"].includes(path) ? reply(200,{value:"fixture-23"}) : reply(404)
 }
}
