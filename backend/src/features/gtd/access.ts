import {webActor,aiActor} from '../taskIntervals/service';
import {hashToken} from '../../auth/sessionRepository';
import {readSessionCookie} from '../../auth/browserSession';
import type {Context} from 'hono';
import type {Env} from '../../types';
export type Actor=ReturnType<typeof webActor>;
export async function actor(c:Context<Env>,ai:boolean):Promise<Actor|null>{
 if(ai)return aiActor(c.get('integration'),c.env.PH26_OWNER);
 const cookie=readSessionCookie(c);
 return cookie?webActor(c.get('session').userId,await hashToken(cookie)):null;
}
export function admission(db:D1Database,a:Actor,request:string,kind:'notes.read'|'notes.change'|'brief.read',now:number){
 const limit=kind==='notes.change'?10:20, hourly=kind==='notes.change'?60:120;
 const receipt=db.prepare(`INSERT INTO gtd_c_access(user_id,actor,request_id,at,action)
 SELECT ?,?,?,?,? WHERE ${a.guard} AND (SELECT count(*) FROM gtd_c_access WHERE user_id=? AND action=? AND at>?)<?
 AND (SELECT count(*) FROM gtd_c_access WHERE user_id=? AND action=? AND at>?)<? RETURNING request_id`)
 .bind(a.owner,a.key,request,now,kind,...a.args(now),a.owner,kind,now-60000,limit,a.owner,kind,now-3600000,hourly);
 return [receipt,db.prepare('SELECT 1 WHERE '+a.guard).bind(...a.args(now))] as const;
}
export const admitted='EXISTS(SELECT 1 FROM gtd_c_access WHERE request_id=?)';
