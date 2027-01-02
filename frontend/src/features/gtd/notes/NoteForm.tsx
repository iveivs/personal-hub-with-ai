import {useRef,useState,type FormEvent} from 'react';
import {useMutation,useQueryClient} from '@tanstack/react-query';
import {Button} from '../../../shared/ui/Button';
import {Actions,Field,TextInput,TextArea,Select,Stack,Notice} from '../../../shared/ui/Primitives';
import {useTasks} from '../model/TaskProvider';
import {emptyNote,noteFieldsValid,noteTitle,type Note,type NoteAction,type NoteCommand,type NoteFields,type NotePreview} from '../../../../../shared/gtd/notes';
import {notesKey,writeNote} from './api';
import {workspaceError,workspaceKey} from '../model/useRemoteWorkspace';
export function NoteForm({note,onDone,onCancel}:{note?:Note;onDone:()=>void;onCancel?:()=>void}){
 const state=useTasks(),qc=useQueryClient();
 const initial=note?{title:note.title,text:note.text,tags:note.tags,taskId:note.taskId,projectId:note.projectId}:emptyNote();
 const [fields,setFields]=useState<NoteFields>(initial),[tags,setTags]=useState(initial.tags.join(', ')),[title,setTitle]=useState(note?noteTitle(note):'');
 const [error,setError]=useState(''),[pending,setPending]=useState<{cmd:NoteCommand;preview:NotePreview}|null>(null);
 const [busy,setBusy]=useState(false),lock=useRef(false),retry=useRef<{signature:string;cmd:NoteCommand}|null>(null);
 const mutation=useMutation({mutationKey:['workspace','write'],retry:false,networkMode:'always',mutationFn:writeNote});
 const draft={...fields,tags:tags.split(',').map(t=>t.trim()).filter(Boolean)};
 const dirty=JSON.stringify(draft)!==JSON.stringify(initial);
 async function execute(action:NoteAction,confirm=false){
  if(lock.current)return;
  lock.current=true;setBusy(true);setError('');
  const signature=JSON.stringify(action);
  const cmd=confirm&&pending?{...pending.cmd,confirmationToken:pending.preview.confirmationToken}:retry.current?.signature===signature?retry.current.cmd:{operationId:crypto.randomUUID(),action};
  retry.current={signature,cmd};
  try{
   const result=state.mode==='preview'?state.noteChange?.(cmd):await mutation.mutateAsync(cmd);
   if(!result)throw Error('not_saved');
   if('confirmationToken' in result){setPending({cmd,preview:result});return;}
   if(state.mode==='server')await Promise.all([qc.invalidateQueries({queryKey:notesKey}),qc.invalidateQueries({queryKey:workspaceKey})]);
   retry.current=null;onDone();
  }catch(e){setError(workspaceError(e));}
  finally{lock.current=false;setBusy(false);}
 }
 function save(e:FormEvent){e.preventDefault();if(!noteFieldsValid(draft)){setError('Заполни название или текст; теги — до 20 уникальных названий через запятую (до 40 символов).');return;}void execute(note?{kind:'edit',id:note.id,version:note.version,fields:draft}:{kind:'create',fields:draft});}
 if(note?.deletedAt)return <Stack><h3>{noteTitle(note)}</h3><p>{note.text}</p><Actions><Button disabled={busy} onClick={()=>void execute({kind:'restore',id:note.id,version:note.version})}>Восстановить заметку</Button>{onCancel&&<Button disabled={busy} onClick={onCancel}>Закрыть</Button>}</Actions>{error&&<Notice tone="failure">{error}</Notice>}</Stack>;
 return <form onSubmit={save}><Stack>
 {pending?<><Notice tone="warning">Переместить в корзину «{pending.preview.title}»? Связанные задача и проект останутся.</Notice><Actions><Button variant="danger" disabled={busy} onClick={()=>void execute(pending.cmd.action,true)}>Подтвердить удаление заметки</Button><Button disabled={busy} onClick={()=>{setPending(null);retry.current=null;}}>Отмена</Button></Actions></>:<>
 <Field label="Название заметки">{p=><TextInput {...p} aria-label="Название заметки" maxLength={500} value={fields.title} onChange={e=>setFields({...fields,title:e.target.value})}/>}</Field>
 <Field label="Текст заметки">{p=><TextArea {...p} aria-label="Текст заметки" rows={6} maxLength={20000} value={fields.text} onChange={e=>setFields({...fields,text:e.target.value})}/>}</Field>
 <Field label="Теги" hint="Через запятую">{p=><TextInput {...p} aria-label="Теги заметки" value={tags} onChange={e=>setTags(e.target.value)}/>}</Field>
 <details><summary>Связи с GTD</summary><Stack>
 <Field label="Связанная задача">{p=><Select {...p} value={fields.taskId??''} onChange={e=>setFields({...fields,taskId:e.target.value||null})}><option value="">Нет</option>{fields.taskId&&!state.tasks.some(t=>t.id===fields.taskId)&&<option value={fields.taskId}>Задача в корзине или недоступна</option>}{state.tasks.map(t=><option key={t.id} value={t.id}>{t.title}</option>)}</Select>}</Field>
 <Field label="Связанный проект">{p=><Select {...p} value={fields.projectId??''} onChange={e=>setFields({...fields,projectId:e.target.value||null})}><option value="">Нет</option>{fields.projectId&&!state.projects?.some(t=>t.id===fields.projectId)&&<option value={fields.projectId}>Проект недоступен</option>}{state.projects?.map(t=><option key={t.id} value={t.id}>{t.title}</option>)}</Select>}</Field>
 {note&&(!note.taskId||!note.projectId)&&<><Field label="Название новой задачи или проекта" hint={dirty?'Сначала сохрани изменение заметки.':'Исходный текст останется в заметке.'}>{p=><TextInput {...p} value={title} maxLength={500} onChange={e=>setTitle(e.target.value)}/>}</Field><Actions>
 {!note.taskId&&<Button disabled={busy||dirty||!title.trim()} onClick={()=>void execute({kind:'createTask',id:note.id,version:note.version,title:title.trim()})}>Создать связанную задачу</Button>}
 {!note.projectId&&<Button disabled={busy||dirty||!title.trim()} onClick={()=>void execute({kind:'createProject',id:note.id,version:note.version,title:title.trim()})}>Создать связанный проект</Button>}</Actions></>}
 </Stack></details>
 <Actions><Button type="submit" variant="primary" disabled={busy||!(fields.title.trim()||fields.text.trim())}>Сохранить заметку</Button>{onCancel&&<Button disabled={busy} onClick={onCancel}>Отмена</Button>}{note&&<Button variant="danger" disabled={busy||dirty} onClick={()=>void execute({kind:'trash',id:note.id,version:note.version})}>В корзину</Button>}</Actions></>}
 {busy&&<p role="status">Сохранение…</p>}{error&&<Notice tone="failure">{error}</Notice>}
 </Stack></form>;
}
