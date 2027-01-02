import {useState,type FormEvent} from 'react';
import {useQuery} from '@tanstack/react-query';
import {PageHeading} from '../shared/ui/PageHeading';
import {Button} from '../shared/ui/Button';
import {Actions,Field,TextInput,Panel,Stack,Notice} from '../shared/ui/Primitives';
import {useTasks} from '../features/gtd/model/TaskProvider';
import {NoteForm} from '../features/gtd/notes/NoteForm';
import {notesKey,readNotes,type Query} from '../features/gtd/notes/api';
import {matchesNote,noteTitle,type Note} from '../../../shared/gtd/notes';
import {moscowDay} from '../../../shared/gtd/model';
import styles from './GtdStageC.module.css';
export function NotesPage(){
 const state=useTasks(),[text,setText]=useState(''),[tag,setTag]=useState(''),[q,setQ]=useState<Query>({view:'live'}),[pages,setPages]=useState<(string|undefined)[]>([]),[editor,setEditor]=useState<Note|'new'|null>(null),[notice,setNotice]=useState('');
 const remote=useQuery({queryKey:[...notesKey,q],queryFn:({signal})=>readNotes(q,signal),enabled:state.mode==='server',retry:false,networkMode:'always'});
 const preview=(state.notes??[]).filter(n=>(q.view==='trash')===(n.deletedAt!==null)&&matchesNote(n,q.text??'',q.tag??'')).sort((a,b)=>b.createdAt-a.createdAt);
 const items=state.mode==='server'?remote.data?.items:preview;
 function filter(event:FormEvent){event.preventDefault();setPages([]);setQ({view:q.view,...(text.trim()?{text:text.trim()}:{}),...(tag.trim()?{tag:tag.trim()}:{} )});}
 function view(v:'live'|'trash'){setPages([]);setQ({...q,view:v,after:undefined});setEditor(null);}
 return <section><PageHeading title="Заметки" icon="📝"/><Stack>
 <Actions><Button variant="primary" onClick={()=>{setEditor('new');setNotice('');}}>+ Заметка</Button><Button aria-pressed={q.view==='live'} onClick={()=>view('live')}>Заметки</Button><Button aria-pressed={q.view==='trash'} onClick={()=>view('trash')}>Корзина заметок</Button></Actions>
 {editor&&<Panel><h2>{editor==='new'?'Новая заметка':noteTitle(editor)}</h2><NoteForm key={editor==='new'?'new':editor.id} note={editor==='new'?undefined:editor} onDone={()=>{setEditor(null);setNotice('Изменение сохранено.');}} onCancel={()=>setEditor(null)}/></Panel>}
 {notice&&<Notice tone="success">{notice}</Notice>}
 <Panel><form onSubmit={filter}><Stack><Field label="Поиск заметок">{p=><TextInput {...p} aria-label="Поиск заметок" value={text} onChange={e=>setText(e.target.value)}/>}</Field><Field label="Фильтр по тегу">{p=><TextInput {...p} aria-label="Фильтр по тегу" value={tag} onChange={e=>setTag(e.target.value)}/>}</Field><Actions><Button type="submit">Найти заметки</Button></Actions></Stack></form></Panel>
 {state.mode==='server'&&remote.isPending?<p role="status">Загружаем заметки…</p>:state.mode==='server'&&remote.isError?<Notice tone="failure">Не удалось загрузить заметки. <Button onClick={()=>void remote.refetch()}>Повторить</Button></Notice>:state.mode==='preview'&&state.error?<Notice tone="failure">{state.error}</Notice>:items?.length?<ul data-stage-c-notes className={styles.notes}>{items.map(n=><li key={n.id}><button className={styles.noteButton} onClick={()=>{setEditor(n);setNotice('');}}><strong>{noteTitle(n)}</strong><span>{moscowDay(n.createdAt)}{n.tags.length?' · '+n.tags.join(' · '):''}</span>{n.text&&<span className={styles.excerpt}>{n.text}</span>}</button>{n.taskId&&<p>Задача: {state.tasks.find(t=>t.id===n.taskId)?.title??'В корзине или недоступна'}</p>}{n.projectId&&<p>Проект: {state.projects?.find(t=>t.id===n.projectId)?.title??'Недоступен'}</p>}</li>)}</ul>:<p>Нет заметок по выбранным условиям.</p>}
 {state.mode==='server'&&<Actions>{pages.length>0&&<Button onClick={()=>{setQ({...q,after:pages.at(-1)});setPages(p=>p.slice(0,-1));}}>Назад</Button>}{remote.data?.nextCursor&&<Button onClick={()=>{setPages(p=>[...p,q.after]);setQ({...q,after:remote.data!.nextCursor!});}}>Ещё заметки</Button>}</Actions>}
 </Stack></section>;
}
