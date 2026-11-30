import { Hono } from 'hono';
import type { Context } from 'hono';
import type { Env } from '../types';
import { createLoginState, encodeLoginState, decodeLoginState, authorizeUrl, exchangeIdentity, IdentityExchangeError, GITHUB_ISSUER, type OAuthConfig, type ExchangeIdentity } from '../auth/githubOAuth';
import { trustedOrigin, writeOAuthCookie, readOAuthCookie, clearOAuthCookie, writeSessionCookie, readSessionCookie, clearSessionCookie } from '../auth/browserSession';
import { resolveIdentity, issueSession, revokeSession } from '../auth/sessionRepository';
import { requireSession } from '../auth/requireSession';
import type { SessionVerifier } from '../auth/sessionRepository';

function config(c:Context<Env>):OAuthConfig|null {
  const origin=trustedOrigin(c), clientId=c.env.GITHUB_CLIENT_ID, clientSecret=c.env.GITHUB_CLIENT_SECRET;
  return origin&&clientId&&clientSecret?{origin,clientId,clientSecret}:null;
}
export function authRoutes(options:{exchange?:ExchangeIdentity;clock?:()=>number;verify?:SessionVerifier}={}){
 const routes=new Hono<Env>(), clock=options.clock??Date.now, exchange=options.exchange??exchangeIdentity;
 routes.use('*',async(c,next)=>{c.header('Referrer-Policy','no-referrer');await next();});
 routes.get('/github',async c=>{
   const settings=config(c);if(!settings)return c.json({error:'login_not_configured'},503);
   const login=createLoginState();writeOAuthCookie(c,encodeLoginState(login,clock()));
   return c.redirect(await authorizeUrl(settings,login),302);
 });
 routes.get('/github/callback',async c=>{
   const settings=config(c);if(!settings)return c.json({error:'login_not_configured'},503);
   const login=decodeLoginState(readOAuthCookie(c),c.req.query('state'),clock());
   clearOAuthCookie(c);
   const code=c.req.query('code');
   if(!login||!code||code.length>512||c.req.query('error'))return c.json({error:'invalid_login'},400);
   let stage='identity_exchange';
   try {
     const subject=await exchange(settings,code,login.verifier);
     stage='identity_lookup';
     const userId=await resolveIdentity(c.env.DB,GITHUB_ISSUER,subject);
     if(!userId)return c.json({error:'account_not_allowed'},403);
     stage='session_creation';
     const now=clock();
     const old=readSessionCookie(c);
     if(old)await revokeSession(c.env.DB,old,userId,now);
     const session=await issueSession(c.env.DB,userId,now);
     writeSessionCookie(c,session.token,Math.floor((session.expiresAt-now)/1000));
     return c.redirect('/app/',303);
   }catch(error){return c.json({error:'login_failed',stage:error instanceof IdentityExchangeError?error.stage:stage},503);}
 });
 routes.post('/logout',requireSession(options.verify,clock),async c=>{
   const token=readSessionCookie(c);
   if(!token)return c.json({error:'unauthorized'},401);
   await revokeSession(c.env.DB,token,c.get('session').userId,clock());
   clearSessionCookie(c);
   return c.json({authenticated:false});
 });
 return routes;
}
