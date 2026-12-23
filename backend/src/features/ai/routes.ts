import { calendarRoutes } from './calendarRoutes';
import { Hono,type Context } from 'hono';
import { createMiddleware } from 'hono/factory';
import { z } from 'zod';
import type { Env } from '../../types';
import { requireSession } from '../../auth/requireSession';
import { readSessionCookie, trustedOrigin } from '../../auth/browserSession';
import { hashToken,type SessionVerifier } from '../../auth/sessionRepository';
import { readJson } from '../../shared/http';
import { GrantRepository } from './grants';
import { aiEnabled, localEnvironment, parseIntegrationToken, hasScope, scopeSchema, scopesSchema, grantIdSchema, MAX_TTL_MS } from './security';

const issueSchema=z.object({label:z.string().trim().min(1).max(80),scopes:scopesSchema,ttlSeconds:z.number().int().min(1).max(MAX_TTL_MS/1000),confirm:z.literal(true)}).strict();
const reduceSchema=z.object({scopes:scopesSchema,version:z.number().int().nonnegative()}).strict();
const listSchema=z.object({after:grantIdSchema.optional()}).strict();
const auditSchema=z.object({before:z.coerce.number().int().positive().max(Number.MAX_SAFE_INTEGER).optional()}).strict();
const unavailable=(c:Context<Env>)=>c.json({error:'unavailable'},503);
const unauthorized=(c:Context<Env>)=>c.json({error:'unauthorized'},401);
const forbidden=(c:Context<Env>)=>c.json({error:'forbidden'},403);
const notFound=(c:Context<Env>)=>c.json({error:'not_found'},404);
const invalid=(c:Context<Env>)=>c.json({error:'invalid_request'},400);
const repo=(c:Context<Env>)=>new GrantRepository(c.env.DB);
async function noInput(c:Context<Env>){
  if(new URL(c.req.url).search)return false;
  const body=c.req.raw.body;
  if(!body)return true;
  // HTTP runtimes may expose an empty POST as a zero-byte stream.
  const reader=body.getReader();
  try{
    while(true){
      const {done,value}=await reader.read();
      if(done)return true;
      if(value.byteLength){await reader.cancel();return false;}
    }
  }catch{return false;}finally{reader.releaseLock();}
}

export function requireIntegration(clock=Date.now,enabled=aiEnabled){
  return createMiddleware<Env>(async(c,next)=>{
    if(!enabled(c.env,c.req.url))return unavailable(c);
    // Browser credentials never participate in authorization here, including mixed requests.
    if(c.req.header('Cookie')!==undefined)return unauthorized(c);
    const token=parseIntegrationToken(c.req.header('Authorization'));
    if(!token)return unauthorized(c);
    try {
      const p=await repo(c).authenticate(token.id,token.secret,clock());
      if(!p)return unauthorized(c);
      c.set('integration',p);
      await next();
    }catch{return unavailable(c);}
  });
}

export function aiRoutes(clock=Date.now,enabled=aiEnabled){
  const app=new Hono<Env>();
  app.use('*',requireIntegration(clock,enabled));
  // Synthetic probes only; the fixed operation chooses the required scope,
  // never reads or writes real calendar records and reveals no owner metadata.
  for(const scope of scopeSchema.options)app.get('/probe/'+scope,async c=>{
    if(!await noInput(c))return invalid(c);
    const p=c.get('integration'),r=repo(c),now=clock();
    if(!hasScope(p,scope)){
      await r.denied(p,scope,'scope_denied',now);
      return forbidden(c);
    }
    const result=await r.probe(p,scope,now);
    if(result==='unauthorized')return unauthorized(c);
    if(result==='quota')return c.json({error:'rate_limited'},429);
    return c.json({ok:true});
  });
  calendarRoutes(app,clock);
  // No unmatched method or path can fall through to the browser API.
  app.all('*',notFound);
  app.onError((_e,c)=>unavailable(c));
  return app;
}

export function integrationManagementRoutes(verify?:SessionVerifier,clock=Date.now,environment=localEnvironment,enabled=aiEnabled,deadline=Infinity){
  const app=new Hono<Env>();
  app.use('*',async(c,next)=>{
    if(!environment(c.env,c.req.url))return unavailable(c);
    if(c.req.header('Authorization')!==undefined)return unauthorized(c);
    // Safe GET reads may omit Origin; reject a supplied foreign origin too.
    const origin=c.req.header('Origin');
    if(origin!==undefined&&origin!==trustedOrigin(c))return forbidden(c);
    await next();
  });
  app.use('*',requireSession(verify,clock));
  const owner=(c:Context<Env>)=>c.get('session').userId;
  async function sessionHash(c:Context<Env>){
    const token=readSessionCookie(c);
    if(!token)throw new Error('missing_session');
    return hashToken(token);
  }
  app.get('/grants',async c=>{
    const params=listSchema.safeParse(c.req.query());if(!params.success)return invalid(c);
    return c.json(await repo(c).list(owner(c),params.data.after??'',clock()));
  });
  app.post('/grants',async c=>{
    if(!enabled(c.env,c.req.url))return unavailable(c);
    if(new URL(c.req.url).search)return invalid(c);
    const data=issueSchema.safeParse(await readJson(c,16384));if(!data.success)return invalid(c);
    const hash=await sessionHash(c),now=clock();
    const issued=await repo(c).issue(owner(c),hash,data.data.label,data.data.scopes,Math.min(deadline,now+data.data.ttlSeconds*1000),now);
    return issued?c.json(issued,201):c.json({error:'fresh_login_required'},403);
  });
  app.patch('/grants/:id',async c=>{
    if(new URL(c.req.url).search)return invalid(c);
    const id=grantIdSchema.safeParse(c.req.param('id')),data=reduceSchema.safeParse(await readJson(c,16384));
    if(!id.success||!data.success)return invalid(c);
    const r=repo(c),g=await r.get(owner(c),id.data);
    if(!g)return notFound(c);
    const now=clock();
    if(g.version!==data.data.version||g.revoked_at!==null||g.expires_at<=now)return c.json({error:'conflict'},409);
    const next=data.data.scopes;
    // Only strict reduction. Any extension must issue a new credential after fresh login.
    if(next.length>=g.scopes.length||next.some(scope=>!g.scopes.includes(scope)))return forbidden(c);
    const hash=await sessionHash(c);
    const reduced=await r.reduce(owner(c),hash,g,next,clock());
    return reduced?c.json(reduced):c.json({error:'conflict'},409);
  });
  app.post('/grants/:id/revoke',async c=>{
    if(!await noInput(c))return invalid(c);
    const id=grantIdSchema.safeParse(c.req.param('id'));if(!id.success)return invalid(c);
    const r=repo(c),user=owner(c),hash=await sessionHash(c);
    if(!await r.get(user,id.data))return notFound(c);
    await r.revoke(user,hash,id.data,clock());
    const g=await r.get(user,id.data);
    if(!g||g.revoked_at===null||!await r.sessionActive(user,hash,clock()))return unauthorized(c);
    return c.json({revoked:true});
  });
  app.post('/revoke-all',async c=>{
    if(!await noInput(c))return invalid(c);
    const r=repo(c),user=owner(c),hash=await sessionHash(c);
    const count=await r.revoke(user,hash,null,clock());
    if(!await r.sessionActive(user,hash,clock()))return unauthorized(c);
    return c.json({revoked:count});
  });
  app.get('/audit',async c=>{
    const params=auditSchema.safeParse(c.req.query());if(!params.success)return invalid(c);
    return c.json(await repo(c).audit(owner(c),params.data.before??Number.MAX_SAFE_INTEGER));
  });
  app.all('*',notFound);
  app.onError((_e,c)=>unavailable(c));
  return app;
}
