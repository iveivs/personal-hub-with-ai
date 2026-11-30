import { describe, expect, it } from 'vitest';
import { routes } from './routes';

describe('navigation foundation', () => {
  it('contains unique routes including all planned modules', () => {
    expect(new Set(routes.map(route => route.path)).size).toBe(routes.length);
    expect(routes.map(route => route.path)).toEqual(['/', '/gtd', '/sleep', '/nutrition', '/review', '/finance']);
  });
});
