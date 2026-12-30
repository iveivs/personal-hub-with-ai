import type {Hono} from 'hono';
import {z} from 'zod';
import type {Env} from '../../types';
import {readJson} from '../../shared/http';
import {validZone} from '../../../../shared/calendar/model';
import {freeIntervals,minuteUtc,MAX_RANGE_MS} from './availabilityModel';
import {aiScheduleReady} from '../tyuttori/sync';
import {availabilityEnabled} from './availabilityRepository';
import {availabilitySnapshot} from './availabilityRepository';

const input=z.object({from:z.string().max(20),to:z.string().max(20),
 timezone:z.string().refine(validZone),mode:z.enum(['busy','free'])}).strict();
const error={400:'invalid_request',401:'unauthorized',403:'forbidden',429:'rate_limited',503:'unavailable'} as const;
export function availabilityRoutes(app:Hono<Env>,clock:()=>number){
 app.post('/calendar/availability',async c=>{
  if(new URL(c.req.url).search)return c.json({error:error[400]},400);
  const data=input.safeParse(await readJson(c,1024));
  if(!data.success)return c.json({error:error[400]},400);
  const {timezone,mode}=data.data,from=minuteUtc(data.data.from),to=minuteUtc(data.data.to);
  if(from===null||to===null||from>=to||to-from>MAX_RANGE_MS)return c.json({error:error[400]},400);
  const p=c.get('integration');
  if(p.environment!=='personal')return c.json({error:error[403]},403);
  if(await availabilityEnabled(c.env.DB,p.grantId)&&!await aiScheduleReady(c.env,p.userId,{from,to},clock))return c.json({error:error[503]},503);
  const rows=await availabilitySnapshot(c.env.DB,p,from,to,clock());
  if(typeof rows==='number')return c.json({error:error[rows]},rows);
  const free=freeIntervals(rows,from,to,timezone);
  return mode==='busy'?c.json({busy:!(free.length===1&&free[0].start===from&&free[0].end===to)}):
   c.json({free:free.map(i=>({start:new Date(i.start).toISOString(),end:new Date(i.end).toISOString()}))});
 });
}
