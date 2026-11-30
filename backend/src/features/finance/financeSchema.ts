import {z} from 'zod';
import {daySchema} from '../../shared/validation';
import type {DiaryDefinition} from '../diary/diaryRepository';
export const financeSchema=z.object({
 date:daySchema,direction:z.enum(['income','expense']),
 amountMinor:z.number().int().min(1).max(10000000000),
 category:z.string().transform(s=>s.trim().replace(/\s+/gu,' ').normalize('NFC')).pipe(z.string().min(1).max(80)),
 title:z.string().trim().min(1).max(250),notes:z.string().trim().max(10000)
}).strict();
export type FinanceFields=z.infer<typeof financeSchema>;
export const financeDefinition:DiaryDefinition<FinanceFields>={
 table:'finance_entries',dateColumn:'date',
 columns:{date:'date',direction:'direction',amountMinor:'amount_minor',category:'category',title:'title',notes:'notes'}
};
