import {describe,it,expect} from 'vitest';
import {decodeSession,decodeLogout} from './session';
describe('session contract',()=>{
 it('accepts only authenticated sessions with numeric expiry',()=>{
  expect(decodeSession({authenticated:true,expiresAt:123})).toEqual({authenticated:true,expiresAt:123});
  for(const value of [null,{authenticated:false,expiresAt:123},{authenticated:true,expiresAt:'123'},{authenticated:true,expiresAt:0}])expect(()=>decodeSession(value)).toThrow();
 });
 it('requires explicit logout confirmation',()=>{
  expect(decodeLogout({authenticated:false})).toBeUndefined();
  expect(()=>decodeLogout({authenticated:true})).toThrow();
 });
});
