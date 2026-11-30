import { describe,it,expect,vi } from 'vitest';
import { createApp } from '../app';
import { createLoginState, encodeLoginState, decodeLoginState, authorizeUrl, IdentityExchangeError } from './githubOAuth';
const origin='https://test.example';
const settings={origin,clientId:'synthetic-id',clientSecret:'synthetic-secret'};
const now=1000000;
const config={APP_ORIGIN:origin,GITHUB_CLIENT_ID:settings.clientId,GITHUB_CLIENT_SECRET:settings.clientSecret};
function database(userId:string|null){
 const writes:unknown[][]=[];
 const db={prepare:vi.fn((sql:string)=>({bind:(...args:unknown[])=>({
 first:async()=>sql.includes('user_identities')?(userId?{user_id:userId}:null):null,
 run:async()=>{writes.push(args);return {success:true};}
 })}))} as unknown as D1Database;
 return {db,writes};
}
describe('browser OAuth boundary',()=>{
 it('generates state and S256 challenge, rejects expired or mismatched state',async()=>{
   const state=createLoginState(),raw=encodeLoginState(state,now);
   expect(state.state).not.toBe(state.verifier);
   expect(decodeLoginState(raw,state.state,now+1)).toEqual(state);
   expect(decodeLoginState(raw,'wrong',now)).toBeNull();
   expect(decodeLoginState(raw,state.state,now+600001)).toBeNull();
   const url=new URL(await authorizeUrl(settings,state));
   expect(url.origin).toBe('https://github.com');
   expect(url.searchParams.get('scope')).toBe('read:user');
   expect(url.searchParams.get('code_challenge_method')).toBe('S256');
   expect(url.searchParams.get('code_challenge')).not.toBe(state.verifier);
   expect(url.href).not.toContain(settings.clientSecret);
 });
 it('fails closed until configured and rejects other origins',async()=>{
   const {db}=database(null),app=createApp();
   expect((await app.request(origin+'/auth/github',{}, {DB:db})).status).toBe(503);
   expect((await app.request('https://other.example/auth/github',{}, {DB:db,...config})).status).toBe(503);
 });
 it('only issues hashed sessions for mapped identities',async()=>{
   const state=createLoginState(),cookie='__Host-ph_oauth='+encodeLoginState(state,now);
   const exchange=vi.fn(async()=> '123');
   for(const userId of [null,'synthetic-owner']){
     const {db,writes}=database(userId);
     const app=createApp({exchange,clock:()=>now});
     const response=await app.request(origin+'/auth/github/callback?code=synthetic&state='+state.state,{headers:{Cookie:cookie}}, {DB:db,...config});
     expect(response.status).toBe(userId?303:403);
     if(userId){
       expect(response.headers.get('Location')).toBe('/app/');
       const header=response.headers.get('Set-Cookie')??'';
       expect(header).toContain('__Host-ph_session=');
       expect(header).toContain('HttpOnly');
       expect(header).toContain('Secure');
       expect(writes[0][0]).toMatch(/^[a-f0-9]{64}$/);
       expect(writes[0][1]).toBe(userId);
     }else expect(writes).toEqual([]);
   }
   expect(exchange).toHaveBeenCalledWith(settings,'synthetic',state.verifier);
 });
 it('rejects invalid callback before exchange',async()=>{
   const {db}=database(null),exchange=vi.fn(async()=> '123'),app=createApp({exchange,clock:()=>now});
   expect((await app.request(origin+'/auth/github/callback?code=x&state=y',{}, {DB:db,...config})).status).toBe(400);
   expect(exchange).not.toHaveBeenCalled();
 });
 it('rejects cross-origin logout and revokes valid same-origin session',async()=>{
   const {db,writes}=database(null);
   const app=createApp({clock:()=>now,verify:async()=>({userId:'synthetic-owner',expiresAt:now+1})});
   const cookie='__Host-ph_session='+'A'.repeat(43);
   for(const source of [undefined,'https://other.example',origin]){
     const response=await app.request(origin+'/auth/logout',{method:'POST',headers:{Cookie:cookie,...(source?{Origin:source}:{})}}, {DB:db,...config});
     expect(response.status).toBe(source===origin?200:403);
     if(source===origin)expect(response.headers.get('Set-Cookie')).toContain('Max-Age=0');
   }
   expect(writes).toHaveLength(1);
   expect(writes[0][2]).toBe('synthetic-owner');
 });
 it('returns only a safe failure stage, never provider messages or a session',async()=>{
   const state=createLoginState(),cookie='__Host-ph_oauth='+encodeLoginState(state,now);
   const {db,writes}=database('synthetic-owner');
   const app=createApp({exchange:async()=>{throw new IdentityExchangeError('token_revocation','sensitive-example');},clock:()=>now});
   const response=await app.request(origin+'/auth/github/callback?code=synthetic&state='+state.state,{headers:{Cookie:cookie}},{DB:db,...config});
   expect(response.status).toBe(503);
   expect(await response.json()).toEqual({error:'login_failed',stage:'token_revocation'});
   expect(writes).toEqual([]);
   expect(response.headers.get('Set-Cookie')).not.toContain('__Host-ph_session=');
 });
});
