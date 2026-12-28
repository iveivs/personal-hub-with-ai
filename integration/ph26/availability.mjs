const minute = /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d(?:[+-](?:[01]\d|2[0-3]):[0-5]\d)?$/
const iso = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/
const exact=(o,keys)=>o!==null&&typeof o==='object'&&!Array.isArray(o)&&
 Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k))
const utcMinute=ms=>Number.isFinite(ms)&&ms%60000===0&&
 new Date(ms).getUTCFullYear()>=1970&&new Date(ms).getUTCFullYear()<=2100
const fmt=timezone=>new Intl.DateTimeFormat('en-GB',{
 timeZone:timezone,calendar:'gregory',numberingSystem:'latn',hourCycle:'h23',
 year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit'
})
function wall(ms,formatter){
 const parts=Object.fromEntries(formatter.formatToParts(new Date(ms)).map(p=>[p.type,p.value]))
 return parts.year.padStart(4,'0')+'-'+parts.month+'-'+parts.day+'T'+parts.hour+':'+parts.minute+':'+parts.second
}
function instant(value,formatter){
 if(typeof value!=='string'||!minute.test(value))return null
 const local=value.slice(0,16)+':00', naive=Date.parse(local+'Z')
 if(!Number.isFinite(naive)||new Date(naive).toISOString().slice(0,19)!==local)return null
 if(value.length>16){
  const ms=Date.parse(local+value.slice(16))
  return utcMinute(ms)&&wall(ms,formatter)===local?ms:null
 }
 // Collect offsets on both sides of any transition near the requested wall time.
 // Verify each candidate by a round trip; neither gaps nor folds are guessed.
 const candidates=new Set()
 for(let delta=-48*3600000;delta<=48*3600000;delta+=30*60000){
  const probe=naive+delta
  const offset=Date.parse(wall(probe,formatter)+'Z')-probe
  const ms=naive-offset
  if(Number.isFinite(ms)&&wall(ms,formatter)===local)candidates.add(ms)
 }
 if(candidates.size!==1)return null
 const [ms]=candidates
 return utcMinute(ms)?ms:null
}
export function availabilityInput(a){
 if(!exact(a,['from','to','timezone','mode'])||
  typeof a.timezone!=='string'||!/^[A-Za-z][A-Za-z0-9_+/-]{0,99}$/.test(a.timezone)||
  !['busy','free'].includes(a.mode))return null
 try{
  const formatter=fmt(a.timezone),from=instant(a.from,formatter),to=instant(a.to,formatter)
  if(from===null||to===null||from>=to||to-from>7*86400000)return null
  return {from:new Date(from).toISOString().replace('.000Z','Z'),
   to:new Date(to).toISOString().replace('.000Z','Z'),timezone:a.timezone,mode:a.mode}
 }catch{return null}
}
function strictInstant(s){
 if(typeof s!=='string'||!iso.test(s))return NaN
 const ms=Date.parse(s)
 return Number.isFinite(ms)&&new Date(ms).toISOString()===s?ms:NaN
}
export function availabilityOutput(data,input){
 if(input.mode==='busy')return exact(data,['busy'])&&typeof data.busy==='boolean'?{busy:data.busy}:null
 if(!exact(data,['free'])||!Array.isArray(data.free))return null
 const from=Date.parse(input.from),to=Date.parse(input.to),formatter=fmt(input.timezone)
 let previous=null
 const free=[]
 for(const interval of data.free){
  if(!exact(interval,['start','end']))return null
  const start=strictInstant(interval.start),end=strictInstant(interval.end)
  if(!Number.isFinite(start)||!Number.isFinite(end)||start<from||end>to||start>=end||
   (previous!==null&&start<=previous))return null
  previous=end
  // Local wall times plus exact UTC instants preserve ambiguity/precision at DST boundaries.
  const local=(ms,s)=>wall(ms,formatter)+s.slice(19,23)
  free.push({start:local(start,interval.start),end:local(end,interval.end),
   startUtc:interval.start,endUtc:interval.end})
 }
 return {timezone:input.timezone,free}
}
