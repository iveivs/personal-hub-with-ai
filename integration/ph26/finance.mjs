const str={type:'string'},uuid={type:'string',format:'uuid'},num={type:'integer'},bool={type:'boolean'},en=(...values)=>({type:'string',enum:values}),nullable=x=>({anyOf:[x,{type:'null'}]});
const obj=(properties,required=Object.keys(properties))=>({type:'object',properties,required,additionalProperties:false});
const action=(kind,data)=>obj({kind:en(kind),data});
const id=str,day={type:'string',pattern:'^\\d{4}-\\d{2}-\\d{2}$'};
const entry=obj({id,kind:en('income','expense','transfer','refund','correction'),day,time:nullable(str),timezone:str,amountMinor:num,accountId:id,toAccountId:id,categoryId:id,relatedId:id,obligationId:id,obligationDay:day,pupil:str,title:str,notes:str,source:en('manual','chat','import','legacy'),deleted:bool,commissionMinor:num,commissionCategoryId:id,legacyCreatedAt:num,legacyUpdatedAt:num,legacyDeletedAt:nullable(num)},['id','kind','day','time','timezone','amountMinor','accountId','title','notes','source','deleted']);
const actions=[action('entry',entry),action('account',obj({id,name:str,kind:en('card','cash','other'),openingMinor:nullable(num),openingDay:day})),action('category',obj({id,name:str,direction:en('income','expense')})),action('obligation',obj({id,name:str,amountMinor:num,nextDay:day,categoryId:id,endDay:nullable(day),interval:en('week','month','quarter','halfyear','year','once'),subscription:bool,mandatory:bool,active:bool},['id','name','amountMinor','nextDay','endDay','interval','mandatory','active'])),action('estimate',obj({id,name:str,month:str,amountMinor:nullable(num),obligationId:id},['id','name','month','amountMinor'])),...['trash','restore','removeAccount','removeCategory','removeEstimate'].map(kind=>obj({kind:en(kind),id})),obj({kind:en('defaultAccount'),id:nullable(id)})];
const tool=(name,description,inputSchema,readOnlyHint)=>({name:'ph26_finance_'+name,description,inputSchema,annotations:{readOnlyHint,destructiveHint:!readOnlyHint,idempotentHint:true}});
export const financeTools=[
 tool('read','Read paged finance ledger and generation/revision; RUB integer kopecks, nullable time and opening balance, live and trash. Follow nextCursor with exact unchanged generation/revision; restart on conflict. Never infer unknown values.',obj({after:str,generation:uuid,revision:num,limit:{type:'integer',minimum:1,maximum:100}},[]),true),
 tool('stats','Finance cash flow excluding transfers and corrections; refund linked to original. Read actual range and account balances, unknown null.',obj({period:en('week','month','quarter','halfyear','year','rolling7','rolling30','rolling90','rolling180','rolling365','all'),anchor:day,accountId:id},['period','anchor']),true),
 tool('status','Read only finance gate status and purge retention metadata.',obj({}),true),
 tool('change','Apply atomic batch to exact current generation/revision. Read first; RUB integer kopecks, time null unless known, timezone Europe/Moscow by default, use actual account/category IDs, pupil only when known. Transfer commission separate from transfer flow. On possible_duplicate prepare with allowPossibleDuplicate=true only when appropriate; server returns challenge. For any trash, date/time move, batch of entries or duplicate override prepare without confirmationToken, show exact actions and WAIT for separate explicit owner message; then send identical body plus token. 202 is not completion. Keep same key and body on transport retry. Do not retry on conflict without owner review. Never invent balance.',obj({generation:uuid,revision:num,key:uuid,actions:{type:'array',minItems:1,maxItems:50,items:{oneOf:actions}},allowPossibleDuplicate:bool,confirmationToken:uuid},['generation','revision','key','actions']),false),
 tool('purge','EXTREME irreversible deletion of ALL finance records, including trash and receipts; excludes other modules and external copies. D1 Time Travel may remain seven days. Only prepare after explicit owner deletion command; show warning and WAIT for independent explicit owner confirmation in next message; only then call confirm with exact operation/token, never auto-confirm or expose token. Retry same operation only after confirmed failed deletion. StartNew only upon explicit owner request after purged status. Never call for ordinary trash.',{oneOf:[obj({phase:en('prepare')}),obj({phase:en('confirm'),operation:uuid,token:uuid}),obj({phase:en('retry'),operation:uuid}),obj({phase:en('startNew'),operation:uuid})]},false)
];
function valid(s,v){
 if(s.oneOf)return s.oneOf.filter(x=>valid(x,v)).length===1;
 if(s.anyOf)return s.anyOf.some(x=>valid(x,v));
 if(s.type==='null')return v===null;
 if(s.type==='object')return v!==null&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).every(k=>Object.hasOwn(s.properties,k)&&valid(s.properties[k],v[k]))&&s.required.every(k=>Object.hasOwn(v,k));
 if(s.type==='array')return Array.isArray(v)&&v.length>=(s.minItems??0)&&v.length<=(s.maxItems??100000)&&v.every(x=>valid(s.items,x));
 if(s.type==='integer')return Number.isSafeInteger(v)&&v>=(s.minimum??Number.MIN_SAFE_INTEGER)&&v<=(s.maximum??Number.MAX_SAFE_INTEGER);
 if(typeof v!==s.type)return false;
 return (!s.enum||s.enum.includes(v))&&(!s.pattern||new RegExp(s.pattern).test(v))&&(!s.format||/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(v));
}
export function financeRequest(name,a,origin){
 const t=financeTools.find(x=>x.name===name);if(!t||!valid(t.inputSchema,a))return null;
 const suffix=name.slice('ph26_finance_'.length),url=origin+'/api/v1/ph26/finance/'+suffix;
 return suffix==='status'?{url,method:'GET',headers:{}}:{url,method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(a)};
}
export function financeOutput(name,a,status,d){
 if(!d||typeof d!=='object'||Array.isArray(d))return null;
 const suffix=name.slice('ph26_finance_'.length);
 if(suffix==='purge'){
  if(status===202&&a.phase==='prepare'&&valid(uuid,d.operation)&&valid(uuid,d.token)&&Number.isSafeInteger(d.expiresAt)&&Array.isArray(d.scope)&&d.scope.every(row=>valid(obj({kind:en('accounts','categories','entries','obligations','estimates','settings','receipts'),count:num,trash:num}),row)))return {status,scope:d.scope,operation:d.operation,token:d.token,expiresAt:d.expiresAt,confirmationRequired:true,notice:'Удаление ещё НЕ выполнено. Все финансовые данные, включая корзину, будут удалены; Time Travel до семи дней. Дождитесь отдельного явного подтверждения владельца.'};
  if(status===200&&['confirm','retry'].includes(a.phase)&&d.status==='purged'&&Number.isSafeInteger(d.retentionUntil))return {status,result:'purged',retentionUntil:d.retentionUntil};
  if(status===200&&a.phase==='startNew'&&d.status==='active')return {status,result:'active'};
  return null;
 }
 if(suffix==='change'&&status===202&&!a.confirmationToken&&valid(obj({confirmationToken:uuid,expiresAt:num,confirmationRequired:bool}),d)&&d.confirmationRequired)return {status,...d,notice:'Операция не выполнена. Дождитесь отдельного подтверждения владельца.'};
 if(status!==200)return null;
 if(suffix==='read'&&valid(uuid,d.generation)&&Number.isSafeInteger(d.revision)&&valid(ledgerResponse,d.ledger)&&(d.nextCursor===null||typeof d.nextCursor==='string'&&/^(accounts|categories|entries|obligations|estimates):[A-Za-z0-9_-]{1,100}$/.test(d.nextCursor)))return {status,generation:d.generation,revision:d.revision,ledger:d.ledger,nextCursor:d.nextCursor};
 if(suffix==='change'&&Number.isSafeInteger(d.revision)&&typeof d.replayed==='boolean')return {status,revision:d.revision,replayed:d.replayed};
 if(suffix==='status'&&['active','purged','purging','starting','migrating'].includes(d.status)&&valid(uuid,d.generation)&&(d.operation===null||valid(uuid,d.operation))&&(d.retentionUntil===null||Number.isSafeInteger(d.retentionUntil)))return {status,result:d.status,operation:d.operation,retentionUntil:d.retentionUntil};
 if(suffix==='stats'&&valid(statsResponse,d))return {status,...d};
 return null;
}

const arr=(items,maxItems=100000)=>({type:'array',items,maxItems});
const dto=k=>actions.find(a=>a.properties.kind.enum[0]===k).properties.data;
const ledgerResponse=obj({accounts:arr(dto('account'),100),categories:arr(dto('category'),100),entries:arr(entry,100),obligations:arr(dto('obligation'),100),estimates:arr(dto('estimate'),100),defaultAccountId:nullable(id)});
const sums={income:num,expense:num};
const statsResponse=obj({range:obj({from:nullable(day),to:nullable(day)}),count:num,...sums,net:num,categories:arr(obj({id,...sums})),pupils:arr(obj({name:str,income:num})),trend:arr(obj({day,...sums})),balances:arr(obj({id,balanceMinor:nullable(num)})),minimum:obj({required:nullable(num),knownSubtotal:num,unknownCount:num,received:num,shortfall:nullable(num),daysLeft:num,paid:arr(obj({id,day,planned:num,actual:num}))}),upcoming:obj({rows:arr(obj({id,name:str,day,amountMinor:num})),total:num}),planned:obj({rows:arr(obj({id,name:str,day,categoryId:nullable(id),subscription:bool,planned:num,actual:num})),total:num,subscriptions:num,paid:num,unconfirmed:num})});
