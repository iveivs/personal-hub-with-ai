import {Hono} from 'hono';
import type {Env} from '../../types';
import {CatalogueRepository} from './catalogueRepository';
const names=['@компьютер','@телефон','@дом','@вне дома','@везде'] as const;
export function contextDefaults(clock=Date.now){
 const app=new Hono<Env>();
 app.post('/initialize',async c=>{
  const owner=c.get('session').userId,db=c.env.DB,now=clock(),nonce=crypto.randomUUID();
  await db.batch([
   db.prepare('INSERT INTO context_initializations(user_id,initialized_at,nonce) VALUES (?,?,?) ON CONFLICT DO NOTHING').bind(owner,now,nonce),
   ...names.map((name,i)=>db.prepare(`INSERT INTO contexts(user_id,id,name,position,created_at,updated_at,name_key)
    SELECT ?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM context_initializations WHERE user_id=? AND nonce=?)
    AND NOT EXISTS(SELECT 1 FROM contexts WHERE user_id=? AND (name=? OR name_key=?)) ON CONFLICT DO NOTHING`).bind(owner,crypto.randomUUID(),name,i,now,now,name,owner,nonce,owner,name,name))
  ]);
  return c.json({items:await new CatalogueRepository(db,owner,'contexts').list()});
 });
 return app;
}
