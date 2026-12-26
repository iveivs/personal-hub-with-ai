import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {createServer} from 'node:http'
import {randomBytes} from 'node:crypto'

const port=8371
const refused=()=>new Error('Private display unavailable')
async function ports(name){
 const {stdout}=await promisify(execFile)('gh',['codespace','ports','-c',name,
  '--json','sourcePort,visibility,browseUrl'],{timeout:5000,env:{...process.env,GH_PROMPT_DISABLED:'1'}})
 return JSON.parse(stdout)
}

function page(nonce,ttl,origin){
 return `<!doctype html><html lang="ru"><meta charset="utf-8"><title>PersonalHub</title>
 <button>Показать один раз</button> <output role="status">READY</output><pre></pre>
 <style nonce="${nonce}">pre{white-space:pre-wrap;overflow-wrap:anywhere;user-select:none;font-size:18px}</style>
 <script nonce="${nonce}">
 const button=document.querySelector('button'),out=document.querySelector('pre')
 const statusNode=document.querySelector('output')
 // Navigation starts before the server computes this budget. Never extend it
 // based on the browser wall clock or a proxy-provided response header.
 const budget=${ttl}
 let gone=false
 function clearPair(code){
  if(gone)return
  gone=true
  out.textContent=''
  button.disabled=true
  statusNode.textContent=code
 }
 const hide=()=>clearPair('HIDDEN')
 addEventListener('pagehide',hide)
 document.addEventListener('visibilitychange',()=>{if(document.hidden)hide()})
 addEventListener('copy',e=>e.preventDefault())
 setTimeout(()=>clearPair('EXPIRED'),Math.max(0,budget-performance.now()))
 button.onclick=async event=>{
  if(!event.isTrusted||gone||button.disabled||document.hidden)return
  button.disabled=true
  if(location.origin!=='${origin}')return clearPair('PAGE_ORIGIN')
  statusNode.textContent='PENDING'
  let stage='TRANSPORT'
  try{
   const r=await fetch('/show',{method:'POST',headers:{'X-PH-Origin':location.origin,'X-PH-Show':'${nonce}'},cache:'no-store',redirect:'error'})
   if(!r.ok){
    const code=r.headers.get('X-PH-Stage')
    const known=['USED','ROUTE','ORIGIN','SITE','CSRF','PRIVATE','EXPIRED']
    return clearPair('POST_'+r.status+'_'+(known.includes(code)?code:'UNMARKED'))
   }
   const value=await r.text()
   if(gone)return
   if(document.hidden)return hide()
   if(performance.now()>=budget)return clearPair('EXPIRED')
   stage='DISPLAY'
   const pair=JSON.parse(value)
   if(!pair.access||!pair.bearer||typeof pair.access!=='string'||typeof pair.bearer!=='string'||
      Object.keys(pair).length!==2)return clearPair(stage)
   out.textContent=value
   if(!out.getClientRects().length||!out.offsetHeight)return clearPair(stage)
   statusNode.textContent='SHOWN'
  }catch{clearPair(stage)}
 }
 </script></html>`
}

// The owner forwards this fixed port privately before issue. Never change its visibility.
export async function privatePage(deadline,readPorts=ports){
 const name=process.env.CODESPACE_NAME
 if(process.env.CODESPACES!=='true'||!name||!/^[a-z0-9-]+$/.test(name)||!Number.isSafeInteger(deadline))throw refused()
 const origin='https://'+name+'-'+port+'.app.github.dev'
 async function verify(){
  const rows=(await readPorts(name)).filter(p=>p.sourcePort===port)
  if(rows.length!==1||rows[0].visibility!=='private'||rows[0].browseUrl!==origin||Date.now()>=deadline)throw refused()
 }
 try{await verify()}catch{throw refused()}
 let used=false
 return async ({access,bearer})=>{
  if(used||typeof access!=='string'||!access||typeof bearer!=='string'||!bearer)throw refused()
  used=true
  const expires=Math.min(deadline,Date.now()+120000)
  if(expires<=Date.now())throw refused()
  const nonce=randomBytes(24).toString('hex')
  return new Promise((resolve,reject)=>{
   let claimed=false,closed=false
   function finish(ok){
    if(closed)return
    closed=true
    access=bearer=null
    clearTimeout(timer)
    server.close()
    server.closeAllConnections()
    if(ok)resolve()
    else reject(refused())
   }
   const server=createServer(async(req,res)=>{
    res.setHeader('Cache-Control','no-store')
    res.setHeader('Connection','close')
    res.setHeader('X-Frame-Options','DENY')
    res.setHeader('Referrer-Policy','no-referrer')
    res.setHeader('X-Content-Type-Options','nosniff')
    res.setHeader('Content-Security-Policy',`default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'`)
    if(!claimed&&req.method==='GET'&&req.url==='/'){
     res.setHeader('Content-Type','text/html; charset=utf-8')
     return res.end(page(nonce,Math.max(0,expires-Date.now()),origin))
    }
    // Fixed codes only. The operator can distinguish a lost proxy header
    // from a request that never reached this listener.
    function deny(code){
     if(req.method==='POST')console.error('SHOW_403_'+code)
     res.writeHead(403,{'X-PH-Stage':code}).end()
    }
    if(claimed)return deny('USED')
    if(req.method!=='POST'||req.url!=='/show')return deny('ROUTE')
    // A private tunnel can rewrite both Host and Origin to its loopback target.
    // Never derive the external origin from request headers.
    const target='localhost:'+port
    const rewritten=req.headers.host===target&&req.headers.origin==='http://'+target
    if(req.headers['x-ph-origin']!==origin||(!rewritten&&req.headers.origin!==origin))return deny('ORIGIN')
    if(req.headers['sec-fetch-site']!=='same-origin')return deny('SITE')
    if(req.headers['x-ph-show']!==nonce)return deny('CSRF')
    console.error('SHOW_VERIFY')
    claimed=true
    res.once('close',()=>finish(res.writableFinished&&res.statusCode===200))
    try{
     await verify()
     if(closed||Date.now()>=expires)throw refused()
     res.setHeader('Content-Type','application/json')
     console.error('SHOW_SEND')
     res.end(JSON.stringify({access,bearer}))
    }catch{deny(Date.now()>=expires?'EXPIRED':'PRIVATE')}
   })
   const timer=setTimeout(()=>finish(false),expires-Date.now())
   server.once('error',()=>finish(false))
   server.listen(port,'127.0.0.1')
  })
 }
}

// No retry after an uncertain response. Both controls work without a grant ID.
export async function issueForOwner(s,control,deadline,readPorts=ports){
 const display=await privatePage(deadline,readPorts)
 try{return await s.issue(display)}
 catch{
  const results=await Promise.allSettled([control.disable(),s.stop()])
  if(results.some(r=>r.status==='rejected'))throw Error('Shutdown unverified')
  throw refused()
 }
}
