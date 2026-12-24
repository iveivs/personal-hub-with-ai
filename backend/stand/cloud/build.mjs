import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {buildSync} from 'esbuild'
import {fileURLToPath} from 'node:url'
import {z} from 'zod'
export const digest=value=>createHash('sha256').update(value).digest('hex')
export function requireMatch(ok){if(!ok)throw Error('stand verification failed')}
const schema=z.object({
 account:z.string().regex(/^[a-f0-9]{32}$/),run:z.uuidv4(),database:z.uuidv4(),
 subdomain:z.string().regex(/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/),
 started:z.number().int().positive(),sha:z.string().regex(/^[0-9a-f]{40}$/)
}).strict()

// Approval digest comes from a separate trusted operator channel.
export function registry(raw,approved){
 requireMatch(typeof raw==='string'&&digest(raw)===approved)
 const r=schema.parse(JSON.parse(raw))
 requireMatch(r.database.toLowerCase()!=='0f93565d-12db-4ae8-862f-dae5427f0d5f'&&r.database!==r.run)
 const name='ph33-'+r.run.toLowerCase()
 return Object.freeze({...r,name,origin:'https://'+name+'.'+r.subdomain+'.workers.dev'})
}
export function live(r){requireMatch(Date.now()>=r.started&&Date.now()<r.started+1800000)}
export function compile(raw,approved){
 const r=registry(raw,approved)
 live(r)
 const cwd=fileURLToPath(new URL('../../../',import.meta.url))
 const git=(...args)=>execFileSync('git',args,{cwd,encoding:'utf8'}).trim()
 requireMatch(git('rev-parse','HEAD')===r.sha)
 requireMatch(!git('status','--porcelain','--','backend/src','backend/stand','backend/migrations','backend/migrations-ai-local','backend/package-lock.json','shared'))
 const {origin,run,started,database}=r
 const code=buildSync({entryPoints:[fileURLToPath(new URL('../worker.ts',import.meta.url))],
  bundle:true,platform:'browser',format:'esm',write:false,define:{PH33:JSON.stringify({origin,run,started,database})}}).outputFiles[0].text
 const config={name:r.name,account_id:r.account,main:'worker.mjs',no_bundle:true,
  compatibility_date:'2026-11-30',workers_dev:true,preview_urls:false,
  vars:{APP_ORIGIN:origin,AI_ENVIRONMENT:'test',AI_ENABLED:'true',run},
  d1_databases:[{binding:'DB',database_name:r.name,database_id:database}]}
 return {code,config,sha256:digest(code),source:r.sha}
}
