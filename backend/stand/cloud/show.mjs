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

function page(nonce,ttl,origin,bridge,stand){
 return `<!doctype html><html lang="ru"><meta charset="utf-8">
 <meta name="viewport" content="width=device-width,initial-scale=1">
 <title>Привязка календаря</title>
 <style nonce="${nonce}">body{font:17px system-ui;max-width:32rem;margin:8vh auto;padding:1rem;overflow-wrap:anywhere}input,button{font:inherit;padding:.7rem;margin:.4rem 0}input{text-transform:uppercase;width:11em}output{display:block}</style>
 <h1>Привязка календаря</h1>
 <p>Получатель — ${bridge}<br>Стенд — ${stand}</p>
 <p>Разрешить чтение отмеченных событий и создание новых? Вводите только код из своего приватного bridge.</p>
 <label>Код привязки<br><input autocomplete="off" spellcheck="false" maxlength="9" placeholder="XXXX-XXXX"></label>
 <p><button id="allow">Подтвердить</button> <button id="cancel">Отмена</button></p><output role="status"></output>
 <script nonce="${nonce}">
 const input=document.querySelector('input'),out=document.querySelector('output')
 const buttons=document.querySelectorAll('button')
 let done=false
 function lock(value){for(const b of buttons)b.disabled=value;input.disabled=value}
 function finish(message){done=true;input.value='';lock(true);out.textContent=message}
 async function submit(event){
  if(done||!event.isTrusted||location.origin!=='${origin}')return
  const cancel=event.target.id==='cancel'
  const code=input.value.trim().toUpperCase().replace(/[- ]/g,'')
  if(!cancel&&!/^[A-HJ-NP-Z2-9]{8}$/.test(code)){out.textContent='Введите 8 символов';return}
  input.value=''
  lock(true)
  try{
   const response=await fetch('/show',{method:'POST',redirect:'error',cache:'no-store',
    headers:{'X-PH-Origin':location.origin,'X-PH-Show':'${nonce}'},body:cancel?'cancel':code})
   if(done)return
   if(response.status===422){lock(false);out.textContent='Неверный код';input.focus();return}
   finish(response.ok?'Подтверждено. Вернитесь в bridge.':'Привязка остановлена')
  }catch{finish('Проверьте остановку у оператора')}
 }
 for(const b of buttons)b.onclick=submit
 addEventListener('pagehide',()=>finish('Закрыто'))
 setTimeout(()=>finish('Время истекло'),Math.max(0,${ttl}-performance.now()))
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
 return async ({approve,bridge,stand})=>{
  if(used||typeof approve!=='function'||!/^[a-zA-Z0-9._-]{1,80}$/.test(bridge)||!/^https:\/\/[a-z0-9.-]+\.workers\.dev$/.test(stand))throw refused()
  used=true
  // The form may open before issuance. Only the server knows the code deadline.
  const expires=deadline
  if(expires<=Date.now())throw refused()
  const nonce=randomBytes(24).toString('hex')
  return new Promise((resolve,reject)=>{
   let claimed=false,closed=false
   function finish(ok){
    if(closed)return
    closed=true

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
     return res.end(page(nonce,Math.max(0,expires-Date.now()),origin,bridge,stand))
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
    claimed=true
    try{
     await verify()
     let code=''
     for await(const chunk of req){
      if(code.length+chunk.length>16)throw refused()
      code+=chunk.toString()
     }
     if(closed||Date.now()>=expires||code==='cancel')throw refused()
     if(!await approve(code)){
      claimed=false
      res.writeHead(422).end()
      return
     }
     res.once('close',()=>finish(res.writableFinished))
     res.writeHead(204).end()
    }catch{
     res.once('close',()=>finish(false))
     res.writeHead(409).end()
     if(res.destroyed)finish(false)
    }
   })
   const timer=setTimeout(()=>finish(false),expires-Date.now())
   server.once('error',()=>finish(false))
   server.listen(port,'127.0.0.1')
  })
 }
}

// No retry after an uncertain response. Both controls work without a grant ID.
export async function pairForOwner(s,control,deadline,bridge,readPorts=ports){
 try{
  const display=await privatePage(deadline,readPorts)
  await display({approve:s.approve,bridge,stand:s.origin})
 }
 catch{
  const results=await Promise.allSettled([control.disable(),s.stop()])
  if(results.some(r=>r.status==='rejected'))throw Error('Shutdown unverified')
  throw refused()
 }
}
