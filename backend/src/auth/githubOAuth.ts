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
export const exchangeIdentity:ExchangeIdentity=async(config,code,verifier)=>{
  const response=await fetch('https://github.com/login/oauth/access_token',{method:'POST',redirect:'error',headers:{Accept:'application/json','Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:config.clientId,client_secret:config.clientSecret,code,code_verifier:verifier,redirect_uri:config.origin+CALLBACK_PATH})});
  if(!response.ok)throw new Error('Identity exchange failed');
  const token=tokenResponse.parse(await response.json());
  if(token.token_type.toLowerCase()!=='bearer'||token.scope.split(',').map(s=>s.trim()).some(s=>s!==''&&s!=='read:user'))throw new Error('Unexpected permissions');
  const user=await fetch('https://api.github.com/user',{redirect:'error',headers:{Accept:'application/vnd.github+json',Authorization:'Bearer '+token.access_token,'User-Agent':'PersonalHub OAuth'}});
  if(!user.ok)throw new Error('Identity request failed');
  return String(userResponse.parse(await user.json()).id);
};
