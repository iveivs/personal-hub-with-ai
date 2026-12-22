import type { Context } from 'hono';
import type { Env } from '../types';
export async function readJson(c:Context<Env>,maxBytes=65536):Promise<unknown>{
 const media=c.req.header('Content-Type')?.split(';')[0].trim().toLowerCase();
 if(media!=='application/json')return null;
 const stream=c.req.raw.body;
 if(!stream)return null;
 const reader=stream.getReader();
 const decoder=new TextDecoder('utf-8');
 let size=0,raw='';
 try{
  while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>maxBytes){await reader.cancel();return null;}raw+=decoder.decode(value,{stream:true});}
  raw+=decoder.decode();if(raw.includes('\uFFFD'))return null;return JSON.parse(raw);
 }catch{return null;}finally{reader.releaseLock();}
}
