import { z } from 'zod';
import type { Session } from '../types';

const tokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
const rowSchema = z.object({ user_id: z.string().min(1), expires_at: z.number().int() });
export function readBearer(header: string | undefined): string | null {
  if (!header || !header.startsWith('Bearer ')) return null;
  const parsed = tokenSchema.safeParse(header.slice(7));
  return parsed.success ? parsed.data : null;
}
export async function hashToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}
export type SessionVerifier = (db: D1Database, token: string, now: number) => Promise<Session | null>;
export const verifySession: SessionVerifier = async (db, token, now) => {
  const hash = await hashToken(token);
  const row = await db.prepare(
    'SELECT user_id, expires_at FROM web_sessions WHERE token_hash = ? AND revoked_at IS NULL AND expires_at > ?'
  ).bind(hash, now).first();
  const result = rowSchema.safeParse(row);
  return result.success && result.data.expires_at > now ? { userId: result.data.user_id, expiresAt: result.data.expires_at } : null;
};
