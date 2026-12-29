import {identity} from '../../../../shared/nutrition/model';
import type {NutritionAction,MealInput} from './nutritionSchema';
import {NutritionRepository,type NutritionPlan,type Value,type MealRecord} from './nutritionRepository';
const short=(f:MealRecord|MealInput)=>({title:f.title,date:f.date,time:f.time,timezone:f.timezone??null,mealNo:f.mealNo??null});
const values=(f:MealInput):Value[]=>[f.title,f.date,f.time,f.meal,f.grams,f.kcal,f.protein,f.fat,f.carbs,f.source,f.notes,f.timezone??'Europe/Moscow',f.details?JSON.stringify(f.details):null];
export async function planNutrition(repo:NutritionRepository,a:NutritionAction,now:number,request?:string):Promise<NutritionPlan|400|404|409>{
 const db=repo.db,user=repo.owner;
 const gate=request?' AND EXISTS(SELECT 1 FROM ph26_nutrition_changes WHERE request_id=?)':'',gateArgs:Value[]=request?[request]:[];
 const p:NutritionPlan={id:crypto.randomUUID(),version:now,condition:'1=1',args:[],writes:[],protected:false,preview:null,table:'meals',metaKind:null};
 const write=(sql:string,...args:Value[])=>p.writes.push(db.prepare(sql+' AND '+p.condition+gate+' RETURNING 1 AS saved').bind(...args,...p.args,...gateArgs));
 const add=(sql:string,...args:Value[])=>{p.condition+=' AND '+sql;p.args.push(...args);};
 const position=a.kind.startsWith('position');
 if(position){
  const existing=a.kind==='positionCreate'?null:await repo.get((a as {id:string}).id);
  if(a.kind!=='positionCreate'){
   if(!existing)return 404;
   const version=(a as {version:number}).version,restore=a.kind==='positionRestore';
   if(existing.version!==version||restore!==(existing.deletedAt!==null))return 409;
   p.id=existing.id;p.version=Math.max(now,existing.version+1);
   add('EXISTS(SELECT 1 FROM meals WHERE user_id=? AND id=? AND updated_at=? AND deleted_at IS '+(restore?'NOT ':'')+'NULL)',user,p.id,version);
  }
  if(a.kind==='positionCreate'||a.kind==='positionEdit'){
   let f=a.data;
   // Old clients did not send new fields; retain legacy provenance on move-only edits.
   if(existing){f={...f,mealNo:f.mealNo===undefined?existing.mealNo:f.mealNo,timezone:f.timezone===undefined?existing.timezone:f.timezone,details:f.details===undefined?existing.details:f.details};
    if(a.data.details===undefined&&(['title','grams','kcal','protein','fat','carbs'] as const).some(k=>existing[k]!==f[k])){f={...f,source:'manual',details:null};}}
   const details=f.details;
   if(details?.productId&&JSON.stringify(details.basis)!==JSON.stringify(existing?.details?.basis)){
    const product=await repo.meta('products',details.productId);
    if(!product||product.deletedAt!==null||JSON.stringify(details.basis)!==product.data)return 409;
    add("EXISTS(SELECT 1 FROM nutrition_meta WHERE user_id=? AND kind='products' AND id=? AND updated_at=? AND deleted_at IS NULL)",user,product.id,product.version);
   }else if(details?.productId&&existing?.details?.productId!==details.productId)return 409;
   // Compare within an explicit meal. For auto allocation, identical time/date/content is ambiguous.
   const duplicate='NOT EXISTS(SELECT 1 FROM meals WHERE user_id=? AND id<>? AND deleted_at IS NULL AND date=? AND time IS ? AND title=? AND grams IS ? AND kcal IS ? AND protein IS ? AND fat IS ? AND carbs IS ? AND details IS ? AND (? IS NULL OR meal_no=?))';
   add(duplicate,user,p.id,f.date,f.time,f.title,f.grams,f.kcal,f.protein,f.fat,f.carbs,f.details?JSON.stringify(f.details):null,f.mealNo??null,f.mealNo??null);
   if(existing){
    if(f.mealNo===null&&(existing.mealNo!==null||existing.date!==f.date))return 400;
    p.protected=existing.date!==f.date||existing.time!==f.time||existing.timezone!==(f.timezone??null)||existing.mealNo!==(f.mealNo??null);
    if(p.protected)p.preview={kind:a.kind,id:p.id,version:existing.version,before:short(existing),after:short(f)};
    // Null explicit zone on migrated record stays null. Newly created records default to Moscow.
    const v=values(f);v[11]=f.timezone??null;
    write('UPDATE meals SET title=?,date=?,time=?,meal=?,grams=?,kcal=?,protein=?,fat=?,carbs=?,source=?,notes=?,timezone=?,details=?,meal_no=COALESCE(?,(SELECT COALESCE(MAX(m.meal_no),0)+1 FROM meals m WHERE m.user_id=? AND m.date=?)),updated_at=? WHERE user_id=? AND id=? AND updated_at=? AND deleted_at IS NULL',...v,f.mealNo??null,user,f.date,p.version,user,p.id,existing.version);
   }else write('INSERT INTO meals(user_id,id,created_at,updated_at,title,date,time,meal,grams,kcal,protein,fat,carbs,source,notes,timezone,details,meal_no) SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,COALESCE(?,(SELECT COALESCE(MAX(meal_no),0)+1 FROM meals WHERE user_id=? AND date=?)) WHERE 1=1',user,p.id,now,now,...values(f),f.mealNo??null,user,f.date);
  }else if(a.kind==='positionTrash'||a.kind==='positionRestore'){
   const t=existing!;
   if(a.kind==='positionTrash'){p.protected=true;p.preview={kind:a.kind,id:p.id,version:t.version,before:short(t),after:null};}
   else add('NOT EXISTS(SELECT 1 FROM meals WHERE user_id=? AND id<>? AND deleted_at IS NULL AND date=? AND meal_no IS ? AND title=? AND time IS ? AND grams IS ? AND kcal IS ? AND protein IS ? AND fat IS ? AND carbs IS ? AND details IS ?)',user,p.id,t.date,t.mealNo,t.title,t.time,t.grams,t.kcal,t.protein,t.fat,t.carbs,t.details?JSON.stringify(t.details):null);
   write('UPDATE meals SET deleted_at=?,updated_at=? WHERE user_id=? AND id=? AND updated_at=?',a.kind==='positionTrash'?now:null,p.version,user,p.id,t.version);
  }
  return p;
 }
 p.table='nutrition_meta';
 if(a.kind==='goalSet'||a.kind==='daySet'){
  const kind=a.kind==='goalSet'?'goal':'days',id=a.kind==='goalSet'?'goal':a.day,data=a.kind==='goalSet'?a.data:{complete:a.complete};
  p.id=id;p.metaKind=kind;
  const old=await repo.meta(kind,id);if((old?.version??null)!==a.version)return 409;
  p.version=Math.max(now,(old?.version??-1)+1);
  if(old){add('EXISTS(SELECT 1 FROM nutrition_meta WHERE user_id=? AND kind=? AND id=? AND updated_at=?)',user,kind,id,old.version);
   write('UPDATE nutrition_meta SET data=?,updated_at=? WHERE user_id=? AND kind=? AND id=? AND updated_at=?',JSON.stringify(data),p.version,user,kind,id,old.version);
  }else{add('NOT EXISTS(SELECT 1 FROM nutrition_meta WHERE user_id=? AND kind=? AND id=?)',user,kind,id);
   write('INSERT INTO nutrition_meta(user_id,kind,id,data,updated_at) SELECT ?,?,?,?,? WHERE 1=1',user,kind,id,JSON.stringify(data),p.version);}
  return p;
 }
 if(a.kind==='productCreate'||a.kind==='productEdit'||a.kind==='productTrash'||a.kind==='productRestore'){
  p.metaKind='products';
  const old=a.kind==='productCreate'?null:await repo.meta('products',a.id);
  if(a.kind!=='productCreate'){
   if(!old)return 404;
   if(old.version!==a.version||(old.deletedAt!==null)!==(a.kind==='productRestore'))return 409;
   p.id=old.id;p.version=Math.max(now,old.version+1);
   add("EXISTS(SELECT 1 FROM nutrition_meta WHERE user_id=? AND kind='products' AND id=? AND updated_at=? AND deleted_at IS "+(a.kind==='productRestore'?'NOT ':'')+'NULL)',user,p.id,old.version);
  }
  if(a.kind==='productCreate'||a.kind==='productEdit'){
   const ident=identity(a.data);
   add("NOT EXISTS(SELECT 1 FROM nutrition_meta WHERE user_id=? AND kind='products' AND id<>? AND identity=? AND deleted_at IS NULL)",user,p.id,ident);
   if(old)write("UPDATE nutrition_meta SET data=?,identity=?,updated_at=? WHERE user_id=? AND kind='products' AND id=? AND updated_at=?",JSON.stringify(a.data),ident,p.version,user,p.id,old.version);
   else write("INSERT INTO nutrition_meta(user_id,kind,id,data,identity,updated_at) SELECT ?,'products',?,?,?,? WHERE 1=1",user,p.id,JSON.stringify(a.data),ident,p.version);
  }else{
   if(a.kind==='productTrash'){p.protected=true;p.preview={kind:a.kind,id:p.id,version:old!.version,before:JSON.parse(old!.data),after:null};}
   else add("NOT EXISTS(SELECT 1 FROM nutrition_meta WHERE user_id=? AND kind='products' AND id<>? AND identity=(SELECT identity FROM nutrition_meta WHERE user_id=? AND kind='products' AND id=?) AND deleted_at IS NULL)",user,p.id,user,p.id);
   write("UPDATE nutrition_meta SET deleted_at=?,updated_at=? WHERE user_id=? AND kind='products' AND id=? AND updated_at=?",a.kind==='productTrash'?now:null,p.version,user,p.id,old!.version);
  }
  return p;
 }
 return 400;
}
export function nutritionConflict(e:unknown){return /UNIQUE constraint failed: nutrition_meta|nutrition_product_unique/i.test(String(e));}
