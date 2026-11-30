// First install only. Refuses any non-system tables or existing migration history.
// No deployment, user provisioning, test records or import.
import assert from 'node:assert/strict';
import {readFile,readdir,mkdtemp,rm} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const expected={
  "0001_initial.sql": "47eda81b09aa17a37dcec8a5a1f53e6fef9b8690",
  "0002_workspace_and_sessions.sql": "ed40607cef38b0d136bd390782bc8912415cecc5",
  "0003_sport.sql": "b008bf2976e87cf5f7fa68ee3f54fda57172f8ee",
  "0004_workspace_integrity.sql": "293752403c0a8d0fd3beb0e2c0f39a03e7fd3b40",
  "0005_context_keys.sql": "d79b728e31ac17d7bd0fe22b81311b9ed7e918d4",
  "0006_sleep_integrity.sql": "d62dcc49b9c92fd6bd4e91389cd41d94bfd962ac",
  "0007_workout_atomic_write.sql": "6a8a42da2d4dfca92e485584b5514f68a65f1222",
  "0008_context_defaults.sql": "40856bb020928f1b94c9268051efc4c8e06f80f6",
  "0009_task_tag_atomic_write.sql": "22ae7f7ee2da4b2cf02976f63a1455c5488699d5",
  "0010_finance.sql": "a91402601327480e78ea402a1019916602dd43bf"
};
const files=(await readdir('migrations')).filter(n=>n.endsWith('.sql')).sort();
assert.deepEqual(files,Object.keys(expected));
for(const file of files){
 const bytes=await readFile('migrations/'+file);
 const hash=createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
 assert.equal(hash,expected[file],'Migration bytes changed: '+file);
}
const local=process.argv[2]==='--local';
assert.ok(process.argv.length===3&&(local||process.argv[2]==='--remote'),'Choose explicit local or remote mode');
const config=local?'wrangler.local.jsonc':'wrangler.jsonc';
const cfg=JSON.parse(await readFile(config,'utf8'));
assert.equal(cfg.d1_databases.length,1);
const db=cfg.d1_databases[0];
assert.equal(db.binding,'DB');
if(local){assert.equal(db.database_id,'00000000-0000-4000-8000-000000000001');}
else{
 assert.equal(db.database_id,'0f93565d-12db-4ae8-862f-dae5427f0d5f');
 assert.equal(db.database_name,'personal-hub-db');
 assert.equal(process.env.GITHUB_ACTIONS,'true');
 assert.equal(process.env.GITHUB_EVENT_NAME,'workflow_dispatch');
 assert.equal(process.env.GITHUB_REF,'refs/heads/feat/backend-foundation');
 assert.equal(process.env.GITHUB_ACTOR,'iveivs');
 assert.equal(process.env.PH_D1_FIRST_INSTALL,'personal-hub-db');
 assert.ok(process.env.CLOUDFLARE_API_TOKEN&&process.env.CLOUDFLARE_ACCOUNT_ID,'Missing environment credentials');
}
const dir=local?await mkdtemp(join(tmpdir(),'ph-d1-first-install-')):null;
const flags=['--config',config,local?'--local':'--remote',...(dir?['--persist-to',dir]:[])];
const env={...process.env,CI:'true',WRANGLER_SEND_METRICS:'false'};
const wrangler='node_modules/wrangler/bin/wrangler.js';
function query(sql){
 const output=execFileSync(process.execPath,[wrangler,'d1','execute','DB',...flags,'--json','--command',sql],{env,encoding:'utf8'});
 const results=JSON.parse(output);
 assert.ok(Array.isArray(results)&&results.length===1&&results[0].success===true&&Array.isArray(results[0].results),'Unrecognized D1 response');
 return results[0].results;
}
function tableNames(){return query("SELECT name FROM sqlite_master WHERE type='table' AND name NOT IN ('_cf_KV','sqlite_sequence') ORDER BY name").map(r=>r.name);}
try{
 assert.deepEqual(tableNames(),[],'Database not empty; stop for manual review');
 console.log('Target and ten migration hashes verified; no application tables found.');
 execFileSync(process.execPath,[wrangler,'d1','migrations','apply','DB',...flags],{env,stdio:'inherit'});
 const history=query('SELECT name FROM d1_migrations ORDER BY id').map(r=>r.name);
 assert.deepEqual(history,files,'Unexpected migration history');
 assert.deepEqual(tableNames().sort(),['context_initializations','contexts','d1_migrations','daily_metrics','finance_entries','meals','projects','reviews','sleep','tags','task_tags','tasks','user_identities','users','web_sessions','workout_sets','workouts'].sort());
 assert.equal(query('SELECT COUNT(*) AS n FROM users')[0].n,0);
 console.log('All ten migrations and 16 application tables verified; no users created.');
}finally{if(dir)await rm(dir,{recursive:true,force:true});}
