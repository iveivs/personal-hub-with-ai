import { Hono } from 'hono';
import type { Env } from '../types';
export const health = new Hono<Env>();
health.get('/', async c => {
  c.header('Cache-Control', 'no-store');
  try {
    const row = await c.env.DB.prepare('SELECT 1 AS connected').first<{connected:number}>();
    if (row?.connected !== 1) throw new Error('Database unavailable');
    return c.json({ service: 'personal-hub-api', status: 'ok', database: 'connected' });
  } catch {
    return c.json({status:'error', database:'disconnected'}, 500);
  }
});
