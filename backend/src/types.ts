export interface Session { userId: string; expiresAt: number }
export interface Env { Bindings: { DB: D1Database }; Variables: { session: Session } }
