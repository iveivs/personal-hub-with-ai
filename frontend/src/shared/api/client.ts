export class ApiError extends Error {
 constructor(readonly status:number,readonly code:string){super(code);this.name='ApiError';}
}
export type ApiMethod='GET'|'POST'|'PUT'|'PATCH';
export interface RequestOptions {method?:ApiMethod;body?:unknown;signal?:AbortSignal}
export type Decoder<T>=(value:unknown)=>T;

export function createApiClient(fetcher:typeof fetch=fetch){
 async function request<T>(path:string,decode:Decoder<T>,options:RequestOptions={}):Promise<T>{
  // Only same-origin relative, explicitly whitelisted API namespaces.
  if(!/^\/(?:api\/v1\/|auth\/logout$)/.test(path)||path.includes('\\')||path.includes('#')||path.split('?')[0].split('/').some(s=>s==='.'||s==='..'||/%(?:2e|2f|5c)/i.test(s)))throw new Error('Invalid API path');
  const response=await fetcher(path,{
   method:options.method??'GET',credentials:'same-origin',cache:'no-store',redirect:'error',
   headers:{Accept:'application/json',...(options.body===undefined?{}:{'Content-Type':'application/json'})},
   ...(options.body===undefined?{}:{body:JSON.stringify(options.body)}),signal:options.signal
  });
  let value:unknown;
  try{value=await response.json();}catch{throw new ApiError(response.status,'invalid_response');}
  if(!response.ok){
   const code=value&&typeof value==='object'&&'error' in value&&typeof value.error==='string'&&/^[a-z_]{1,60}$/.test(value.error)?value.error:'request_failed';
   throw new ApiError(response.status,code);
  }
  return decode(value);
 }
 return {request};
}
export function objectValue(value:unknown):Record<string,unknown>{
 if(!value||typeof value!=='object'||Array.isArray(value))throw new ApiError(502,'invalid_response');
 return value as Record<string,unknown>;
}
export function decodePage<T>(decode:Decoder<T>):Decoder<{items:T[];nextCursor:string|null}>{
 return value=>{
  const r=objectValue(value);
  if(!Array.isArray(r.items)||!(r.nextCursor===null||typeof r.nextCursor==='string'))throw new ApiError(502,'invalid_response');
  return {items:r.items.map(decode),nextCursor:r.nextCursor};
 };
}
export async function collectPages<T>(load:(cursor:string|null)=>Promise<{items:T[];nextCursor:string|null}>):Promise<T[]>{
 const result:T[]=[],seen=new Set<string>();let cursor:string|null=null;
 for(let page=0;page<1000;page++){
  const next=await load(cursor);result.push(...next.items);
  if(next.nextCursor===null)return result;
  if(seen.has(next.nextCursor))throw new ApiError(502,'invalid_cursor');
  seen.add(next.nextCursor);cursor=next.nextCursor;
 }
 throw new ApiError(502,'page_limit');
}
export const apiClient=createApiClient();
