import { describe, expect, it } from 'vitest';
import { routes, routeGroups, primarySections, sectionOf, taskHome } from './routes';
describe('DS 2.0 navigation foundation',()=>{
 it('keeps original deep links and adds real health/today/more screens',()=>{
  const paths=routes.map(r=>r.path);
  expect(new Set(paths).size).toBe(paths.length);
  expect(paths.sort()).toEqual(['/calendar','/inbox','/next','/waiting','/projects','/tasks/calendar','/notes','/gtd-summary','/someday','/reference','/done','/health','/sleep','/nutrition','/sport','/finance','/more','/today','/review','/help'].sort());
  expect(new Set(routeGroups.map(g=>g.id)).size).toBe(routeGroups.length);
 });
 it('has five primary sections and safely maps child and prior routes',()=>{
  expect(primarySections.map(s=>s.id)).toEqual(['calendar','tasks','health','finance','more']);
  expect(['/','/calendar','/gtd','/tasks/calendar','/reference','/sleep','/nutrition','/sport','/finance','/today','/review','/help'].map(sectionOf)).toEqual(['calendar','calendar','tasks','tasks','tasks','health','health','health','finance','more','more','more']);
  expect(taskHome('/projects')).toBe('/projects');expect(taskHome('/finance')).toBe('/inbox');expect(taskHome('https://example.invalid')).toBe('/inbox');
 });
});
