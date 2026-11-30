import {createDiaryApi,type DiaryContract} from '../../../shared/api/diary';
import {ApiError} from '../../../shared/api/client';
import {isEntry,isFinanceData,cleanCategory,type FinanceEntry,type FinanceDraft} from '../model/finance';
export const financeContract:DiaryContract<FinanceEntry,FinanceDraft>={
 kind:'finance',validate:isFinanceData,
 decodeEntry:value=>{if(!isEntry(value))throw new ApiError(502,'invalid_response');return value;},
 encodeDraft:d=>({date:d.date,direction:d.direction,amountMinor:d.amountMinor,category:cleanCategory(d.category),title:d.title.trim(),notes:d.notes.trim()})
};
export const remoteFinance=createDiaryApi(financeContract);
