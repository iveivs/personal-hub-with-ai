import { z } from 'zod';
import { randomToken, parseSessionToken } from './sessionRepository';

export const GITHUB_ISSUER = 'https://github.com';
export const CALLBACK_PATH = '/auth/github/callback';
export interface OAuthConfig { clientId: string; clientSecret: string; origin: string }
export interface LoginState { state: string; verifier: string }
export function createLoginState(): LoginState { return { state:randomToken(), verifier:randomToken() }; }
export function encodeLoginState(value: LoginState, now:number): string {return [value.state,value.verifier,now].join('.');}
export function decodeLoginState(raw:string|undefined, state:string|undefined, now:number): LoginState|null {
  if(!raw||!state)return null;
  const parts=raw.split('.');
  if(parts.length!==3)return null;
  const stored=parseSessionToken(parts[0]), verifier=parseSessionToken(parts[1]);
  const issued=Number(parts[2]);
  if(!stored||!verifier||stored!==state||!Number.isSafeInteger(issued)||issued>now||now-issued>600000)return null;
  return {state:stored,verifier};
}
async function pkce(verifier:string):Promise<string> {
  const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier)));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
}
export async function authorizeUrl(config:OAuthConfig, login:LoginState):Promise<string>{
  const url=new URL('https://github.com/login/oauth/authorize');
  url.search=new URLSearchParams({client_id:config.clientId,redirect_uri:config.origin+CALLBACK_PATH,scope:'read:user',state:login.state,code_challenge:await pkce(login.verifier),code_challenge_method:'S256'}).toString();
  return url.href;
}
const tokenResponse=z.object({access_token:z.string().min(1),token_type:z.string(),scope:z.string()});
const userResponse=z.object({id:z.number().int().positive().safe()});
export type ExchangeIdentity=(config:OAuthConfig,code:string,verifier:string)=>Promise<string>;
export type IdentityFailureStage='token_exchange'|'token_response'|'token_scope'|'identity_request'|'token_revocation';
export class IdentityExchangeError extends Error {
 constructor(readonly stage:IdentityFailureStage, message:string=stage){super(message);}
}
// Call the global fetch with its receiver intact in workerd. Never log upstream
// response bodies, authorization codes, tokens or exception messages.
// Workers supports manual redirects without a compatibility flag. All three
// responses below must pass status checks; never follow credential-bearing redirects.
export function createIdentityExchange(fetcher:typeof fetch=(input,init)=>globalThis.fetch(input,init)):ExchangeIdentity {
 return async(config,code,verifier)=>{
  let stage:IdentityFailureStage='token_exchange';
  try {
   const response=await fetcher('https://github.com/login/oauth/access_token',{method:'POST',redirect:'manual',signal:AbortSignal.timeout(10000),headers:{Accept:'application/json','Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:config.clientId,client_secret:config.clientSecret,code,code_verifier:verifier,redirect_uri:config.origin+CALLBACK_PATH})});
   if(!response.ok)throw new IdentityExchangeError(stage,'Identity exchange failed');
   stage='token_response';
   const body:unknown=await response.json();
   const accessToken=z.object({access_token:z.string().min(1)}).parse(body).access_token;
   try {
    stage='token_scope';
    const token=tokenResponse.parse(body);
    if(token.token_type.toLowerCase()!=='bearer'||token.scope.split(',').map(s=>s.trim()).some(s=>s!==''&&s!=='read:user'))throw new IdentityExchangeError(stage,'Unexpected permissions');
    stage='identity_request';
    const user=await fetcher('https://api.github.com/user',{redirect:'manual',signal:AbortSignal.timeout(10000),headers:{Accept:'application/vnd.github+json',Authorization:'Bearer '+accessToken,'User-Agent':'PersonalHub OAuth'}});
    if(!user.ok)throw new IdentityExchangeError(stage,'Identity request failed');
    return String(userResponse.parse(await user.json()).id);
   }catch(error){
    if(error instanceof IdentityExchangeError)throw error;
    throw new IdentityExchangeError(stage);
   }finally{
    try {
     const revoked=await fetcher('https://api.github.com/applications/'+encodeURIComponent(config.clientId)+'/token',{
      method:'DELETE',redirect:'manual',signal:AbortSignal.timeout(10000),
      headers:{Accept:'application/vnd.github+json','Content-Type':'application/json',Authorization:'Basic '+btoa(config.clientId+':'+config.clientSecret),'User-Agent':'PersonalHub OAuth'},
      body:JSON.stringify({access_token:accessToken})
     });
     if(revoked.status!==204)throw new Error('Revocation not confirmed');
    }catch{throw new IdentityExchangeError('token_revocation','Provider token revocation failed');}
   }
  }catch(error){
   if(error instanceof IdentityExchangeError)throw error;
   throw new IdentityExchangeError(stage);
  }
 };
}
export const exchangeIdentity=createIdentityExchange();
