import { describe, it, expect } from 'vitest';
import { emptySleep, saveSleep, sleepTotal, sleepStats, trashSleep, restoreSleep, makeSleepEntry, isSleepData, type SleepDraft } from './sleep';
const night: SleepDraft = { type: 'night', start: '2026-01-10T23:30', end: '2026-01-11T07:30', quality: 4, notes: '' };
describe('sleep diary', () => {
  it('attributes overnight sleep to wake date and adds separate nap', () => {
    const data = saveSleep(saveSleep(emptySleep(),night,'a'),{...night,type:'nap',start:'2026-01-11T09:00',end:'2026-01-11T10:30'},'b');
    expect(sleepTotal(data.entries,'2026-01-11')).toBe(570);
    expect(sleepTotal(data.entries,'2026-01-10')).toBe(0);
    expect(sleepStats(data.entries,'2026-01-11')).toEqual({count:1,average:570,bedtime:'23:30'});
    expect(isSleepData(data)).toBe(true);
  });
  it('rejects reversed, invalid and overlapping intervals', () => {
    expect(() => makeSleepEntry({...night,end:night.start},'a')).toThrow();
    expect(() => makeSleepEntry({...night,start:'2026-02-30T23:30'},'a')).toThrow();
    expect(() => saveSleep(saveSleep(emptySleep(),night,'a'),night,'b')).toThrow();
  });
  it('preserves duration on note editing and allows restoring a deleted entry', () => {
    const data = saveSleep(emptySleep(),night,'a');
    const edited = saveSleep(data,{...night,notes:'Отлично'},'a');
    expect(edited.entries[0].startMs).toBe(data.entries[0].startMs);
    const removed = trashSleep(edited,'a');
    expect(removed.entries).toEqual([]);
    expect(restoreSleep(removed,'a').entries).toEqual(edited.entries);
    expect(() => restoreSleep(saveSleep(removed,night,'b'),'a')).toThrow();
  });
  it('does not count missing days as zero and handles midnight bedtime', () => {
    const data = saveSleep(saveSleep(emptySleep(),night,'a'),{...night,start:'2026-01-12T00:30',end:'2026-01-12T08:30'},'b');
    expect(sleepStats(data.entries,'2026-01-12')).toEqual({count:2,average:480,bedtime:'00:00'});
    expect(sleepStats([], '2026-01-12').average).toBeNull();
  });
});
