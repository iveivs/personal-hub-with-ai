import { describe, expect, it, vi } from 'vitest';
import { createApp } from './app';
import { hashToken, readBearer, verifySession } from './auth/sessionRepository';

const token = 'A'.repeat(43); // synthetic, never provisioned
const origin='https://test.example';
const env = { DB: {} as D1Database, APP_ORIGIN:origin };
const cookie='__Host-ph_session='+token;
describe('API authorization', () => {
  it('rejects missing and malformed tokens without calling repository', async () => {
    const verify = vi.fn(async () => null);
    const app = createApp({verify});
    for (const header of [undefined, 'Bearer short', 'Basic '+token, 'Bearer '+token+' extra']) {
      const response = await app.request(origin+'/api/v1/session', {headers:header?{Authorization:header}:{}}, env);
      expect(response.status).toBe(401);
      expect(response.headers.get('Cache-Control')).toBe('no-store');
    }
    expect(verify).not.toHaveBeenCalled();
  });
  it('accepts only a valid session and ignores client-supplied identity', async () => {
    const verify = vi.fn(async () => ({userId:'synthetic-owner',expiresAt:200}));
    const app = createApp({verify,clock:()=>100});
    const response = await app.request(origin+'/api/v1/session?userId=other',{headers:{Cookie:cookie,'X-User-Id':'other'}},env);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({authenticated:true,expiresAt:200});
    expect(verify).toHaveBeenCalledWith(env.DB,token,100);
  });
  it('rejects missing/revoked/expired sessions and fails closed on database error', async () => {
    const verify = vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce({userId:'test',expiresAt:100}).mockRejectedValueOnce(new Error('private error'));
    const app=createApp({verify,clock:()=>100});
    for(const status of [401,401,503]){
      const response=await app.request(origin+'/api/v1/session',{headers:{Cookie:cookie}},env);
      expect(response.status).toBe(status);
      expect(await response.text()).not.toContain('private error');
    }
  });
  it('keeps health public and no unknown personal data routes exposed',async()=>{
    const db={prepare:vi.fn(()=>({first:async()=>({connected:1})}))} as unknown as D1Database;
    const app=createApp();
    for(const path of ['/','/health'])expect((await app.request(path,{}, {DB:db})).status).toBe(200);
    expect((await app.request('/api/v1/tasks',{}, {DB:db})).status).toBe(401);
  });
  it('hashes token and binds expiry to session query',async()=>{
    const bind=vi.fn(()=>({first:async()=>({user_id:'test',expires_at:200})}));
    const prepare=vi.fn((_sql: string)=>({bind}));
    const db={prepare} as unknown as D1Database;
    expect(readBearer('Bearer '+token)).toBe(token);
    const hash=await hashToken(token);
    expect(hash).toMatch(/^[a-f0-9]{64}$/);
    expect(await verifySession(db,token,100)).toEqual({userId:'test',expiresAt:200});
    expect(bind).toHaveBeenCalledWith(hash,100);
    expect(prepare.mock.calls[0]?.[0]).toContain('revoked_at IS NULL');
  });
});
