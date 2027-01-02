export type NoteFields={title:string;text:string;tags:string[];taskId:string|null;projectId:string|null};
export type Note=NoteFields&{id:string;createdAt:number;version:number;deletedAt:number|null};
export type NoteAction=
 | {kind:'create';fields:NoteFields}
 | {kind:'edit';id:string;version:number;fields:NoteFields}
 | {kind:'trash';id:string;version:number}
 | {kind:'restore';id:string;version:number}
 | {kind:'createTask';id:string;version:number;title:string}
 | {kind:'createProject';id:string;version:number;title:string};
export type NoteCommand={operationId:string;action:NoteAction;confirmationToken?:string};
export type NoteReceipt={id:string;version:number;relatedId:string|null};
export type NotePreview={id:string;title:string;version:number;confirmationToken:string;expiresAt:number};
export const emptyNote=():NoteFields=>({title:'',text:'',tags:[],taskId:null,projectId:null});
export const normalized=(s:string)=>s.normalize('NFC').toLocaleLowerCase('ru-RU');
export const noteTitle=(n:Pick<NoteFields,'title'|'text'>)=>n.title.trim()||n.text.trim().split('\n')[0].slice(0,100);
export function noteFieldsValid(v:unknown):v is NoteFields{
 if(!v||typeof v!=='object')return false;
 const n=v as NoteFields;
 return typeof n.title==='string'&&n.title.length<=500&&typeof n.text==='string'&&n.text.length<=20000&&!!(n.title.trim()||n.text.trim())&&Array.isArray(n.tags)&&n.tags.length<=20&&n.tags.every(t=>typeof t==='string'&&t.trim()===t&&!!t&&!t.includes(',')&&t.length<=40)&&new Set(n.tags.map(normalized)).size===n.tags.length&&[n.taskId,n.projectId].every(x=>x===null||typeof x==='string'&&x.length>0&&x.length<=100);
}
export function isNote(v:unknown):v is Note{
 if(!noteFieldsValid(v))return false;
 const n=v as Note;
 return typeof n.id==='string'&&!!n.id&&Number.isSafeInteger(n.createdAt)&&Number.isSafeInteger(n.version)&&(n.deletedAt===null||Number.isSafeInteger(n.deletedAt));
}
export function matchesNote(n:Note,query:string,tag:string){return (!query||normalized(n.title+'\n'+n.text+'\n'+n.tags.join(' ')).includes(normalized(query.trim())))&&(!tag||n.tags.some(t=>normalized(t)===normalized(tag)));}
