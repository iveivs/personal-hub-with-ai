import {groups} from '../../../../../shared/nutrition/model';
import {Link} from 'react-router-dom';
import {useNutrition} from '../model/NutritionProvider';
import {mealsOf,nutrientTotal,formatTotal} from '../model/nutrition';
import styles from '../../../shared/ui/Diary.module.css';
export function NutritionSummary({day,className=""}:{day:string;className?:string}){
 const {data,error}=useNutrition();const entries=mealsOf(data.entries,day);const calories=nutrientTotal(entries,'kcal');
 return <div className={[styles.tile,className].filter(Boolean).join(" ")}><div className={styles.label}>Питание за день</div><div className={styles.value}>{formatTotal(calories)}{calories.value!==null?' ккал':''}</div><div className={styles.muted}>{entries.length?'Записано: Б '+formatTotal(nutrientTotal(entries,'protein'))+' · Ж '+formatTotal(nutrientTotal(entries,'fat'))+' · У '+formatTotal(nutrientTotal(entries,'carbs'))+' г':'Нет записей'}</div><div className={styles.muted}>Приёмов пищи: {groups(entries).length}</div><Link to="/nutrition">Дневник питания</Link>{error&&<p role="alert">{error}</p>}</div>;
}
