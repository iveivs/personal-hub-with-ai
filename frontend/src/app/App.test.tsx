import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { App } from './App';
import { routes } from './routes';

describe('application shell', () => {
  it('renders every navigation link and current page heading', () => {
    const markup = renderToStaticMarkup(<MemoryRouter initialEntries={['/finance']}><App /></MemoryRouter>);
    for (const route of routes) expect(markup).toContain(`href="${route.path}"`);
    expect(markup).toMatch(/aria-current="page"[^>]*href="\/finance"|href="\/finance"[^>]*aria-current="page"/);
    expect(markup).toContain('Финансы</h1>');
    expect(markup).toContain('Баланс периода');
    expect(markup).toContain('Новая операция');
  });
  it('renders a test-only capture with empty submission disabled', () => {
    const markup = renderToStaticMarkup(<MemoryRouter initialEntries={['/']}><App /></MemoryRouter>);
    expect(markup).toContain('aria-label="Быстрый ввод во Входящие"');
    expect(markup).toContain("Тестовая версия");
    expect(markup).toMatch(/<button[^>]*disabled[^>]*>Во Входящие<\/button>/);
  });
  it('does not present development renders as release builds', () => {
    const markup = renderToStaticMarkup(<MemoryRouter><App /></MemoryRouter>);
    expect(markup).not.toContain('data-build-version');
  });

});
