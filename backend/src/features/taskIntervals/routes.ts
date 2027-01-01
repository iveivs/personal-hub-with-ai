import {Hono,type Context} from 'hono';
import type {Env} from '../../types';
import {readJson} from '../../shared/http';
import {hashToken} from '../../auth/sessionRepository';
import {readSessionCookie} from '../../auth/browserSession';
import {command,executeInterval,webActor,aiActor} from './service';
async function handle(c:Context<Env>,actor:ReturnType<typeof aiActor>,clock:()=>number){
 if(!actor)return c.json({error:'forbidden'},403);
 const p=command.safeParse(await readJson(c,4096));if(!p.success||new URL(c.req.url).search)return c.json({error:'invalid_interval'},400);
 const result=await executeInterval(c.env,actor,p.data,clock);
 if('error' in result)return c.json({error:result.error},result.status);
 return c.json(result.data,result.status);
}
export function taskIntervalRoutes(clock=Date.now){
 const app=new Hono<Env>();app.post('/',async c=>handle(c,webActor(c.get('session').userId,await hashToken(readSessionCookie(c)!)),clock));return app;
}
export function ph26TaskIntervalRoutes(app:Hono<Env>,clock:()=>number){app.post('/calendar/task-interval',c=>handle(c,aiActor(c.get('integration'),c.env.PH26_OWNER),clock));}
