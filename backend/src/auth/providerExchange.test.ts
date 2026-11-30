import {describe,it,expect,vi} from 'vitest';
import {createIdentityExchange} from './githubOAuth';
const config={origin:'https://test.example',clientId:'synthetic-id',clientSecret:'synthetic-secret'};
const token='synthetic-provider-token';
const json=(value:unknown)=>new Response(JSON.stringify(value),{status:200});
describe('GitHub identity exchange',()=>{
 it('exchanges PKCE code, reads identity, and revokes only the temporary token',async()=>{
  const mock=vi.fn<typeof fetch>().mockResolvedValueOnce(json({access_token:token,scope:'read:user',token_type:'bearer'})).mockResolvedValueOnce(json({id:123})).mockResolvedValueOnce(new Response(null,{status:204}));
  expect(await createIdentityExchange(mock)(config,'synthetic-code','synthetic-verifier')).toBe('123');
  expect(mock.mock.calls.map(call=>call[1]?.redirect)).toEqual(['manual','manual','manual']);
  expect(mock.mock.calls[0][1]?.body?.toString()).toContain('code_verifier=synthetic-verifier');
  expect(mock.mock.calls[2][0]).toBe('https://api.github.com/applications/synthetic-id/token');
  expect(mock.mock.calls[2][1]).toMatchObject({method:'DELETE',redirect:'manual',body:JSON.stringify({access_token:token})});
 });
 it('rejects a token endpoint redirect without following it',async()=>{
  const mock=vi.fn<typeof fetch>().mockResolvedValueOnce(new Response(null,{status:302,headers:{Location:'https://example.invalid/'}}));
  await expect(createIdentityExchange(mock)(config,'code','verifier')).rejects.toMatchObject({stage:'token_exchange'});
  expect(mock).toHaveBeenCalledTimes(1);
  expect(mock.mock.calls[0][1]?.redirect).toBe('manual');
 });
 it('rejects an identity redirect and still revokes the token',async()=>{
  const mock=vi.fn<typeof fetch>().mockResolvedValueOnce(json({access_token:token,scope:'read:user',token_type:'bearer'})).mockResolvedValueOnce(new Response(null,{status:307,headers:{Location:'https://example.invalid/'}})).mockResolvedValueOnce(new Response(null,{status:204}));
  await expect(createIdentityExchange(mock)(config,'code','verifier')).rejects.toMatchObject({stage:'identity_request'});
  expect(mock).toHaveBeenCalledTimes(3);
  expect(mock.mock.calls[2][0]).toBe('https://api.github.com/applications/synthetic-id/token');
 });
 it('fails closed on a revocation redirect',async()=>{
  const mock=vi.fn<typeof fetch>().mockResolvedValueOnce(json({access_token:token,scope:'read:user',token_type:'bearer'})).mockResolvedValueOnce(json({id:123})).mockResolvedValueOnce(new Response(null,{status:308,headers:{Location:'https://example.invalid/'}}));
  await expect(createIdentityExchange(mock)(config,'code','verifier')).rejects.toMatchObject({stage:'token_revocation'});
  expect(mock).toHaveBeenCalledTimes(3);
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
 it('calls default fetch with the global receiver and no detached invocation',async()=>{
  const results=[json({access_token:token,scope:'read:user',token_type:'bearer'}),json({id:123}),new Response(null,{status:204})];
  const mock=vi.fn(function(this:unknown){if(this!==globalThis)throw new TypeError('Illegal invocation');return Promise.resolve(results.shift()!);});
  vi.stubGlobal('fetch',mock);
  try{expect(await createIdentityExchange()(config,'code','verifier')).toBe('123');expect(mock).toHaveBeenCalledTimes(3);}
  finally{vi.unstubAllGlobals();}
 });
 it('classifies errors without propagating provider response content',async()=>{
  const mock=vi.fn<typeof fetch>().mockResolvedValueOnce(json({error:'secret-example'}));
  await expect(createIdentityExchange(mock)(config,'code','verifier')).rejects.toMatchObject({stage:'token_response',message:'token_response'});
  const network=vi.fn<typeof fetch>().mockRejectedValueOnce(new Error('secret-example'));
  await expect(createIdentityExchange(network)(config,'code','verifier')).rejects.toMatchObject({stage:'token_exchange',message:'token_exchange'});
 });
});
