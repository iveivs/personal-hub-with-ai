import { afterEach } from 'vitest';
import {createHash} from 'node:crypto';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { readFileSync,readdirSync } from 'node:fs';
import { URL } from 'node:url';
import { createApp } from '../app';
const origin='https://test.example';
export const a='A'.repeat(43),b='B'.repeat(43);
let database:DatabaseSync|undefined,financeDatabase:DatabaseSync|undefined;
afterEach(()=>{database?.close();database=undefined;financeDatabase?.close();financeDatabase=undefined;});
export function fixture(){
 const sql=new DatabaseSync(':memory:');database=sql;sql.exec('PRAGMA foreign_keys=ON');
 const folder=new URL('../../migrations/',import.meta.url);
 for(const name of readdirSync(folder).filter(n=>n.endsWith('.sql')).sort())sql.exec(readFileSync(new URL(name,folder),'utf8'));
 sql.exec("INSERT INTO users VALUES ('a','UTC',1,1),('b','UTC',1,1); INSERT INTO contexts(user_id,id,name,created_at,updated_at) VALUES ('b','private-context','Test',1,1);");
 // SQLite adapter for actual repository SQL; Wrangler local D1 migration test is separate.
 const adapter=(sql:DatabaseSync)=>{
 const prepare=(query:string)=>({bind:(...args:SQLInputValue[])=>({
  first:async()=>sql.prepare(query).get(...args)??null,
  all:async()=>({results:sql.prepare(query).all(...args)}),
  run:async()=>{
   if(/^\s*(?:SELECT|WITH candidates AS)\b/i.test(query)||/\bRETURNING\b/i.test(query)){
    const results=sql.prepare(query).all(...args);
    return {results,meta:{changes:/^\s*(?:SELECT|WITH candidates AS)\b/i.test(query)?0:results.length}};
   }
   return {results:[],meta:{changes:Number(sql.prepare(query).run(...args).changes)}};
  },
 })});
 const db={prepare,batch:async(statements:{run:()=>Promise<unknown>}[])=>{
  sql.exec('BEGIN');try{const results=[];for(const statement of statements)results.push(await statement.run());sql.exec('COMMIT');return results;}catch(error){sql.exec('ROLLBACK');throw error;}
 }} as unknown as D1Database;return db;};
 const db=adapter(sql);
 const fs=new DatabaseSync(':memory:');financeDatabase=fs;
 fs.exec(readFileSync(new URL('../../migrations-finance/0001_finance.sql',import.meta.url),'utf8'));
 const generation='11111111-1111-4111-8111-111111111111';
 for(const [u,t] of [['a',a],['b',b]])sql.prepare('INSERT INTO web_sessions(token_hash,user_id,created_at,expires_at) VALUES (?,?,?,?)').run(createHash('sha256').update(t).digest('hex'),u,1,2000);
 for(const user of ['a','b']){sql.prepare("INSERT INTO finance_control(user_id,generation,status) VALUES (?, ?, 'active')").run(user,generation);fs.prepare("INSERT INTO finance_state(user_id,generation,revision) VALUES (?,?,0)").run(user,generation);}
 const financeDb=adapter(fs);
 const app=createApp({clock:()=>1000,verify:async(_db,token)=>token===a?{userId:'a',expiresAt:2000}:token===b?{userId:'b',expiresAt:2000}:null});
 const request=(path:string,method='GET',body?:unknown,token:string|null=a,source=origin)=>app.request(origin+'/api/v1'+path,{
  method,headers:{...(token?{Cookie:'__Host-ph_session='+token}:{}),Origin:source,...(body===undefined?{}:{'Content-Type':'application/json'})},...(body===undefined?{}:{body:JSON.stringify(body)})
 },{DB:db,FINANCE_DB:financeDb,APP_ORIGIN:origin});
 return {request,sql,fs,generation,db,financeDb};
}
