export const routeGroups = [
  { id: 'calendar', routes: [{ path: '/calendar', label: 'Календарь', icon: '📅' }] },
  { id: 'gtd', routes: [
    { path: '/inbox', label: 'Входящие', icon: '📥' },
    { path: '/next', label: 'Следующие действия', icon: '▶️' },
    { path: '/waiting', label: 'Ожидание', icon: '⏳' },
    { path: '/projects', label: 'Проекты', icon: '📁' },
    { path: '/tasks/calendar', label: 'Календарные задачи', icon: '📅' },
    { path: '/notes', label: 'Заметки', icon: '📝' },
    { path: '/gtd-summary', label: 'Сводка GTD', icon: '📊' },
  ] },
  { id: 'archive', routes: [
    { path: '/someday', label: 'Когда-нибудь', icon: '💭' },
    { path: '/reference', label: 'Справка', icon: '📚' },
    { path: '/done', label: 'Сделано', icon: '✅' },
  ] },
  { id: 'health', routes: [
    { path: '/health', label: 'Здоровье', icon: '♡' },
    { path: '/sleep', label: 'Сон', icon: '🌙' },
    { path: '/nutrition', label: 'Питание', icon: '🍽' },
    { path: '/sport', label: 'Спорт', icon: '🏋️' },
  ] },
  { id: 'finance', routes: [{ path: '/finance', label: 'Финансы', icon: '💰' }] },
  { id: 'tools', routes: [
    { path: '/more', label: 'Ещё', icon: '⋯' },
    { path: '/today', label: 'Сегодня', icon: '☀️' },
    { path: '/review', label: 'Еженедельный обзор', icon: '🔁' },
    { path: '/help', label: 'Как это работает', icon: '❓' },
  ] },
] as const;

export type RouteDefinition = (typeof routeGroups)[number]['routes'][number];
export const routes = routeGroups.flatMap<RouteDefinition>(group => group.routes);
export const taskRoutes = routeGroups.filter(g=>g.id==='gtd'||g.id==='archive').flatMap<RouteDefinition>(g=>g.routes);
export const healthRoutes = routeGroups.find(g=>g.id==='health')!.routes;
export const moreRoutes = routeGroups.find(g=>g.id==='tools')!.routes.filter(r=>r.path!=='/more');
export const primarySections = [
  {id:'calendar',label:'Календарь',path:'/calendar'},
  {id:'tasks',label:'Задачи',path:'/gtd'},
  {id:'health',label:'Здоровье',path:'/health'},
  {id:'finance',label:'Финансы',path:'/finance'},
  {id:'more',label:'Ещё',path:'/more'},
] as const;
export type PrimarySection = (typeof primarySections)[number]['id'];
export function isTaskPath(path:string){return taskRoutes.some(r=>r.path===path);}
export function sectionOf(path:string):PrimarySection{
 if(path==='/gtd'||isTaskPath(path))return 'tasks';
 if(healthRoutes.some(r=>r.path===path))return 'health';
 if(path==='/finance')return 'finance';
 if(path==='/more'||moreRoutes.some(r=>r.path===path))return 'more';
 return 'calendar';
}
export const taskHome=(last:string)=>isTaskPath(last)?last:'/inbox';
