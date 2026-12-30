import type { IntegrationPrincipal } from './features/ai/security';
export interface Session { userId: string; expiresAt: number }
export interface Bindings {
  DB: D1Database;
  TYUTTORI_OWNER?: string;
  TYUTTORI_WORKSPACE_ID?: string;
  TYUTTORI_TEACHER_ID?: string;
  TYUTTORI_TOKEN?: string;
  FINANCE_DB?: D1Database;
  ASSETS?: Fetcher;
  APP_ORIGIN?: string;
  PH26_OWNER?: string;
  PH26_ENABLED?: string;
  AI_ENABLED?: string;
  AI_ENVIRONMENT?: string;
  GITHUB_CLIENT_ID?: string;
  GITHUB_CLIENT_SECRET?: string;
}
export interface Env { Bindings: Bindings; Variables: { session: Session; integration: IntegrationPrincipal } }
