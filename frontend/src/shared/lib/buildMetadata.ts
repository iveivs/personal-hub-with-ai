/** Called once by the build configuration, never by the running application. */
export function createBuildMetadata(version: string, builtAt: Date) {
  if (!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version)) {
    throw new Error('Invalid application SemVer');
  }
  const timestamp = builtAt.toISOString();
  const parts = new Intl.DateTimeFormat('ru-RU', {
    timeZone: 'Europe/Moscow', day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(builtAt);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find(p => p.type === type)?.value;
  const label = `Версия ${version} · ${part('day')}.${part('month')}.${part('year')}, ${part('hour')}:${part('minute')} МСК`;
  return { version, timestamp, label };
}
