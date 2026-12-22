import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { MonthNavigator } from './MonthNavigator';

describe('MonthNavigator', () => {
  const props = { current: '2026-12', available: ['2026-11', '2026-11', '2027-01'], onChange: vi.fn() };

  it('associates the visible label with the native select and disables the future arrow', () => {
    const markup = renderToStaticMarkup(<MonthNavigator {...props} month={props.current} />);
    const id = markup.match(/<label for="([^"]+)">Месяц<\/label>/)?.[1];
    expect(id).toBeTruthy();
    expect(markup).toContain(`id="${id}"`);
    expect(markup).toMatch(/<select[^>]*aria-label="Месяц статистики"/);
    expect(markup).toMatch(/<button[^>]*aria-label="Предыдущий месяц"[^>]*>←<\/button>/);
    expect(markup).toMatch(/<button[^>]*aria-label="Следующий месяц"[^>]*disabled[^>]*>→<\/button>/);
    expect(markup.match(/value="2026-11"/g)).toHaveLength(1);
    expect(markup).not.toContain('2027-01');
    expect(markup).not.toContain('Текущий месяц');
  });

  it('keeps the previous selection and the reset action available for a past month', () => {
    const markup = renderToStaticMarkup(<MonthNavigator {...props} month="2026-10" />);
    expect(markup).toMatch(/<option value="2026-10" selected="">/);
    expect(markup).not.toContain('disabled');
    expect(markup).toContain('Текущий месяц');
  });
});
