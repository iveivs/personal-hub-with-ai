import { createMiddleware } from 'hono/factory';
import type { Env } from '../types';
import { readBearer, verifySession, type SessionVerifier } from './sessionRepository';

export function requireSession(verify: SessionVerifier = verifySession, clock = Date.now) {
  return createMiddleware<Env>(async (c, next) => {
    c.header('Cache-Control', 'no-store');
    const token = readBearer(c.req.header('Authorization'));
    if (!token) return c.json({ error: 'unauthorized' }, 401);
    const now = clock();
    try {
      const session = await verify(c.env.DB, token, now);
      if (!session || session.expiresAt <= now) return c.json({ error: 'unauthorized' }, 401);
      c.set('session', session);
    } catch {
      return c.json({ error: 'unavailable' }, 503);
    }
    await next();
  });
}
