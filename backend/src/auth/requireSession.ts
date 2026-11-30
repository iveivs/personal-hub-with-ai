import { createMiddleware } from 'hono/factory';
import type { Env } from '../types';
import { verifySession, type SessionVerifier } from './sessionRepository';
import { readSessionCookie, trustedOrigin } from './browserSession';
export function requireSession(verify: SessionVerifier = verifySession, clock = Date.now) {
  return createMiddleware<Env>(async (c, next) => {
    c.header('Cache-Control', 'no-store');
    const token = readSessionCookie(c);
    if (!token || !trustedOrigin(c)) return c.json({ error: 'unauthorized' }, 401);
    if (!['GET','HEAD','OPTIONS'].includes(c.req.method) && c.req.header('Origin') !== trustedOrigin(c)) return c.json({error:'forbidden'},403);
    const now = clock();
    try {
      const session = await verify(c.env.DB, token, now);
      if (!session || session.expiresAt <= now) return c.json({ error: 'unauthorized' }, 401);
      c.set('session', session);
    } catch { return c.json({ error: 'unavailable' }, 503); }
    await next();
  });
}
