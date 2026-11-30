import type { TaskSnapshot } from './tags';
import { getProjects, projectMoving } from './workspace';

export const REVIEW_STEPS = [
  { id: 'collect', phase: 'Очистить', title: 'Собрать всё в одно место', text: 'Бумажки, заметки в телефоне, сообщения и открытые вкладки. Всё, что требует внимания, запиши во Входящие.' },
  { id: 'mind', phase: 'Очистить', title: 'Выгрузить голову', text: 'Пробегись по сферам: работа, школа, дом, здоровье, деньги, люди, обещания.' },
  { id: 'inbox', phase: 'Очистить', title: 'Разобрать Входящие до нуля', text: 'Используй мастер разбора.', route: '/inbox' },
  { id: 'calendar', phase: 'Актуализировать', title: 'Посмотреть календарь', text: 'Прошлая неделя: остались ли хвосты? Следующие две недели: что подготовить заранее?', route: '/calendar' },
  { id: 'next', phase: 'Актуализировать', title: 'Пройтись по Следующим действиям', text: 'Отметь сделанное, убери неактуальное. Каждая задача должна быть понятным физическим действием.', route: '/next' },
  { id: 'waiting', phase: 'Актуализировать', title: 'Проверить Ожидание', text: 'Кому пора напомнить?', route: '/waiting' },
  { id: 'projects', phase: 'Актуализировать', title: 'Проверить проекты', text: 'У каждого активного проекта должно быть следующее действие. Закрой завершённые.', route: '/projects' },
  { id: 'someday', phase: 'Подумать', title: 'Просмотреть «Когда-нибудь»', text: 'Что-то пора начать? Что-то уже неактуально?', route: '/someday' },
  { id: 'new', phase: 'Подумать', title: 'Новые идеи', text: 'Что хочется начать? Запиши во Входящие.' },
] as const;
export type ReviewStepId = typeof REVIEW_STEPS[number]['id'];
export interface Review { checks: Partial<Record<ReviewStepId, boolean>>; lastDone: number | null }
export const getReview = (snapshot: TaskSnapshot): Review => snapshot.review ?? { checks: {}, lastDone: null };
export function reviewCount(review: Review): number { return REVIEW_STEPS.filter(step => review.checks[step.id]).length; }
export function reviewOverdue(review: Review, now: number): boolean { return review.lastDone === null || now - review.lastDone >= 7 * 86400000; }
export function toggleReviewStep(review: Review, id: ReviewStepId): Review { return { ...review, checks: { ...review.checks, [id]: !review.checks[id] } }; }
export function finishReview(review: Review, now: number): Review {
  if (reviewCount(review) !== REVIEW_STEPS.length) throw new Error('Review incomplete');
  return { checks: {}, lastDone: now };
}
export function reviewCounts(snapshot: TaskSnapshot): Partial<Record<ReviewStepId, number>> {
  const count = (status: string) => snapshot.tasks.filter(task => task.status === status).length;
  return { inbox: count('inbox'), calendar: count('calendar'), next: count('next'), waiting: count('waiting'), someday: count('someday'), projects: getProjects(snapshot).filter(p => p.status === 'active' && !projectMoving(snapshot, p.id)).length };
}
