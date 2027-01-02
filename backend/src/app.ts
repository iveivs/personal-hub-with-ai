import { personalCalendar } from './features/ai/personal';
import { Hono } from 'hono';
import type { Env } from './types';
import { authRoutes } from './routes/auth';
import type { ExchangeIdentity } from './auth/githubOAuth';
import { catalogueRoutes } from './features/workspace/catalogueRoutes';
import { projectActions } from './features/workspace/projectActions';
import { contextDefaults } from './features/workspace/contextDefaults';
import { projectRoutes } from './features/workspace/projectRoutes';
import { ledgerRoutes } from './features/finance/ledgerRoutes';
import { sleepRoutes } from './features/sleep/sleepRoutes';
import {nutritionRoutes} from './features/nutrition/nutritionRoutes';
import { metricsRoutes } from './features/metrics/metricsRoutes';
import { workoutRoutes } from './features/sport/workoutRoutes';
import { reviewRoutes } from './features/review/reviewRoutes';
import {taskIntervalRoutes} from './features/taskIntervals/routes';
import {tyuttoriRoutes} from './features/tyuttori/routes';
import { calendarRoutes } from './features/calendar/calendarRoutes';
import {gtdStageCRoutes} from './features/gtd/routes';
import { taskRoutes } from './features/tasks/taskRoutes';
import {staticApp} from './routes/staticApp';
import { health } from './routes/health';
import { requireSession } from './auth/requireSession';
import type { SessionVerifier } from './auth/sessionRepository';
import { aiRoutes, integrationManagementRoutes } from './features/ai/routes';

export function createApp(options: { verify?: SessionVerifier; clock?: () => number; exchange?: ExchangeIdentity } = {}) {
  const app = new Hono<Env>();
  app.use('*', async (c, next) => {
    c.header('X-Content-Type-Options', 'nosniff');
    c.header('Cache-Control', 'no-store');
    c.header('Referrer-Policy', 'no-referrer');
    c.header('X-Frame-Options', 'DENY');
    await next();
  });
  app.route('/', health);
  app.route('/health', health);
  app.route('/auth', authRoutes(options));
  app.route('/', staticApp);
  // Terminal routers: never fall through into the cookie-authenticated API.
  app.route('/api/v1/ph26',personalCalendar(options.clock));
  app.route('/api/v1/ai',aiRoutes(options.clock));
  app.route('/api/v1/integrations',integrationManagementRoutes(options.verify,options.clock));
  // All personal API routes are registered inside this protected router.
  const api = new Hono<Env>();
  // No ambiguous bearer + browser-cookie requests. Ordinary cookie/Origin
  // handling below is unchanged; bearer alone was never a browser credential.
  api.use('*',async(c,next)=>{
    if(c.req.header('Authorization')!==undefined)return c.json({error:'unauthorized'},401);
    await next();
  });
  api.use('*', requireSession(options.verify, options.clock));
  api.get('/session', c => c.json({ authenticated: true, expiresAt: c.get('session').expiresAt,
    ...(c.env.TYUTTORI_OWNER===c.get('session').userId?{tyuttoriSchedule:true}:{}),
    ...(c.env.PH26_ENABLED==='true' && c.env.PH26_OWNER===c.get('session').userId ? {calendarBridge:true} : {}) }));
  api.route('/calendar/task-interval',taskIntervalRoutes(options.clock));
  api.route('/calendar/tyuttori',tyuttoriRoutes(options.clock));
  api.route('/calendar',calendarRoutes(options.clock));
  api.route('/tasks', taskRoutes(options.clock));
  api.route('/gtd',gtdStageCRoutes(options.clock));
  api.route('/tags', catalogueRoutes('tags',options.clock));
  api.route('/contexts', catalogueRoutes('contexts',options.clock));
  api.route('/projects', projectRoutes(options.clock));
  api.route('/projects', projectActions(options.clock));
  api.route('/contexts', contextDefaults(options.clock));
  api.route('/sleep',sleepRoutes(options.clock));
  api.route('/meals',nutritionRoutes(options.clock));
  api.route('/metrics',metricsRoutes(options.clock));
  api.route('/workouts',workoutRoutes(options.clock));
  api.route('/review',reviewRoutes(options.clock));
  api.route('/finance',ledgerRoutes(options.clock));
  app.route('/api/v1', api);
  app.notFound(c => c.json({ error: 'not_found' }, 404));
  app.onError((_error, c) => c.json({ error: 'unavailable' }, 500));
  return app;
}
