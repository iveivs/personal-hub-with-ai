import { expect, it } from 'vitest';
import { patchMetric, isMetricsData } from './metrics';
it('patches one date without erasing other fields or dates', () => {
  const data = patchMetric({},'2026-01-01',{energy:4});
  const next = patchMetric(data,'2026-01-01',{wellbeing:'Хорошо'});
  expect(next['2026-01-01']).toEqual({energy:4,wellbeing:'Хорошо',summary:''});
  expect(data['2026-01-01'].wellbeing).toBe('');
  expect(() => patchMetric(data,'2026-01-01',{energy:6})).toThrow();
  expect(isMetricsData(next)).toBe(true);
});
