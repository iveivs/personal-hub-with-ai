export interface MetricFields {energy:number|null;wellbeing:string;summary:string}
export interface Metric extends MetricFields {day:string;createdAt:number;version:number}
const columns='day,energy,wellbeing,summary,created_at AS createdAt,updated_at AS version';
export class MetricsRepository{
 constructor(private db:D1Database,private owner:string){}
 get(day:string){return this.db.prepare('SELECT '+columns+' FROM daily_metrics WHERE user_id=? AND day=?').bind(this.owner,day).first<Metric>();}
 async list(from:string|undefined,to:string|undefined,after:string|undefined,limit:number){
  const r=await this.db.prepare('SELECT '+columns+' FROM daily_metrics WHERE user_id=? AND (? IS NULL OR day>=?) AND (? IS NULL OR day<=?) AND (? IS NULL OR day>?) ORDER BY day LIMIT ?').bind(this.owner,from??null,from??null,to??null,to??null,after??null,after??null,limit+1).all<Metric>();
  const items=r.results.slice(0,limit);return {items,nextCursor:r.results.length>limit?items.at(-1)?.day??null:null};
 }
 create(day:string,fields:MetricFields,now:number){
  return this.db.prepare('INSERT INTO daily_metrics(user_id,day,energy,wellbeing,summary,created_at,updated_at) VALUES (?,?,?,?,?,?,?) ON CONFLICT(user_id,day) DO NOTHING RETURNING '+columns).bind(this.owner,day,fields.energy,fields.wellbeing,fields.summary,now,now).first<Metric>();
 }
 update(previous:Metric,fields:MetricFields,now:number){
  return this.db.prepare('UPDATE daily_metrics SET energy=?,wellbeing=?,summary=?,updated_at=? WHERE user_id=? AND day=? AND updated_at=? RETURNING '+columns).bind(fields.energy,fields.wellbeing,fields.summary,Math.max(now,previous.version+1),this.owner,previous.day,previous.version).first<Metric>();
 }
}
