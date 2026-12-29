import { TYPES, exerciseIdentity, volume, type Workout } from './workouts';

export function workoutsInMonth(entries: readonly Workout[], month: string): Workout[] {
  return entries.filter(w => w.date.slice(0, 7) === month).sort((a,b) => b.date.localeCompare(a.date));
}
export function monthlyStats(entries: readonly Workout[], month: string) {
  const workouts = workoutsInMonth(entries, month);
  const timed = workouts.filter(w => w.minutes !== null);
  const sets = workouts.flatMap(w => w.sets);
  const loaded = sets.filter(s => s.kg !== null && s.reps !== null);
  return {
    count: workouts.length,
    days: new Set(workouts.map(w => w.date)).size,
    minutes: timed.length ? timed.reduce((sum,w) => sum + (w.minutes ?? 0), 0) : null,
    timed: timed.length,
    sets: sets.length,
    exercises: new Set(sets.map(s => exerciseIdentity(s))).size,
    volume: loaded.length ? volume(loaded) : null,
    types: TYPES.map(type => ({type, count: workouts.filter(w => w.type === type).length})),
  };
}
