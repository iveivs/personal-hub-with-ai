import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { App } from './App';
import { QueryClient,QueryClientProvider } from '@tanstack/react-query';
const render=(path:string)=>renderToStaticMarkup(<QueryClientProvider client={new QueryClient()}><MemoryRouter initialEntries={[path]}><App/></MemoryRouter></QueryClientProvider>);
describe('DS 2.0 application shell',()=>{
 it('renders five links and finance without changing the form',()=>{
  const markup=render('/finance');
  for(const path of ['/calendar','/inbox','/health','/finance','/more'])expect(markup).toContain(`href="${path}"`);
  expect(markup).toMatch(/aria-current="page"[^>]*href="\/finance"|href="\/finance"[^>]*aria-current="page"/);
  expect(markup).toContain('Финансы</h1>');expect(markup).toContain('Баланс периода');expect(markup).toContain('Новая операция');
 });
 it('retains quick capture and all GTD lists',()=>{
  const markup=render('/inbox');
  for(const path of ['/inbox','/next','/waiting','/projects','/tasks/calendar','/someday','/reference','/done'])expect(markup).toContain(`href="${path}"`);
  expect(markup).toContain('aria-label="Быстрый ввод во Входящие"');expect(markup).toContain('Тестовая версия');
  expect(markup).toMatch(/<button[^>]*disabled[^>]*>Во Входящие<\/button>/);
 });
 it('shows separate health modules and original Today page from More',()=>{
  const health=render('/health');
  for(const path of ['/sleep','/nutrition','/sport'])expect(health).toContain(`href="${path}"`);
  expect(health).toContain('Записать сон');expect(health).toContain('Записать питание');expect(health).toContain('Записать активность');
  const more=render('/more');
  for(const path of ['/today','/review','/help'])expect(more).toContain(`href="${path}"`);
  expect(render('/today')).toContain('Самочувствие');
 });
 it('does not present development renders as release builds',()=>expect(render('/calendar')).not.toContain('data-build-version'));
});
