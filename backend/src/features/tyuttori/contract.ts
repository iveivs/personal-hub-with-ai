import {z} from 'zod';
import {validZone,validDay,wallAt,makeSeries,type Series,type TyuttoriSource} from '../../../../shared/calendar/model';
export const DAY=86400000, FRESH=30*60_000;
export const endpoint='https://tyuttori.ru/api/app-data';
export const iso=z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/).refine(s=>Number.isFinite(Date.parse(s))&&new Date(s).toISOString()===s);
const rfc3339=z.string().regex(/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/).refine(s=>validDay(s.slice(0,10))&&Number.isFinite(Date.parse(s)));
const id=z.string().min(1).max(200);
const lesson=z.object({id,sourceLessonId:id,studentId:id,studentName:z.string().trim().min(1).max(200),
 startsAt:iso,endsAt:iso,updatedAt:iso,timezone:z.string().refine(validZone),
 lessonType:z.enum(['regular','trial']),status:z.enum(['scheduled','completed','cancelled']),
 location:z.string().max(1000).nullable(),seriesId:id.nullable(),groupSessionId:id.nullable(),doubleLessonId:id.nullable()}).strict();
const snapshot=z.object({schemaVersion:z.literal(1),workspaceId:id,teacherId:id,snapshotId:id,snapshotAt:rfc3339,
 range:z.object({from:rfc3339,to:rfc3339}).strict(),complete:z.literal(true),lessons:z.array(lesson).max(10000)}).strict();
export type Range={from:number;to:number};
export const defaultRange=(now:number):Range=>({from:Math.floor(now/DAY)*DAY-7*DAY,to:Math.floor(now/DAY)*DAY+60*DAY});
export const validRange=({from,to}:Range)=>Number.isSafeInteger(from)&&Number.isSafeInteger(to)&&from<to&&to-from<=90*DAY&&from>=Date.UTC(1970,0,1)&&to<=Date.UTC(2101,0,1);
export function validateSnapshot(value:unknown,range:Range,workspace:string,teacher:string,now:number){
 const p=snapshot.safeParse(value);if(!p.success)throw Error('invalid_snapshot');
 const s=p.data,at=Date.parse(s.snapshotAt);
 if(s.workspaceId!==workspace||s.teacherId!==teacher||Date.parse(s.range.from)!==range.from||Date.parse(s.range.to)!==range.to||
  at>now+60_000||
  new Set(s.lessons.map(l=>l.id)).size!==s.lessons.length||s.lessons.some(l=>l.startsAt>=l.endsAt||Date.parse(l.startsAt)>=range.to||Date.parse(l.endsAt)<=range.from))throw Error('invalid_snapshot');
 return s;
}
export type Snapshot=ReturnType<typeof validateSnapshot>;
export async function externalSeries(workspace:string,l:Snapshot['lessons'][number]):Promise<Series>{
 const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify([workspace,l.id]))));
 bytes[6]=(bytes[6]&15)|128;bytes[8]=(bytes[8]&63)|128;
 const h=Array.from(bytes.slice(0,16),x=>x.toString(16).padStart(2,'0')).join('');
 const id='74797574-'+h.slice(8,12)+'-'+h.slice(12,16)+'-'+h.slice(16,20)+'-'+h.slice(20,32);
 const source:TyuttoriSource={kind:'tyuttori',workspaceId:workspace,...l};
 const start=Date.parse(l.startsAt),end=Date.parse(l.endsAt);
 // The existing draft is minute resolution. Exact instants and cabinet zone
 // remain in source and are used for projection/availability, not reconstructed.
 const title='Tyuttori · '+l.studentName+(l.lessonType==='trial'?' (пробный)':'');
 const notes=['Только чтение; изменяйте в Tyuttori.','Статус: '+l.status,'Начало: '+l.startsAt,'Окончание: '+l.endsAt,'Зона: '+l.timezone,
 l.location?'Место: '+l.location:'',l.groupSessionId?'Группа: '+l.groupSessionId:'',l.doubleLessonId?'Двойной урок: '+l.doubleLessonId:''].filter(Boolean).join('\n');
 const s=makeSeries(id,{title,notes,allDay:false,start:wallAt(start,'UTC'),end:wallAt(Math.ceil(end/60000)*60000,'UTC'),timezone:'UTC',recurrence:{frequency:'none',count:null,until:null}},Date.parse(l.updatedAt));
 return {...s,source};
}
export const reserved=(id:string)=>/^74797574-[0-9a-f]{4}-8[0-9a-f]{3}-/i.test(id);
