import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Button } from './Button';
import { Field, TextInput, Select, TextArea, Checkbox, Notice, LoadingState, DataTable, Panel, Stack, Actions } from './Primitives';

describe('design system semantics', () => {
  it('connects label, hint and error to the native field using unique identifiers', () => {
    const markup = renderToStaticMarkup(<>
      <Field label="Название" hint="Подсказка" error="Ошибка">{props => <TextInput {...props} required />}</Field>
      <Field label="Описание">{props => <TextArea {...props} />}</Field>
    </>);
    const ids = [...markup.matchAll(/<label for="([^"]+)"/g)].map(match => match[1]);
    expect(ids).toHaveLength(2);
    expect(ids[0]).not.toBe(ids[1]);
    expect(markup).toContain(`id="${ids[0]}"`);
    expect(markup).toContain(`id="${ids[1]}"`);
    expect(markup).toContain(`aria-describedby="${ids[0]}-hint ${ids[0]}-error"`);
    expect(markup).toContain('aria-invalid="true"');
    expect(markup).toContain(`id="${ids[0]}-hint"`);
    expect(markup).toContain(`id="${ids[0]}-error"`);
    expect(markup.match(/aria-invalid=/g)).toHaveLength(1);
  });
  it('preserves native form controls, disabled state and explicit submit behavior', () => {
    const markup = renderToStaticMarkup(<Panel><Stack><Select name="kind"><option value="a">A</option></Select>
      <Checkbox label="Выбрать" name="check" defaultChecked />
      <Actions><Button disabled>Отмена</Button><Button type="submit" variant="primary">Сохранить</Button></Actions>
    </Stack></Panel>);
    expect(markup).toContain('<section');
    expect(markup).toContain('<select');
    expect(markup).toContain('type="checkbox"');
    expect(markup).toMatch(/<button[^>]*type="button"[^>]*disabled[^>]*>/);
    expect(markup).toMatch(/<button[^>]*type="submit"[^>]*>/);
  });
  it('renders meaningful feedback and a native table', () => {
    const markup = renderToStaticMarkup(<><Notice tone="failure">Ошибка</Notice><Notice tone="success">Готово</Notice>
      <LoadingState /><DataTable><caption>Данные</caption><thead><tr><th scope="col">Имя</th></tr></thead><tbody><tr><td>Тест</td></tr></tbody></DataTable></>);
    expect(markup).toMatch(/role="alert"[^>]*>Ошибка/);
    expect(markup).toMatch(/role="status"[^>]*>Готово/);
    expect(markup).toMatch(/role="status"[^>]*>Загрузка/);
    expect(markup).toContain('<table');
    expect(markup).toContain('<caption>Данные</caption>');
    expect(markup).toContain('<th scope="col">Имя</th>');
  });
});
