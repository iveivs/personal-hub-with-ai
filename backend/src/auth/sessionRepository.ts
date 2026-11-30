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

export function parseSessionToken(value: string | undefined): string | null {
  const parsed = tokenSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}
export function randomToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export async function issueSession(db: D1Database, userId: string, now: number) {
  const token = randomToken();
  const expiresAt = now + 30 * 86400000;
  await db.prepare('INSERT INTO web_sessions(token_hash,user_id,created_at,expires_at) VALUES (?,?,?,?)')
    .bind(await hashToken(token), userId, now, expiresAt).run();
  return { token, expiresAt };
}
export async function revokeSession(db: D1Database, token: string, userId: string, now: number) {
  await db.prepare('UPDATE web_sessions SET revoked_at=? WHERE token_hash=? AND user_id=? AND revoked_at IS NULL')
    .bind(now, await hashToken(token), userId).run();
}
export async function resolveIdentity(db: D1Database, issuer: string, subject: string): Promise<string | null> {
  const row = await db.prepare('SELECT user_id FROM user_identities WHERE issuer=? AND subject=?').bind(issuer,subject).first<{user_id:string}>();
  return row?.user_id ?? null;
}
