// Synthetic boundary test. No network or platform credentials.
import assert from 'node:assert/strict'
import {randomBytes,randomUUID} from 'node:crypto'
const owner='synthetic-A', other='synthetic-B'
const key='oai-authenticated-user-id'
const token='phai_test.'+randomUUID()+'.'+randomBytes(32).toString('base64url')
const config={owner,token,environment:'test'}
const path='/api/v1/ai/probe/calendar.read'
const origin='https://mock.invalid'
let sent=0
// trusted is a separate platform premise, never sourced from headers or args.
function prepare(trusted,headers,args,env){
 if(trusted!==true || env.environment!=='test' || !env.owner || !env.token) return null
 if(!args || Object.getPrototypeOf(args)!==Object.prototype || Object.keys(args).length) return null
 if(headers.get(key)!==env.owner || env.owner.includes(',')) return null
 if(['x-owner-id','x-user-id','authorization','cookie'].some(k=>headers.has(k)))return null
 return new Request(origin+path,{headers:{authorization:'Bearer '+env.token},redirect:'error'})
}
function mock(req,grant){
 sent++
 assert.equal(req.url,origin+path)
 assert.equal(req.method,'GET')
 assert.deepEqual([...req.headers.keys()],['authorization'])
 const auth=req.headers.get('authorization')
 if(!/^Bearer phai_test\.[0-9a-f-]{36}\.[A-Za-z0-9_-]{43}$/.test(auth) ||
    auth!=='Bearer '+token || grant.environment!=='test'||grant.revoked||grant.expires<=Date.now())return 401
 return grant.scopes.includes('calendar.read')?200:403
}
const valid={[key]:owner}
const deny=[
 [true,{}],[true,{[key]:other}],[true,{[key]:owner+'-suffix'}],
 [true,[[key,owner],[key,other]]],[false,valid],[undefined,valid],
 [true,valid,{ownerId:owner}],[true,valid,{headers:valid}],
 [true,{...valid,'x-owner-id':other}],[true,{...valid,'x-user-id':owner}],
 [true,valid,{}, {...config,token:''}],[true,valid,{}, {...config,owner:''}],
 [true,valid,{}, {...config,environment:'other'}]
]
for(const [trusted,h,args={},env=config] of deny)
 assert.equal(prepare(trusted,new Headers(h),args,env),null)
assert.equal(sent,0)
const grant={environment:'test',expires:Date.now()+60000,scopes:['calendar.read']}
for(const [changes,status] of [[{},200],[{scopes:['calendar.create']},403],
 [{revoked:true},401],[{expires:0},401],[{environment:'other'},401]]){
 const req=prepare(true,new Headers(valid),{},config)
 assert.equal(mock(req,{...grant,...changes}),status)
}
// A forged exact value is indistinguishable if the platform premise is false.
assert.ok(prepare(true,new Headers({[key]:owner}),{},config))
console.log('PASS',deny.length,'preflight denials,',sent,'mock decisions; upstream provenance unresolved')
