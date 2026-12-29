const str={type:'string'},uuid={type:'string',format:'uuid'},num={type:'integer'},bool={type:'boolean'},en=(...values)=>({type:'string',enum:values}),nullable=x=>({anyOf:[x,{type:'null'}]});
const obj=(properties,required=Object.keys(properties))=>({type:'object',properties,required,additionalProperties:false});
const action=(kind,data)=>obj({kind:en(kind),data});
const id=str,day={type:'string',pattern:'^\\d{4}-\\d{2}-\\d{2}$'};
const entry=obj({id,kind:en('income','expense','transfer','refund','correction'),day,time:nullable(str),timezone:str,amountMinor:num,accountId:id,toAccountId:id,categoryId:id,relatedId:id,obligationId:id,pupil:str,title:str,notes:str,source:en('manual','chat','import','legacy'),deleted:bool,commissionMinor:num,commissionCategoryId:id,legacyCreatedAt:num,legacyUpdatedAt:num,legacyDeletedAt:nullable(num)},['id','kind','day','time','timezone','amountMinor','accountId','title','notes','source','deleted']);
const actions=[action('entry',entry),action('account',obj({id,name:str,kind:en('card','cash','other'),openingMinor:nullable(num),openingDay:day})),action('category',obj({id,name:str,direction:en('income','expense')})),action('obligation',obj({id,name:str,amountMinor:num,nextDay:day,endDay:nullable(day),interval:en('month','year','once'),mandatory:bool,active:bool})),action('estimate',obj({id,name:str,month:str,amountMinor:num,obligationId:id},['id','name','month','amountMinor'])),...['trash','restore','removeAccount','removeCategory','removeEstimate'].map(kind=>obj({kind:en(kind),id})),obj({kind:en('defaultAccount'),id:nullable(id)})];
const tool=(name,description,inputSchema,readOnlyHint)=>({name:'ph26_finance_'+name,description,inputSchema,annotations:{readOnlyHint,destructiveHint:!readOnlyHint,idempotentHint:true}});
export const financeTools=[
 tool('read','Read full finance ledger and generation/revision; RUB integer kopecks, nullable time and opening balance, live and trash. Never infer unknown values. No payload belongs in shared audit.',obj({}),true),
 tool('stats','Finance cash flow excluding transfers and corrections; refund linked to original. Read actual range and account balances, unknown null.',obj({period:en('week','month','quarter','halfyear','year','rolling7','rolling30','rolling90','rolling180','rolling365','all'),anchor:day,accountId:id},['period','anchor']),true),
 tool('status','Read only finance gate status and purge retention metadata.',obj({}),true),
 tool('change','Apply atomic batch to exact current generation/revision. Read first; RUB integer kopecks, time null unless known, timezone Europe/Moscow by default, use actual account/category IDs, pupil only when known. Transfer commission separate from transfer flow. On possible duplicate ask owner; allowPossibleDuplicate only after explicit separate confirmation. Keep same key and body on transport retry. Do not retry on conflict without owner review. Never invent balance.',obj({generation:uuid,revision:num,key:uuid,actions:{type:'array',minItems:1,maxItems:50,items:{oneOf:actions}},allowPossibleDuplicate:bool},['generation','revision','key','actions']),false),
 tool('purge','EXTREME irreversible deletion of ALL finance records, including trash and receipts; excludes other modules and external copies. D1 Time Travel may remain seven days. Only prepare after explicit owner deletion command; show warning and WAIT for independent explicit owner confirmation in next message; only then call confirm with exact operation/token, never auto-confirm or expose token. Retry same operation only after confirmed failed deletion. StartNew only upon explicit owner request after purged status. Never call for ordinary trash.',{oneOf:[obj({phase:en('prepare')}),obj({phase:en('confirm'),operation:uuid,token:uuid}),obj({phase:en('retry'),operation:uuid}),obj({phase:en('startNew'),operation:uuid})]},false)
];
function valid(s,v){
 if(s.oneOf)return s.oneOf.filter(x=>valid(x,v)).length===1;
 if(s.anyOf)return s.anyOf.some(x=>valid(x,v));
 if(s.type==='null')return v===null;
 if(s.type==='object')return v!==null&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).every(k=>Object.hasOwn(s.properties,k)&&valid(s.properties[k],v[k]))&&s.required.every(k=>Object.hasOwn(v,k));
 if(s.type==='array')return Array.isArray(v)&&v.length>=s.minItems&&v.length<=s.maxItems&&v.every(x=>valid(s.items,x));
 if(s.type==='integer')return Number.isSafeInteger(v);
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
  if(status===202&&a.phase==='prepare'&&valid(uuid,d.operation)&&valid(uuid,d.token)&&Number.isSafeInteger(d.expiresAt))return {status,operation:d.operation,token:d.token,expiresAt:d.expiresAt,confirmationRequired:true,notice:'Удаление ещё НЕ выполнено. Все финансовые данные, включая корзину, будут удалены; Time Travel до семи дней. Дождитесь отдельного явного подтверждения владельца.'};
  if(status===200&&['confirm','retry'].includes(a.phase)&&d.status==='purged'&&Number.isSafeInteger(d.retentionUntil))return {status,result:'purged',retentionUntil:d.retentionUntil};
  if(status===200&&a.phase==='startNew'&&d.status==='active')return {status,result:'active'};
  return null;
 }
 if(status!==200)return null;
 if(suffix==='read'&&valid(uuid,d.generation)&&Number.isSafeInteger(d.revision)&&d.ledger&&!Object.hasOwn(d.ledger,'receipts')&&['accounts','categories','entries','obligations','estimates'].every(k=>Array.isArray(d.ledger[k])))return {status,generation:d.generation,revision:d.revision,ledger:d.ledger};
 if(suffix==='change'&&Number.isSafeInteger(d.revision)&&typeof d.replayed==='boolean')return {status,revision:d.revision,replayed:d.replayed};
 if(suffix==='status'&&['active','purged','purging'].includes(d.status))return {status,result:d.status,operation:d.operation,retentionUntil:d.retentionUntil};
 if(suffix==='stats'&&['income','expense','net'].every(k=>Number.isSafeInteger(d[k]))&&Array.isArray(d.trend)&&Array.isArray(d.balances))return {status,...d};
 return null;
}
