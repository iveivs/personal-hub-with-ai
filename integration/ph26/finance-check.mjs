import assert from 'node:assert/strict';
import {financeTools,financeRequest,financeOutput} from './finance.mjs';
const origin='https://synthetic.example',op=crypto.randomUUID(),token=crypto.randomUUID();
assert.equal(financeTools.length,5);
assert.equal(financeRequest('ph26_finance_purge',{phase:'confirm',operation:op},origin),null);
assert.equal(financeRequest('ph26_finance_purge',{phase:'prepare',extra:true},origin),null);
const r=financeRequest('ph26_finance_purge',{phase:'confirm',operation:op,token},origin);
assert.equal(r.url,origin+'/api/v1/ph26/finance/purge');
assert.deepEqual(JSON.parse(r.body),{phase:'confirm',operation:op,token});
assert.equal(financeOutput('ph26_finance_purge',{phase:'prepare'},202,{operation:op,token,expiresAt:100,scope:[]}).confirmationRequired,true);
assert.equal(financeOutput('ph26_finance_purge',{phase:'prepare'},200,{status:'purged',retentionUntil:100}),null);
assert.equal(financeOutput('ph26_finance_purge',{phase:'confirm'},202,{operation:op,token,expiresAt:100}),null);
assert.equal(financeOutput('ph26_finance_purge',{phase:'confirm'},200,{status:'purged',retentionUntil:100}).result,'purged');
assert.equal(financeRequest('ph26_finance_change',{generation:op,revision:0,key:token,actions:[{kind:'trash',id:'synthetic',unexpected:true}]},origin),null);
console.log('Finance bridge adapter: synthetic request/output checks passed');
import {adapter} from './worker.mjs';
async function invoke(name,args,data,status=200){
 const r=await adapter(async(url,o)=>{assert.ok(url.includes('/finance/'));assert.equal(o.headers.Authorization,'Bearer synthetic');return Response.json(data,{status})}).fetch(new Request('https://ph26-bridge.iveivs.chatgpt.site/mcp',{method:'POST',headers:{'oai-authenticated-user-id':'fixture'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:args}})}),{GRANT:'synthetic'});
 return (await r.json()).result;
}
const page={generation:op,revision:0,ledger:{accounts:[],categories:[],entries:[],obligations:[],estimates:[],defaultAccountId:null},nextCursor:null};
assert.equal((await invoke('ph26_finance_read',{},page)).isError,false);
assert.equal((await invoke('ph26_finance_read',{}, {...page,ledger:{...page.ledger,entries:[{id:'bad'}]}})).isError,true);
assert.equal((await invoke('ph26_finance_change',{generation:op,revision:0,key:token,actions:[{kind:'trash',id:'fixture'}]},{confirmationToken:token,expiresAt:100,confirmationRequired:true},202)).isError,false);
