export function isDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value + 'T00:00:00Z');
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function localDate(date = new Date()): string {
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
}
export function shiftDate(date: string, days: number): string {
  const d = new Date(date + 'T12:00:00');
  d.setDate(d.getDate() + days);
  return localDate(d);
}

export function recentDays(today: string, count: number): string[] {
  return Array.from({ length: count }, (_, i) => shiftDate(today, i - count + 1));
}
export function localDateTime(date: Date): string {
  return localDate(date) + 'T' + String(date.getHours()).padStart(2, '0') + ':' + String(date.getMinutes()).padStart(2, '0');
}
export function parseLocalDateTime(value: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value) || !isDate(value.slice(0, 10))) return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && localDateTime(date) === value ? date.getTime() : null;
}

export function shiftMonth(month: string, offset: number): string {
  const date = new Date(month + '-01T12:00:00');
  date.setMonth(date.getMonth() + offset);
  return localDate(date).slice(0, 7);
}
export function monthLabel(month: string): string {
  return new Date(month + '-01T12:00:00').toLocaleDateString('ru-RU', {month:'long',year:'numeric'});
}
