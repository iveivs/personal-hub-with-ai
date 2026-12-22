import { describe, expect, it } from 'vitest';
import { createBuildMetadata } from './buildMetadata';

describe('build metadata', () => {
  it('uses the supplied build instant and Moscow time across midnight', () => {
    expect(createBuildMetadata('0.1.1', new Date('2026-12-21T21:05:45.000Z'))).toEqual({
      version: '0.1.1',
      timestamp: '2026-12-21T21:05:45.000Z',
      label: 'Версия 0.1.1 · 22.12.2026, 00:05 МСК',
    });
  });
  it('rejects invalid versions and invalid build instants', () => {
    expect(() => createBuildMetadata('latest', new Date())).toThrow();
    expect(() => createBuildMetadata('0.1.1', new Date(NaN))).toThrow();
  });
});
