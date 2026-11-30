export const STEPS=['collect','mind','inbox','calendar','next','waiting','projects','someday','new'] as const;
export type Step=typeof STEPS[number];
export type Checks=Partial<Record<Step,boolean>>;
interface Row{id:string;checks_json:string;version:number}
export interface ReviewState{checks:Checks;lastDone:number|null;version:number|null}
export class ReviewRepository{
 constructor(private db:D1Database,private owner:string){}
 private open(){return this.db.prepare('SELECT id,checks_json,updated_at AS version FROM reviews WHERE user_id=? AND completed_at IS NULL').bind(this.owner).first<Row>();}
 async state():Promise<ReviewState>{
  const row=await this.db.prepare(`SELECT
   (SELECT checks_json FROM reviews WHERE user_id=? AND completed_at IS NULL) AS checksJson,
   (SELECT updated_at FROM reviews WHERE user_id=? AND completed_at IS NULL) AS version,
   (SELECT MAX(completed_at) FROM reviews WHERE user_id=?) AS lastDone`).bind(this.owner,this.owner,this.owner).first<{checksJson:string|null;version:number|null;lastDone:number|null}>();
  return {checks:row?.checksJson?JSON.parse(row.checksJson) as Checks:{},version:row?.version??null,lastDone:row?.lastDone??null};
 }
 async save(version:number|null,change:(checks:Checks)=>Checks,now:number){
  const row=await this.open();
  if((row?.version??null)!==version)return false;
  const checks=change(row?JSON.parse(row.checks_json) as Checks:{});
  if(!row){
   // Completed reviews are retained; prevent a delayed request from replacing an open review.
   const result=await this.db.prepare('INSERT INTO reviews(user_id,id,checks_json,created_at,updated_at) SELECT ?,?,?,?,MAX(?,COALESCE((SELECT MAX(updated_at)+1 FROM reviews WHERE user_id=?),0)) WHERE NOT EXISTS(SELECT 1 FROM reviews WHERE user_id=? AND completed_at IS NULL) ON CONFLICT DO NOTHING').bind(this.owner,crypto.randomUUID(),JSON.stringify(checks),now,now,this.owner,this.owner).run();
   return result.meta.changes===1;
  }
  const result=await this.db.prepare('UPDATE reviews SET checks_json=?,updated_at=? WHERE user_id=? AND id=? AND updated_at=? AND completed_at IS NULL').bind(JSON.stringify(checks),Math.max(now,row.version+1),this.owner,row.id,row.version).run();
  return result.meta.changes===1;
 }
 async finish(version:number,now:number){
  const row=await this.open();
  if(!row||row.version!==version)return false;
  const checks=JSON.parse(row.checks_json) as Checks;
  if(!STEPS.every(step=>checks[step]===true))return false;
  const result=await this.db.prepare('UPDATE reviews SET completed_at=?,updated_at=? WHERE user_id=? AND id=? AND updated_at=? AND completed_at IS NULL').bind(now,Math.max(now,row.version+1),this.owner,row.id,row.version).run();
  return result.meta.changes===1;
 }
}
