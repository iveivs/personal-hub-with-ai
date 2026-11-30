export const routeGroups = [
  { id: 'today', routes: [{ path: '/', label: 'Сегодня', icon: '☀️' }] },
  { id: 'gtd', routes: [
    { path: '/inbox', label: 'Входящие', icon: '📥' },
    { path: '/next', label: 'Следующие действия', icon: '▶️' },
    { path: '/calendar', label: 'Календарь', icon: '📅' },
    { path: '/waiting', label: 'Ожидание', icon: '⏳' },
    { path: '/projects', label: 'Проекты', icon: '📁' },
  ] },
  { id: 'archive', routes: [
    { path: '/someday', label: 'Когда-нибудь', icon: '💭' },
    { path: '/reference', label: 'Справка', icon: '📚' },
    { path: '/done', label: 'Сделано', icon: '✅' },
  ] },
  { id: 'diary', routes: [
    { path: '/sleep', label: 'Сон', icon: '🌙' },
    { path: '/nutrition', label: 'Питание', icon: '🍽' },
    { path: '/sport', label: 'Спорт', icon: '🏋️' },
    { path: '/finance', label: 'Финансы', icon: '💰' },
  ] },
  { id: 'tools', routes: [
    { path: '/review', label: 'Еженедельный обзор', icon: '🔁' },
    { path: '/help', label: 'Как это работает', icon: '❓' },
  ] },
] as const;

export type RouteDefinition = (typeof routeGroups)[number]['routes'][number];
export const routes = routeGroups.flatMap<RouteDefinition>(group => group.routes);
