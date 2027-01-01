import { describe, it, expect } from 'vitest';
import { monthDays, weekDays, fortnightDays, moveDate, scheduledTasks, taskSections } from './dates';
import type { Task } from '../gtd/model/task';
describe('calendar dates', () => {
  it('starts on Monday, respects leap years and crosses months', () => {
    expect(weekDays('2024-03-01')).toEqual(['2024-02-26','2024-02-27','2024-02-28','2024-02-29','2024-03-01','2024-03-02','2024-03-03']);
    expect(monthDays('2021-02-01')).toHaveLength(28);
    expect(monthDays('2020-08-01')).toHaveLength(42);
    expect(moveDate('2024-01-31','month',1)).toBe('2024-02-29');
    expect(moveDate('2024-12-31','day',1)).toBe('2025-01-01');
  });
  it('projects existing dated active tasks without copies', () => {
    const task = {id:'1',due:'2024-02-29',status:'calendar'} as Task;
    expect(scheduledTasks([task,{...task,id:'2',status:'done'}, {...task,id:'3',due:null}], '2024-02-29')).toEqual([task]);
  });
});

it('separates dated tasks, removes duplicate reserved task and shifts a fortnight',()=>{const t={id:'a',due:'2027-01-01',focus:'2027-01-01',status:'next'} as Task;expect(taskSections([t,{...t,id:'b',due:null}],'2027-01-01',new Set(['b']))).toEqual({due:[t],focus:[]});expect(fortnightDays('2027-01-01')).toHaveLength(14);expect(moveDate('2027-01-01','fortnight',1)).toBe('2027-01-15');});
