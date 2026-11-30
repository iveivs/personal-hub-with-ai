import { isDate } from '../../../shared/lib/dates';
export interface DailyMetric { energy: number | null; wellbeing: string; summary: string }
export type MetricsData = Record<string, DailyMetric>;
export const emptyMetrics = (): MetricsData => ({});
export const emptyMetric = (): DailyMetric => ({ energy: null, wellbeing: '', summary: '' });
export function isMetricsData(value: unknown): value is MetricsData {
  return !!value && typeof value === 'object' && !Array.isArray(value) && Object.entries(value).every(([day, item]) => isDate(day) && !!item && typeof item === 'object' && (item.energy === null || (Number.isInteger(item.energy) && item.energy >= 1 && item.energy <= 5)) && typeof item.wellbeing === 'string' && typeof item.summary === 'string');
}
export function patchMetric(data: MetricsData, day: string, patch: Partial<DailyMetric>): MetricsData {
  if (!isDate(day)) throw new Error('Invalid day');
  const next = { ...data, [day]: { ...(data[day] ?? emptyMetric()), ...patch } };
  if (!isMetricsData(next)) throw new Error('Invalid metric');
  return next;
}
