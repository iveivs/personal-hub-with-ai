import { describe, expect, it } from 'vitest';
import { routes, routeGroups } from './routes';

describe('navigation foundation', () => {
  it('contains every original module and the planned finance section, without duplicates', () => {
    const paths = routes.map(route => route.path);
    expect(new Set(paths).size).toBe(paths.length);
    expect(paths).toEqual(['/', '/inbox', '/next', '/calendar', '/waiting', '/projects', '/someday', '/reference', '/done', '/sleep', '/nutrition', '/sport', '/finance', '/review', '/help']);
  });
  it('has unique, nonempty groups', () => {
    expect(new Set(routeGroups.map(group => group.id)).size).toBe(routeGroups.length);
    expect(routeGroups.every(group => group.routes.length > 0)).toBe(true);
  });
});
