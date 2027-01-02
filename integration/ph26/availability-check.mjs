import assert from 'node:assert/strict'
import {adapter} from './worker.mjs'
const args={from:'2027-01-02T12:00',to:'2027-01-02T18:00',timezone:'Europe/Moscow',mode:'free'}
const grant='synthetic-grant'
const req=(name,arguments_,auth=true)=>new Request('https://ph26-bridge.iveivs.chatgpt.site/mcp',{
 method:'POST',headers:auth?{'oai-authenticated-user-id':'synthetic-owner'}:{},
 body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:arguments_}})
})
const response=(body,status=200)=>Response.json(body,{status})
let calls=0
async function invoke(input,reply,expected,check,auth=true){
 const before=calls
 const result=await adapter(async(url,options)=>{
  calls++
  assert.equal(url,'https://personal-hub-api.iveivs.workers.dev/api/v1/ph26/calendar/availability')
  assert.equal(options.method,'POST')
  assert.equal(options.headers.Authorization,'Bearer '+grant)
  assert.equal(options.headers['Content-Type'],'application/json')
  assert.equal(options.redirect,'manual')
  assert.equal(options.credentials,'omit')
  assert.equal(options.cache,'no-store')
  check?.(JSON.parse(options.body))
  return typeof reply==='function'?reply():reply
 }).fetch(req('ph26_availability',input,auth),{GRANT:grant})
 const m=(await result.json()).result
 const value=JSON.parse(m.content[0].text)
 assert.equal(m.isError,expected.error??false)
 if(expected.error)assert.equal(value.status,expected.status)
 else assert.deepEqual(value,expected.value)
 assert.equal(calls-before,expected.noCall?0:1)
 return value
}
const fail=(status,noCall=false)=>({error:true,status,noCall})
const ok=value=>({value})
const interval={start:'2027-01-02T09:00:00.000Z',end:'2027-01-02T10:00:00.000Z'}
await invoke(args,response({free:[interval]}),ok({timezone:args.timezone,free:[{
 start:'2027-01-02T12:00:00.000',end:'2027-01-02T13:00:00.000',startUtc:interval.start,endUtc:interval.end
}]}),body=>assert.deepEqual(body,{from:'2027-01-02T09:00:00Z',to:'2027-01-02T15:00:00Z',timezone:args.timezone,mode:'free'}))
await invoke(args,response({free:[]}),ok({timezone:args.timezone,free:[]}))
for(const busy of [true,false])await invoke({...args,mode:'busy'},response({busy}),ok({busy}))
for(const status of [400,401,403,429,503])await invoke(args,response({error:'private synthetic detail'},status),fail(status))
await invoke(args,new Response(null,{status:401}),fail(401))
await invoke(args,new Response(null,{status:503}),fail(503))
await invoke(args,()=>{throw Error('network')},fail(503))
await invoke(args,response({free:[]},201),fail(503))
await invoke(args,new Response(null,{status:302,headers:{location:'https://example.invalid'}}),fail(503))
await invoke(args,response({free:[]}),fail(401,true),undefined,false)
for(const invalid of [
 {...args,extra:true},{...args,timezone:'Not/AZone'},{...args,timezone:''},
 {...args,from:'2027-02-30T12:00'},{...args,from:args.to},{...args,to:'2027-01-10T18:00'},
 {...args,from:'2027-01-02T12:00+02:00'},{...args,mode:'other'},
 {...args,timezone:'America/New_York',from:'2027-03-14T02:30',to:'2027-03-14T04:30'},
 {...args,timezone:'America/New_York',from:'2027-11-07T01:30',to:'2027-11-07T03:30'},
 {...args,timezone:'Australia/Lord_Howe',from:'2027-04-04T01:45',to:'2027-04-04T03:00'},
 {...args,timezone:'UTC',from:'1969-12-31T23:59',to:'1970-01-01T01:00'}
])await invoke(invalid,null,fail(400,true))
for(const offset of ['-04:00','-05:00']){
 const from=offset==='-04:00'?'2027-11-07T05:30:00Z':'2027-11-07T06:30:00Z'
 await invoke({from:'2027-11-07T01:30'+offset,to:'2027-11-07T03:30',timezone:'America/New_York',mode:'busy'},response({busy:true}),ok({busy:true}),body=>assert.equal(body.from,from))
}
await invoke({from:'2027-03-14T01:30',to:'2027-03-14T03:30',timezone:'America/New_York',mode:'busy'},response({busy:false}),ok({busy:false}),body=>{
 assert.equal(body.from,'2027-03-14T06:30:00Z');assert.equal(body.to,'2027-03-14T07:30:00Z')
})
await invoke({from:'2027-01-02T00:00',to:'2027-01-09T00:00',timezone:'UTC',mode:'busy'},response({busy:false}),ok({busy:false}))
const fold={start:'2027-11-07T05:30:00.000Z',end:'2027-11-07T06:30:00.000Z'}
await invoke({from:'2027-11-07T00:00',to:'2027-11-07T03:30',timezone:'America/New_York',mode:'free'},response({free:[fold]}),ok({
 timezone:'America/New_York',free:[{start:'2027-11-07T01:30:00.000',end:'2027-11-07T01:30:00.000',startUtc:fold.start,endUtc:fold.end}]
}))
for(const bad of [
 {free:[{...interval,title:'hidden'}]},{free:[],hidden:1},{busy:false},
 {free:[{...interval,start:'2027-01-02T08:59:00.000Z'}]},
 {free:[{...interval,end:'2027-01-02T16:00:00.000Z'}]},
 {free:[{...interval,end:interval.start}]},{free:[interval,interval]},
 {free:[interval,{start:interval.end,end:'2027-01-02T11:00:00.000Z'}]},
 {free:[{...interval,start:'2027-02-30T09:00:00.000Z'}]}
])await invoke(args,response(bad),fail(503))
await invoke({...args,mode:'busy'},response({busy:false,hidden:1}),fail(503))
await invoke({...args,mode:'busy'},response({busy:'false'}),fail(503))
const list=await adapter().fetch(new Request('https://ph26-bridge.iveivs.chatgpt.site/mcp',{
 method:'POST',body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/list'})
}))
const tools=(await list.json()).result.tools
assert.deepEqual(tools.map(t=>t.name).sort(),['ph26_activity_change','ph26_activity_read','ph26_activity_stats','ph26_availability','ph26_change','ph26_create','ph26_finance_change','ph26_finance_purge','ph26_finance_read','ph26_finance_stats','ph26_finance_status','ph26_gtd_brief','ph26_gtd_change','ph26_gtd_change_v2','ph26_gtd_history_v2','ph26_gtd_read','ph26_gtd_read_v2','ph26_notes_change','ph26_notes_read','ph26_nutrition_change','ph26_nutrition_read','ph26_nutrition_stats','ph26_read','ph26_sleep_change','ph26_sleep_read','ph26_sleep_stats','ph26_task_interval'])
const tool=tools.find(t=>t.name==='ph26_availability')
assert.equal(tool.annotations.readOnlyHint,true)
assert.equal(tool.inputSchema.additionalProperties,false)
assert.deepEqual(tool.inputSchema.required,['from','to','timezone','mode'])
console.log('PH26 availability adapter: targeted checks passed; transport calls='+calls)
