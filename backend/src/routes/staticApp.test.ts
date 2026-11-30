import {describe,it,expect,vi} from 'vitest';
import {createApp} from '../app';
const origin='https://test.example';
describe('Worker app shell routing',()=>{
 it('serves static shell only from /app and keeps protected API isolated',async()=>{
  const fetch=vi.fn(async()=>new Response('<html>Shell</html>',{headers:{'Content-Type':'text/html'}}));
  const env={DB:{} as D1Database,ASSETS:{fetch} as unknown as Fetcher,APP_ORIGIN:origin};
  const app=createApp();
  const redirect=await app.request(origin+'/app',{},env);
  expect(redirect.status).toBe(308);expect(redirect.headers.get('Location')).toBe('/app/');
  const page=await app.request(origin+'/app/',{},env);
  expect(page.status).toBe(200);expect(await page.text()).toContain('Shell');
  expect(page.headers.get('Cache-Control')).toBe('no-store');
  expect(page.headers.get('Content-Security-Policy')).toContain("worker-src 'none'");
  expect((await app.request(origin+'/api/v1/tasks',{},env)).status).toBe(401);
  expect((await app.request(origin+'/api/v1/unknown',{},env)).status).toBe(401);
  expect((await app.request(origin+'/unknown',{},env)).status).toBe(404);
  expect(fetch).toHaveBeenCalledTimes(1);
 });
 it('does not expose app before assets are configured',async()=>{
  const env={DB:{} as D1Database};
  const app=createApp();
  expect((await app.request(origin+'/app',{},env)).status).toBe(404);
  expect((await app.request(origin+'/app/',{},env)).status).toBe(404);
 });
});
