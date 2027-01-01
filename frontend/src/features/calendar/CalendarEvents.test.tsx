import {describe,it,expect} from 'vitest';
import {renderToStaticMarkup} from 'react-dom/server';
import {EventList,groupEvents} from './CalendarEvents';
import type {Occurrence,TyuttoriSource} from '../../../../shared/calendar/model';
const source:TyuttoriSource={kind:'tyuttori',workspaceId:'w',id:'1',sourceLessonId:'row',studentId:'s',studentName:'Synthetic A',startsAt:'2027-01-01T10:00:00.000Z',endsAt:'2027-01-01T11:00:00.000Z',updatedAt:'2027-01-01T09:00:00.000Z',timezone:'UTC',lessonType:'regular',status:'scheduled',location:null,seriesId:null,groupSessionId:'g',doubleLessonId:null};
const item:Occurrence={source,seriesId:'1',ordinal:0,fields:{title:'Tyuttori',notes:'',allDay:false,start:'2027-01-01T10:00',end:'2027-01-01T11:00',timezone:'UTC'},recurring:false,startDay:'2027-01-01',endDay:'2027-01-01',startMs:Date.parse(source.startsAt),endMs:Date.parse(source.endsAt)};
describe('external calendar presentation',()=>{
 it('groups participants while keeping exact items; renders read-only details and manual editor independently',()=>{
  const other={...item,seriesId:'2',source:{...source,id:'2',studentName:'Synthetic B'}};
  const manual={...item,seriesId:'manual',source:undefined,fields:{...item.fields,title:'Manual'}};
  const grouped=groupEvents([item,other,manual]);expect(grouped.map(g=>g.length)).toEqual([2,1]);
  const html=renderToStaticMarkup(<EventList items={[item,other,manual]} day="2027-01-01" onEdit={()=>{throw Error('unexpected')}}/>);
  expect(html).toContain('aria-label="Из Tyuttori"');expect(html).toContain('Synthetic A, Synthetic B');expect(html).toContain('<details');expect(html.match(/<button/g)).toHaveLength(1);
 });
});
