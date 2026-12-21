import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

export async function readBuildInfo(html) {
  const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
  const version = html.match(/<meta name="personalhub-version" content="([^"]+)"/)?.[1];
  const timestamp = html.match(/<meta name="personalhub-built-at" content="([^"]+)"/)?.[1];
  assert.equal(version, pkg.version, 'Build version must match frontend package.json');
  assert.match(timestamp ?? '', /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
  const date = new Date(timestamp);
  assert.equal(date.toISOString(), timestamp, 'Build timestamp must be a canonical UTC instant');
  const label = `Версия ${version} · ${date.toLocaleDateString('ru-RU', { timeZone: 'Europe/Moscow' })}, ${date.toLocaleTimeString('ru-RU', { timeZone: 'Europe/Moscow', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })} МСК`;
  return { version, timestamp, label };
}
