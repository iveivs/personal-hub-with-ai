import {ApiError,apiClient,decodePage,objectValue} from '../../../shared/api/client';
import {isNote,type NoteCommand,type NoteReceipt,type NotePreview} from '../../../../../shared/gtd/notes';
export type Query={view:'live'|'trash';text?:string;tag?:string;after?:string};
const note=(v:unknown)=>{if(!isNote(v))throw new ApiError(502,'invalid_response');return v;};
export const notesKey=['gtd-notes'] as const;
export const readNotes=(query:Query,signal?:AbortSignal)=>apiClient.request('/api/v1/gtd/notes/read',decodePage(note),{method:'POST',body:query,signal});
export const writeNote=(cmd:NoteCommand)=>apiClient.request('/api/v1/gtd/notes/change',value=>{
 const r=objectValue(value),id=cmd.action.kind==='create'?cmd.operationId.toLowerCase():cmd.action.id;
 if(r.id!==id||!Number.isSafeInteger(r.version))throw new ApiError(502,'invalid_response');
 if(typeof r.confirmationToken==='string'&&typeof r.title==='string'&&Number.isSafeInteger(r.expiresAt)&&cmd.action.kind==='trash'&&!cmd.confirmationToken)return r as unknown as NotePreview;
 if(r.relatedId===null||typeof r.relatedId==='string')return r as unknown as NoteReceipt;
 throw new ApiError(502,'invalid_response');
},{method:'POST',body:cmd});
