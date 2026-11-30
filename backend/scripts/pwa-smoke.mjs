// Actual local Worker + static assets; no cloud credentials or remote D1.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';
const base='http://127.0.0.1:8789';
const worker=spawn(process.execPath,['node_modules/wrangler/bin/wrangler.js','dev','--local','--config','wrangler.pwa.local.jsonc','--port','8789','--ip','127.0.0.1','--persist-to','.wrangler/test-state'],{stdio:'inherit',env:{...process.env,WRANGLER_SEND_METRICS:'false'}});
let exited=false;worker.once('exit',()=>{exited=true;});
async function ready(){
 for(let i=0;i<200;i++){
  if(exited)throw Error('Local Worker exited');
  try{const r=await fetch(base+'/health',{signal:AbortSignal.timeout(1000)});if(r.ok)return;}catch{}
  await delay(200);
 }
 throw Error('Local Worker startup timed out');
}
try{
 await ready();
 const redirect=await fetch(base+'/app',{redirect:'manual'});assert.equal(redirect.status,308);
 const shell=await fetch(base+'/app/');assert.equal(shell.status,200);assert.equal(shell.headers.get('Cache-Control'),'no-store');
 const html=await shell.text();assert.match(html,/<meta[^>]*name="personalhub-mode"[^>]*content="server"/);
 const manifest=await fetch(base+'/app/manifest.webmanifest');assert.equal(manifest.status,200);
 const data=await manifest.json();assert.equal(data.display,'standalone');assert.equal(new URL(data.start_url,manifest.url).pathname,'/app/');
 for(const icon of [...data.icons.map(i=>i.src),'icons/apple-touch-icon.png']){
  const r=await fetch(new URL(icon,manifest.url));assert.equal(r.status,200);const png=Buffer.from(await r.arrayBuffer());assert.equal(png.readUInt32BE(0),0x89504e47);
 }
 const js=html.match(/<script[^>]+src="([^"]+)"/)?.[1];assert.ok(js);
 assert.equal((await fetch(new URL(js,base+'/app/'))).status,200);
 for(const path of ['/api/v1/session','/api/v1/tasks','/api/v1/finance','/api/v1/workouts']){
  const r=await fetch(base+path);assert.equal(r.status,401);assert.equal(r.headers.get('Cache-Control'),'no-store');
 }
 assert.equal((await fetch(base+'/app/missing.js')).status,404);
 console.log('Local Worker: health, app shell, manifest, icons, JS, missing assets and protected API verified.');
}finally{worker.kill('SIGTERM');}
