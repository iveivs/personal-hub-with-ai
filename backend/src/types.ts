export interface Session { userId: string; expiresAt: number }
export interface Bindings {
  DB: D1Database;
  APP_ORIGIN?: string;
  GITHUB_CLIENT_ID?: string;
  GITHUB_CLIENT_SECRET?: string;
}
export interface Env { Bindings: Bindings; Variables: { session: Session } }
