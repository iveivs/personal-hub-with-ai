// Explicit opt-in for the single synthetic run approved in #27 (8118037461).
export const onlyRun='34db7413-5cad-44ac-b124-c0552bf60d65'
export const onlyPin='https://ph33-'+onlyRun+'.ph26-test.workers.dev'
export function randomSecret(){
  return btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))))
    .replaceAll('+','-').replaceAll('/','_').slice(0,43)
}
export function vault(env,run,pin,deadline){
  if(run!==onlyRun||pin!==onlyPin||!Number.isSafeInteger(deadline)||deadline>Date.now()+1800000)throw Error('Wrong session')
  const db=env.PH26_SESSIONS
  const query=(sql,...args)=>db.prepare(sql).bind(...args).first()
  return {
    async load(){
      const row=await query('SELECT revision,box FROM ph26_session WHERE run=?',run)
      if(!row||!row.box)return row?{closed:true}:null
      const state=JSON.parse(row.box)
      if(state.deadline!==deadline||!Number.isSafeInteger(state.until)||state.until>deadline)throw Error()
      return {...state,revision:row.revision}
    },
    async save(state,previous){
      if(Date.now()>=deadline||Date.now()>=state.until||state.until>deadline)throw Error()
      const revision=crypto.randomUUID()
      const box=JSON.stringify({...state,deadline})
      const row=previous?
        await query('UPDATE ph26_session SET revision=?,box=? WHERE run=? AND revision=? AND box IS NOT NULL RETURNING revision',revision,box,run,previous):
        await query('INSERT INTO ph26_session(run,revision,box) VALUES(?,?,?) ON CONFLICT DO NOTHING RETURNING revision',run,revision,box)
      return row?.revision
    },
    async close(){
      const row=await query("INSERT INTO ph26_session(run,revision,box) VALUES(?,'closed',NULL) ON CONFLICT(run) DO UPDATE SET revision='closed',box=NULL RETURNING revision",run)
      const result=await db.prepare('SELECT COUNT(*) AS remaining FROM ph26_session WHERE box IS NOT NULL').first()
      if(result?.remaining!==0)throw Error()
      return row
    }
  }
}
