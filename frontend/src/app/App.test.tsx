import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { App } from './App';
import { routes } from './routes';

describe('application shell', () => {
  it('renders every navigation link and current page heading', () => {
    const markup = renderToStaticMarkup(<MemoryRouter initialEntries={['/sleep']}><App /></MemoryRouter>);
    for (const route of routes) expect(markup).toContain(`href="${route.path}"`);
    expect(markup).toMatch(/aria-current="page"[^>]*href="\/sleep"|href="\/sleep"[^>]*aria-current="page"/);
    expect(markup).toContain('Сон</h1>');
    expect(markup).toContain('Модуль ещё не перенесён');
  });
  it('does not present an unimplemented capture as usable', () => {
    const markup = renderToStaticMarkup(<MemoryRouter initialEntries={['/']}><App /></MemoryRouter>);
    expect(markup).toMatch(/<input[^>]*disabled/);
    expect(markup).toMatch(/<button[^>]*disabled[^>]*>Во Входящие<\/button>/);
  });
});
