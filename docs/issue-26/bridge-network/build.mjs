// Offline only. No configured cloud destination until joint approval of #33.
import {readFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import {fileURLToPath} from 'node:url'
const {build}=createRequire(new URL('../../../backend/package.json',import.meta.url))('esbuild')
const approvedOrigin=null
export function bundle(origin){
  if(typeof origin!=='string'||origin!==approvedOrigin||
     !/^https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev$/.test(origin))throw Error('unapproved origin')
  return compile(origin)
}
export function simulation(){
  return compile('https://ph31-network.invalid')
}
async function compile(origin){
  const local=fileURLToPath(new URL('../bridge-local/bridge.mjs',import.meta.url))
  const marker="const origin = 'https://ph31.invalid'"
  const r=await build({entryPoints:[fileURLToPath(new URL('./entry.mjs',import.meta.url))],
    bundle:true,write:false,platform:'browser',format:'esm',target:'es2022',
    define:{PH31_PIN:JSON.stringify(origin)},plugins:[{
      name:'fix-single-origin',
      setup(b){
        b.onLoad({filter:/bridge-local\/bridge\.mjs$/},({path})=>{
          const source=readFileSync(path,'utf8')
          if(path!==local||source.split(marker).length!==2)throw Error('unexpected adapter')
          return {contents:source.replace(marker,'const origin = PH31_PIN'),loader:'js'}
        })
      }
    }]})
  return r.outputFiles[0].text
}
