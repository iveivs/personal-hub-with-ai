import { isDate, parseLocalDateTime, recentDays } from '../../../shared/lib/dates';
export const SLEEP_TYPES = [{ value: 'night', label: 'Ночной' }, { value: 'nap', label: 'Утренний досып' }, { value: 'day', label: 'Днём' }] as const;
export type SleepType = typeof SLEEP_TYPES[number]['value'];
export type Rating = 1 | 2 | 3 | 4 | 5;
export interface SleepDraft { type: SleepType; start: string; end: string; quality: Rating | null; notes: string }
export interface SleepEntry extends SleepDraft { id: string; day: string; startMs: number; endMs: number }
export interface SleepData { entries: SleepEntry[]; trash: SleepEntry[] }
export const emptySleep = (): SleepData => ({ entries: [], trash: [] });
export function isRating(value: unknown): value is Rating { return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 5; }
function isWallDate(value: unknown): value is string { return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/.test(value) && isDate(value.slice(0, 10)); }
function isEntry(value: unknown): value is SleepEntry {
  if (!value || typeof value !== 'object') return false;
  const s = value as Record<string, unknown>;
  return typeof s.id === 'string' && !!s.id && SLEEP_TYPES.some(t => t.value === s.type)
    && isWallDate(s.start) && isWallDate(s.end) && s.day === s.end.slice(0, 10)
    && typeof s.startMs === 'number' && Number.isFinite(s.startMs) && typeof s.endMs === 'number' && Number.isFinite(s.endMs) && s.endMs > s.startMs
    && (s.quality === null || isRating(s.quality)) && typeof s.notes === 'string';
}
export function overlaps(a: SleepEntry, b: SleepEntry) { return a.startMs < b.endMs && b.startMs < a.endMs; }
export function isSleepData(value: unknown): value is SleepData {
  if (!value || typeof value !== 'object' || !('entries' in value) || !('trash' in value) || !Array.isArray(value.entries) || !Array.isArray(value.trash)) return false;
  const entries: unknown[] = value.entries, trash: unknown[] = value.trash;
  if (!entries.every(isEntry) || !trash.every(isEntry)) return false;
  if (new Set([...entries, ...trash].map(s => s.id)).size !== entries.length + trash.length) return false;
  const sorted = [...entries].sort((a,b) => a.startMs - b.startMs);
  return sorted.every((s,i) => i === 0 || !overlaps(s, sorted[i-1]));
}
export function makeSleepEntry(draft: SleepDraft, id: string, previous?: SleepEntry): SleepEntry {
  const startMs = previous?.start === draft.start ? previous.startMs : parseLocalDateTime(draft.start);
  const endMs = previous?.end === draft.end ? previous.endMs : parseLocalDateTime(draft.end);
  if (startMs === null || endMs === null || endMs <= startMs) throw new Error('Время пробуждения должно быть позже начала сна.');
  return { ...draft, id, day: draft.end.slice(0, 10), startMs, endMs, notes: draft.notes.trim() };
}
export function saveSleep(data: SleepData, draft: SleepDraft, id: string): SleepData {
  const entry = makeSleepEntry(draft, id, data.entries.find(s => s.id === id));
  if (data.trash.some(s => s.id === id) || data.entries.some(s => s.id !== id && overlaps(s, entry))) throw new Error('Этот отрезок пересекается с другой записью сна.');
  return { ...data, entries: [...data.entries.filter(s => s.id !== id), entry] };
}
export function trashSleep(data: SleepData, id: string): SleepData {
  const entry = data.entries.find(s => s.id === id);
  return entry ? { entries: data.entries.filter(s => s.id !== id), trash: [...data.trash, entry] } : data;
}
export function restoreSleep(data: SleepData, id: string): SleepData {
  const entry = data.trash.find(s => s.id === id);
  if (!entry || data.entries.some(s => overlaps(s, entry))) throw new Error('Нельзя восстановить пересекающийся отрезок.');
  return { entries: [...data.entries, entry], trash: data.trash.filter(s => s.id !== id) };
}
export const sleepMinutes = (s: SleepEntry) => (s.endMs - s.startMs) / 60000;
export const sleepOf = (entries: readonly SleepEntry[], day: string) => entries.filter(s => s.day === day).sort((a,b) => a.startMs - b.startMs);
export const sleepTotal = (entries: readonly SleepEntry[], day: string) => sleepOf(entries, day).reduce((total, s) => total + sleepMinutes(s), 0);
export function formatMinutes(value: number): string { const n = Math.round(value); return Math.floor(n / 60) + ' ч ' + String(n % 60).padStart(2, '0') + ' мин'; }
export function sleepStats(entries: readonly SleepEntry[], today: string) {
  const days = recentDays(today, 7).filter(day => entries.some(s => s.day === day));
  const nights = entries.filter(s => s.type === 'night' && days.includes(s.day));
  const times = nights.map(s => { const m = Number(s.start.slice(11,13)) * 60 + Number(s.start.slice(14,16)); return m < 720 ? m + 1440 : m; });
  const bed = times.length ? Math.round(times.reduce((a,b) => a+b, 0) / times.length) % 1440 : null;
  return { count: days.length, average: days.length ? days.reduce((sum,day) => sum + sleepTotal(entries,day), 0) / days.length : null, bedtime: bed === null ? null : String(Math.floor(bed / 60)).padStart(2,'0') + ':' + String(bed % 60).padStart(2,'0') };
}
