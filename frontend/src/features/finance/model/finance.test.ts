import {describe,it,expect} from 'vitest';
import {financeMoscowDay,parseMoney,emptyFinance,saveEntry,financeMonth,financeTotals,categoryTotals,trashEntry,restoreEntry,isFinanceData} from './finance';
const draft={date:'2026-01-31',direction:'expense' as const,amountMinor:1010,category:' Test   category ',title:'Test',notes:''};
describe('cash flow ledger',()=>{
 it('parses exact minor units without floating point rounding',()=>{
  expect(parseMoney('10,01')).toBe(1001);expect(parseMoney('0.10')+parseMoney('0.20')).toBe(30);
  for(const value of ['0','-1','1.001','1e3','100000000.01',''])expect(()=>parseMoney(value)).toThrow();
 });
 it('filters months, counts signed cash flow and normalizes category groups',()=>{
  let d=saveEntry(emptyFinance(),draft,'a');
  d=saveEntry(d,{...draft,amountMinor:990,category:'test category'},'b');
  d=saveEntry(d,{...draft,amountMinor:3000,direction:'income'},'c');
  d=saveEntry(d,{...draft,date:'2026-02-01'},'d');
  const month=financeMonth(d.entries,'2026-01');
  expect(financeTotals(month)).toEqual({income:3000,expense:2000,balance:1000,count:3});
  expect(categoryTotals(month,'expense')).toEqual([{name:'Test category',amountMinor:2000,count:2}]);
  expect(isFinanceData(d)).toBe(true);
 });
 it('edits, trashes and restores without duplicates',()=>{
  const d=saveEntry(emptyFinance(),draft,'a'),edited=saveEntry(d,{...draft,amountMinor:2000},'a');
  expect(edited.entries).toHaveLength(1);
  expect(financeTotals(trashEntry(edited,'a').entries).balance).toBe(0);
  expect(restoreEntry(trashEntry(edited,'a'),'a')).toEqual(edited);
 });
});

it('uses Moscow date on both sides of UTC midnight',()=>{expect(financeMoscowDay(new Date('2026-12-29T21:15:00Z'))).toBe('2026-12-30');expect(financeMoscowDay(new Date('2026-12-29T20:59:00Z'))).toBe('2026-12-29');});
