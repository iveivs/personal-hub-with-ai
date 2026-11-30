import {describe,it,expect,vi} from 'vitest';
import {createIdentityExchange} from './githubOAuth';
const config={origin:'https://test.example',clientId:'synthetic-id',clientSecret:'synthetic-secret'};
const token='synthetic-provider-token';
const json=(value:unknown)=>new Response(JSON.stringify(value),{status:200});
describe('GitHub identity exchange',()=>{
 it('exchanges PKCE code, reads identity, and revokes only the temporary token',async()=>{
  const mock=vi.fn<typeof fetch>().mockResolvedValueOnce(json({access_token:token,scope:'read:user',token_type:'bearer'})).mockResolvedValueOnce(json({id:123})).mockResolvedValueOnce(new Response(null,{status:204}));
  expect(await createIdentityExchange(mock)(config,'synthetic-code','synthetic-verifier')).toBe('123');
  expect(mock.mock.calls[0][1]?.body?.toString()).toContain('code_verifier=synthetic-verifier');
  expect(mock.mock.calls[2][0]).toBe('https://api.github.com/applications/synthetic-id/token');
  expect(mock.mock.calls[2][1]).toMatchObject({method:'DELETE',redirect:'error',body:JSON.stringify({access_token:token})});
 });
 it('revokes an unexpected scope without reading the account',async()=>{
  const mock=vi.fn<typeof fetch>().mockResolvedValueOnce(json({access_token:token,scope:'repo',token_type:'bearer'})).mockResolvedValueOnce(new Response(null,{status:204}));
  await expect(createIdentityExchange(mock)(config,'code','verifier')).rejects.toThrow('Unexpected permissions');
  expect(mock).toHaveBeenCalledTimes(2);expect(mock.mock.calls[1][0]).toContain('/token');
 });
 it('fails closed if provider token cannot be revoked',async()=>{
  const mock=vi.fn<typeof fetch>().mockResolvedValueOnce(json({access_token:token,scope:'read:user',token_type:'bearer'})).mockResolvedValueOnce(json({id:123})).mockResolvedValueOnce(new Response(null,{status:503}));
  await expect(createIdentityExchange(mock)(config,'code','verifier')).rejects.toThrow('Provider token revocation failed');
 });
});
