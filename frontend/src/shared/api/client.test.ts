import {describe,it,expect,vi} from 'vitest';
import {createApiClient,ApiError,objectValue,decodePage,collectPages} from './client';
describe('same-origin API client',()=>{
 it('uses cookies, no cache and no redirects; rejects unsafe paths',async()=>{
  const mock=vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({ok:true}),{status:200}));
  const api=createApiClient(mock);
  expect(await api.request('/api/v1/tasks',objectValue,{method:'POST',body:{title:'Test'}})).toEqual({ok:true});
  expect(mock).toHaveBeenCalledWith('/api/v1/tasks',expect.objectContaining({credentials:'same-origin',cache:'no-store',redirect:'error',body:'{"title":"Test"}'}));
  for(const path of ['https://other.example/api/v1/tasks','//other.example/api/v1/tasks','/api/v1/../../other','/api/v1/%2e%2e/other'])await expect(api.request(path,objectValue)).rejects.toThrow('Invalid API path');
  expect(mock).toHaveBeenCalledTimes(1);
 });
 it('keeps API conflicts distinct from unauthorized and malformed responses',async()=>{
  const mock=vi.fn<typeof fetch>().mockResolvedValueOnce(new Response('{"error":"conflict"}',{status:409})).mockResolvedValueOnce(new Response('{"error":"unauthorized"}',{status:401})).mockResolvedValueOnce(new Response('not json',{status:200}));
  const api=createApiClient(mock);
  await expect(api.request('/api/v1/tasks',objectValue)).rejects.toMatchObject({status:409,code:'conflict'});
  await expect(api.request('/api/v1/tasks',objectValue)).rejects.toMatchObject({status:401});
  await expect(api.request('/api/v1/tasks',objectValue)).rejects.toBeInstanceOf(ApiError);
 });
 it('collects pages and rejects a repeated cursor rather than looping',async()=>{
  const load=vi.fn().mockResolvedValueOnce({items:[1],nextCursor:'a'}).mockResolvedValueOnce({items:[2],nextCursor:null});
  expect(await collectPages(load)).toEqual([1,2]);
  expect(load.mock.calls).toEqual([[null],['a']]);
  await expect(collectPages(async()=>({items:[],nextCursor:'a'}))).rejects.toMatchObject({code:'invalid_cursor'});
  expect(()=>decodePage(objectValue)({items:[],nextCursor:42})).toThrow(ApiError);
 });
});
