// Offline only. No configured cloud destination until joint approval of #33.
import {readFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import {fileURLToPath} from 'node:url'
const {build}=createRequire(new URL('../../../backend/package.json',import.meta.url))('esbuild')
// Build host only. Missing #34 fails closed. Never import registry data into MCP.
export async function bundle(raw,approval){
  const {registry,live}=await import('../../../backend/stand/cloud/build.mjs')
  const r=registry(raw,approval)
  live(r)
  return compile(r.origin,r.started+1800000,r.run)
}
export function simulation(){
  return compile('https://ph31-network.invalid',Date.now()+1800000)
}
export function pairingSimulation(run,deadline){
  return compile('https://ph31-network.invalid',deadline,run)
}
async function compile(origin,deadline,run){
  const local=fileURLToPath(new URL('../bridge-local/bridge.mjs',import.meta.url))
  const marker="const origin = 'https://ph31.invalid'"
  const r=await build({entryPoints:[fileURLToPath(new URL(run?'./entry.mjs':'./legacy-simulation.mjs',import.meta.url))],
    bundle:true,write:false,platform:'browser',format:'esm',target:'es2022',
    define:{PH39_RUN:JSON.stringify(run??null),PH31_DEADLINE:JSON.stringify(deadline),PH31_PIN:JSON.stringify(origin)},plugins:[{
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
