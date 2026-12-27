// One dedicated Site binding. Never bind the calendar or stand database here.
const utf=new TextEncoder()
const b64=bytes=>btoa(String.fromCharCode(...new Uint8Array(bytes)))
const decode=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0))
export function randomSecret(){
  return b64(crypto.getRandomValues(new Uint8Array(32))).replaceAll('+','-').replaceAll('/','_').slice(0,43)
}
export function vault(env,run,pin,deadline){
  const db=env.PH26_SESSIONS
  const query=(sql,...args)=>db.prepare(sql).bind(...args).first()
  async function cipher(){
    const key=env.PH26_WRAP_KEY
    if(typeof key!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(key))throw Error()
    return crypto.subtle.importKey('raw',decode(key.replaceAll('-','+').replaceAll('_','/')+'='),'AES-GCM',false,['encrypt','decrypt'])
  }
  const params=(iv,revision)=>({name:'AES-GCM',iv,additionalData:utf.encode(JSON.stringify([pin,run,deadline,revision]))})
  return {
    async load(){
      const row=await query('SELECT revision,box FROM ph26_session WHERE run=?',run)
      if(!row||!row.box)return row?{closed:true}:null
      const bytes=decode(row.box)
      const plain=await crypto.subtle.decrypt(params(bytes.slice(0,12),row.revision),await cipher(),bytes.slice(12))
      return {...JSON.parse(new TextDecoder().decode(plain)),revision:row.revision}
    },
    async save(state,previous){
      const revision=crypto.randomUUID(),iv=crypto.getRandomValues(new Uint8Array(12))
      const data=await crypto.subtle.encrypt(params(iv,revision),await cipher(),utf.encode(JSON.stringify(state)))
      const box=b64([...iv,...new Uint8Array(data)])
      const row=previous?
        await query('UPDATE ph26_session SET revision=?,box=? WHERE run=? AND revision=? AND box IS NOT NULL RETURNING revision',revision,box,run,previous):
        await query('INSERT INTO ph26_session(run,revision,box) VALUES(?,?,?) ON CONFLICT DO NOTHING RETURNING revision',run,revision,box)
      return row?.revision
    },
    close:()=>query("INSERT INTO ph26_session(run,revision,box) VALUES(?,'closed',NULL) ON CONFLICT(run) DO UPDATE SET revision='closed',box=NULL RETURNING revision",run)
  }
}
