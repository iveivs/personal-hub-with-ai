import {describe,it,expect} from 'vitest';
import {emptySport,saveWorkout,trashWorkout,restoreWorkout,stats,volume,exerciseHistory,isSportData,type WorkoutDraft} from './workouts';
const draft:WorkoutDraft={date:'2026-01-11',title:'Тест',type:'Силовая',minutes:60,kcal:null,bpm:null,notes:'',sets:[{id:'a',name:'Жим',kg:60,reps:10,minutes:null},{id:'b',name:'жим',kg:65,reps:8,minutes:null}]};
describe('sport diary',()=>{
 it('counts sets and known load, groups exercise names',()=>{const data=saveWorkout(emptySport(),draft,'w');expect(volume(data.entries[0].sets)).toBe(1120);expect(stats(data.entries,draft.date)).toEqual({count:1,minutes:60,timed:1,sets:2});expect(exerciseHistory(data.entries,' ЖИМ ')[0].sets).toHaveLength(2);expect(stats([],draft.date).minutes).toBeNull();});
 it('restores without losing entries',()=>{const data=saveWorkout(emptySport(),draft,'w');expect(restoreWorkout(trashWorkout(data,'w'),'w')).toEqual(data);expect(isSportData(data)).toBe(true);});
 it('rejects invalid date, negative reps and duplicate imported workouts',()=>{expect(()=>saveWorkout(emptySport(),{...draft,date:'2026-02-30'},'w')).toThrow();expect(()=>saveWorkout(emptySport(),{...draft,sets:[{...draft.sets[0],reps:-1}]},'w')).toThrow();const w={...saveWorkout(emptySport(),draft,'w').entries[0],source:'apple_health' as const,externalId:'test'};expect(isSportData({entries:[w,{...w,id:'w2'}],trash:[]})).toBe(false);});
});
