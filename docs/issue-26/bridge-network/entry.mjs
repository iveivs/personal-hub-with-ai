import {bridge} from './transport.mjs'
import {session} from './pairing.mjs'

const cfg={pin:PH31_PIN,run:PH39_RUN,deadline:PH31_DEADLINE}
const site='https://ph26-bridge.iveivs.chatgpt.site'
const headers={'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff',
  'Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'"}
const page=text=>new Response('<!doctype html><meta charset="utf-8"><h1>PH26</h1><p>'+text+'</p>'+
  '<form method="post" action="/link/start"><button>Начать</button></form>'+
  '<form method="post" action="/link/claim"><button>Получить после подтверждения</button></form>'+
  '<form method="post" action="/link/cancel"><button>Отменить</button></form>',
  {headers:{...headers,'Content-Type':'text/html; charset=utf-8'}})
const deny=()=>new Response(null,{status:403,headers})
export default {
  async fetch(req,env){
    const url=new URL(req.url)
    const handle=session(env,cfg)
    if(url.pathname==='/mcp'){
      const {pair}=await handle('calendar')
      return bridge.fetch(req,pair?{STAND_ORIGIN:cfg.pin,STAND_ACCESS:pair.access,GRANT:pair.bearer}:{})
    }
    // Owner-only Sites access is a precondition. Never trust a caller-provided name.
    if(url.origin!==site||url.search||!req.headers.get('oai-authenticated-user-email'))return deny()
    if(url.pathname==='/link'&&req.method==='GET')return page('Привязка тестового календаря')
    const match=/^\/link\/(start|claim|cancel)$/.exec(url.pathname)
    if(!match||req.method!=='POST'||req.headers.get('Origin')!==site||
      req.headers.get('Sec-Fetch-Site')!=='same-origin'||req.headers.get('Sec-Fetch-Mode')!=='navigate')return deny()
    const result=await handle(match[1])
    return page(result.code??result.status)
  }
}
