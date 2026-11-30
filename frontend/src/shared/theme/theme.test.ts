import { describe, expect, it } from 'vitest';
import { nextTheme, parseTheme } from './theme';

describe('theme preference', () => {
  it('accepts existing saved light and dark themes', () => {
    expect(parseTheme('light')).toBe('light');
    expect(parseTheme('dark')).toBe('dark');
  });
  it('defaults to the system preference for unknown values', () => {
    expect(parseTheme(null)).toBe('system');
    expect(parseTheme('invalid')).toBe('system');
  });
  it('cycles all three preferences', () => {
    expect(nextTheme('system')).toBe('light');
    expect(nextTheme('light')).toBe('dark');
    expect(nextTheme('dark')).toBe('system');
  });
});
