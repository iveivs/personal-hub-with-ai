// Explicit full-app build; never deploys or migrates a database.
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const frontend=fileURLToPath(new URL('../../frontend/',import.meta.url));
const backend=fileURLToPath(new URL('../',import.meta.url));
function run(command,args,cwd,env=process.env){
 const result=spawnSync(command,args,{cwd,env,stdio:'inherit'});
 if(result.error)throw result.error;
 if(result.status!==0)throw new Error(command+' exited with '+result.status);
}
run(process.execPath,['scripts/check-release-config.mjs'],backend);
run('npm',['ci'],frontend);
run('npm',['run','build'],frontend,{...process.env,VITE_DATA_MODE:'server'});
run(process.execPath,['scripts/check-pwa.mjs','--server'],frontend);
run(process.execPath,['scripts/stage-app.mjs'],backend);
