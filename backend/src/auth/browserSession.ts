import { getCookie, setCookie } from 'hono/cookie';
import type { Context } from 'hono';
import type { Env } from '../types';
import { parseSessionToken } from './sessionRepository';

export const SESSION_COOKIE = '__Host-ph_session';
export const OAUTH_COOKIE = '__Host-ph_oauth';
const options = { path: '/', secure: true, httpOnly: true, sameSite: 'Lax' as const };
export function readSessionCookie(c: Context<Env>) { return parseSessionToken(getCookie(c, SESSION_COOKIE)); }
export function writeSessionCookie(c: Context<Env>, token: string, maxAge: number) { setCookie(c, SESSION_COOKIE, token, {...options,maxAge}); }
export function clearSessionCookie(c: Context<Env>) { writeSessionCookie(c,'',0); }
export function writeOAuthCookie(c: Context<Env>, value: string) { setCookie(c,OAUTH_COOKIE,value,{...options,maxAge:600}); }
export function clearOAuthCookie(c: Context<Env>) { setCookie(c,OAUTH_COOKIE,'',{...options,maxAge:0}); }
export function readOAuthCookie(c: Context<Env>) { return getCookie(c,OAUTH_COOKIE); }
export function trustedOrigin(c: Context<Env>): string | null {
  try {
    const configured = c.env.APP_ORIGIN;
    if (!configured) return null;
    const url = new URL(configured);
    return url.protocol === 'https:' && configured === url.origin && new URL(c.req.url).origin === configured ? configured : null;
  } catch { return null; }
}
