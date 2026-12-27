import { z } from 'zod';
import { hashToken, randomToken } from '../../auth/sessionRepository';
import type { Bindings } from '../../types';

export const TEST_ORIGIN='https://127.0.0.1:8791';
export const scopeSchema=z.enum(['calendar.read','calendar.create','calendar.update','calendar.delete','calendar.restore']);
export type Scope=z.infer<typeof scopeSchema>;
export const scopesSchema=z.array(scopeSchema).min(1).max(5).refine(values=>new Set(values).size===values.length);
export const MAX_TTL_MS=7*86400000;
export const FRESH_LOGIN_MS=5*60000;
export interface IntegrationPrincipal {
  grantId:string;
  userId:string;
  environment:'test'|'personal';
  scopes:readonly Scope[];
  expiresAt:number;
  version:number;
}
export function localEnvironment(env:Bindings,url:string):boolean {
  // Stage 1A is not deployable to a public origin, even with AI_ENABLED=true.
  return env.AI_ENVIRONMENT==='test'&&env.APP_ORIGIN===TEST_ORIGIN&&new URL(url).origin===TEST_ORIGIN;
}
export function aiEnabled(env:Bindings,url:string):boolean {
  return localEnvironment(env,url)&&env.AI_ENABLED==='true';
}
export const grantIdSchema=z.uuid();
export function parseIntegrationToken(header:string|undefined){
  const m=header?.match(/^Bearer phai_test\.([0-9a-f-]{36})\.([A-Za-z0-9_-]{43})$/);
  if(!m||!grantIdSchema.safeParse(m[1]).success)return null;
  return {id:m[1],secret:m[2]};
}
export async function makeIntegrationToken(id:string){
  const secret=randomToken();
  return {token:'phai_test.'+id+'.'+secret,hash:await hashToken(secret)};
}
export async function matchesSecret(secret:string,expected:string|undefined){
  const actual=await hashToken(secret);
  const known=typeof expected==='string'&&/^[a-f0-9]{64}$/.test(expected);
  const encoder=new TextEncoder();
  // Workers supplies timingSafeEqual; a missing primitive must fail closed.
  const equal=crypto.subtle.timingSafeEqual(encoder.encode(actual),encoder.encode(known?expected:'0'.repeat(64)));
  return known&&equal;
}
export function hasScope(principal:IntegrationPrincipal,scope:Scope):boolean {
  return principal.scopes.includes(scope); // never infer another scope
}
