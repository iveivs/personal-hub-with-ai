import {periodRange,summarize,defaultGoal,norm,type Goal,type DayStatus,type Range} from '../../../../shared/nutrition/model';
import type {NutritionRead,MealInput} from './nutritionSchema';
export type Value=string|number|null;
export type MealRecord=Omit<MealInput,'mealNo'|'timezone'|'details'>&{mealNo:number|null;timezone:string|null;details:NonNullable<MealInput['details']>|null;id:string;createdAt:number;version:number;deletedAt:number|null};
type MealRow=Omit<MealRecord,'details'>&{details:string|null};
export type MetaRow={id:string;data:string;version:number;deletedAt:number|null};
const columns='id,title,date,time,meal,grams,kcal,protein,fat,carbs,source,notes,meal_no AS mealNo,timezone,details,created_at AS createdAt,updated_at AS version,deleted_at AS deletedAt';
const metaColumns='id,data,updated_at AS version,deleted_at AS deletedAt';
export const mapMeal=(r:MealRow):MealRecord=>({...r,details:r.details?JSON.parse(r.details):null});
const mapMeta=(kind:string,r:MetaRow)=>kind==='goal'?{...JSON.parse(r.data),version:r.version}:kind==='days'?{day:r.id,...JSON.parse(r.data),version:r.version}:{...JSON.parse(r.data),id:r.id,version:r.version,deletedAt:r.deletedAt};
export class NutritionRepository{
 constructor(readonly db:D1Database,readonly owner:string){}
 getStatement(id:string){return this.db.prepare('SELECT '+columns+' FROM meals WHERE user_id=? AND id=?').bind(this.owner,id);}
 get(id:string){return this.getStatement(id).first<MealRow>().then(r=>r?mapMeal(r):null);}
 metaStatement(kind:string,id:string){return this.db.prepare('SELECT '+metaColumns+' FROM nutrition_meta WHERE user_id=? AND kind=? AND id=?').bind(this.owner,kind,id);}
 meta(kind:string,id:string){return this.metaStatement(kind,id).first<MetaRow>();}
 private gate(request?:string){return request?' AND EXISTS(SELECT 1 FROM ph26_nutrition_reads WHERE request_id=?)':'';}
 readStatement(q:NutritionRead,request?:string){
  const gate=this.gate(request),guard:Value[]=request?[request]:[],state=q.view==='trash'?'deleted_at IS NOT NULL':'deleted_at IS NULL';
  if(q.kind==='positions')return this.db.prepare('SELECT '+columns+' FROM meals WHERE user_id=? AND '+state+' AND (? IS NULL OR date>=?) AND (? IS NULL OR date<=?) AND (? IS NULL OR id>?)'+gate+' ORDER BY id LIMIT ?').bind(this.owner,q.from??null,q.from??null,q.to??null,q.to??null,q.after??null,q.after??null,...guard,q.limit+1);
  if(q.kind==='goal')return this.db.prepare('SELECT '+metaColumns+" FROM nutrition_meta WHERE user_id=? AND kind='goal' AND id='goal'"+gate).bind(this.owner,...guard);
  const search=q.query?norm(q.query):null;
  return this.db.prepare('SELECT '+metaColumns+' FROM nutrition_meta WHERE user_id=? AND kind=? AND '+state+' AND (? IS NULL OR id>=?) AND (? IS NULL OR id<=?) AND (? IS NULL OR id>?) AND (? IS NULL OR instr(identity,?)>0)'+gate+' ORDER BY id LIMIT ?').bind(this.owner,q.kind,q.from??null,q.from??null,q.to??null,q.to??null,q.after??null,q.after??null,search,search,...guard,q.limit+1);
 }
 decodeRead(q:NutritionRead,rows:unknown[]){
  if(q.kind==='goal')return {kind:q.kind,goal:rows.length?mapMeta('goal',rows[0] as MetaRow):defaultGoal()};
  const page=rows.slice(0,q.limit),items=q.kind==='positions'?(page as MealRow[]).map(mapMeal):(page as MetaRow[]).map(r=>mapMeta(q.kind,r));
  return {kind:q.kind,items,nextCursor:rows.length>q.limit?(page.at(-1) as {id:string}).id:null};
 }
 async read(q:NutritionRead){return this.decodeRead(q,(await this.readStatement(q).all()).results);}
 statsStatements(period:Range,anchor:string,request?:string){
  const {from,to}=periodRange(period,anchor),gate=this.gate(request),guard:Value[]=request?[request]:[];
  return [this.db.prepare("SELECT "+columns.replace(',notes,',",'' AS notes,")+' FROM meals WHERE user_id=? AND deleted_at IS NULL AND (? IS NULL OR date>=?) AND (? IS NULL OR date<=?)'+gate+' ORDER BY date,id LIMIT 20001').bind(this.owner,from,from,to,to,...guard),
  this.db.prepare("SELECT "+metaColumns+" FROM nutrition_meta WHERE user_id=? AND kind='days' AND (? IS NULL OR id>=?) AND (? IS NULL OR id<=?)"+gate+' ORDER BY id LIMIT 20001').bind(this.owner,from,from,to,to,...guard),
  this.readStatement({kind:'goal',view:'live',limit:1},request)];
 }
 decodeStats(period:Range,anchor:string,after:string|undefined,limit:number,rows:unknown[][]){
  if(rows[0].length>20000||rows[1].length>20000)return null;
  const goal=rows[2].length?mapMeta('goal',rows[2][0] as MetaRow) as Goal:defaultGoal();
  const result=summarize((rows[0] as MealRow[]).map(mapMeal),(rows[1] as MetaRow[]).map(r=>mapMeta('days',r) as DayStatus),goal,periodRange(period,anchor));
  const remaining=result.days.filter(d=>after===undefined||d.day>after),days=remaining.slice(0,limit);
  return {period,anchor,summary:result.summary,days,nextCursor:remaining.length>limit?days.at(-1)!.day:null};
 }
}
export type NutritionPlan={id:string;version:number;condition:string;args:Value[];writes:D1PreparedStatement[];protected:boolean;preview:Record<string,unknown>|null;table:'meals'|'nutrition_meta';metaKind:string|null};
