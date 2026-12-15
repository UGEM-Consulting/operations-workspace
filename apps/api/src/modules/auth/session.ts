import { timingSafeEqual } from 'node:crypto';
import { INestApplication, Logger } from '@nestjs/common';
import type { Request, Response, NextFunction } from 'express';
import session from 'express-session';
import connectPgSimple from 'connect-pg-simple';
import { Pool } from 'pg';
import { webOrigins, type Environment } from '../../config/environment';
import type { User } from '../users/user.entity';
import { setSecurityHeaders } from '../../common/configure-app';
declare module 'express-session' {
  interface SessionData {
    applicantApplicationId: string; userId: string; authVersion: number; expiresAt: number;
    // A driver who verified their emailed code for this application link (driver sessions only).
    driverLinkId: string;
    // Whether this staff session completed two-step verification. Earlier sessions lack it.
    mfa: 'verified' | 'not-required';
    // Password accepted, a further step outstanding: a forced password change or the second factor. Grants no staff
    // access: userId stays unset. The field name predates the password stage and is kept for running sessions.
    // via GOOGLE: the first step was Sign in with Google (section 71), so the link's last use is recorded once signed in.
    // setup: this sign-in began with a forced password change (an administrator added them or set their password), so when it
    // completes they may link Google without typing the password and a code again (section 71, GoogleSetupOfferScreen).
    mfaPending: { userId: string; authVersion: number; stage: MfaStage; expiresAt: number; via?: 'GOOGLE'; setup?: true };
    // When such a setup sign-in completed: linking Google needs no password or code for 15 minutes after it, in this session.
    googleSetupAt: number;
    // When this session signed in with a recovery code: for a short while it may start a new authenticator without another code.
    mfaRecoveredAt: number;
    // Section 71 part 1: a Sign in with Google attempt in progress (10 minutes): its state, nonce and PKCE verifier, and
    // whether it signs in or links the signed-in user's Google account. Read once by the callback and removed.
    googleOidc: { state: string; nonce: string; verifier: string; redirectUri: string; purpose: 'SIGN_IN' | 'LINK'; connectionId?: string | null; userId?: string; authVersion?: number; fromSetup?: true; expiresAt: number };
  }
}
/** Steps after a correct password: a forced password change, then the authenticator code or enrolment. */
export type MfaStage = 'password' | 'verify' | 'enrol';
export type AuthRequest = Request & { currentUser: User };
export const regenerateSession = (req: Request) => new Promise<void>((resolve, reject) => req.session.regenerate(error => error ? reject(error) : resolve()));
export const saveSession = (req: Request) => new Promise<void>((resolve, reject) => req.session.save(error => error ? reject(error) : resolve()));
export const cookieName = (production: boolean) => production ? '__Host-operations.sid' : 'operations.sid';
export function equalSecret(actual: string | undefined, expected: string): boolean {
  if (!actual) return false;
  const a = Buffer.from(actual), b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
export function boundary(env: Environment) {
  const origins = webOrigins(env);
  return (req: Request, res: Response, next: NextFunction) => {
    setSecurityHeaders(res);
    if (req.path === '/api/health' || (env.NODE_ENV !== 'production' && req.path.startsWith('/api/docs'))) return next();
    if (!equalSecret(req.get('x-workspace-key'), env.BFF_SHARED_SECRET)) return res.status(403).json({ message: 'Forbidden' });
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) &&
      (!origins.includes(req.get('origin') ?? '') || req.get('x-csrf-protection') !== '1' || !req.is('application/json'))) {
      return res.status(403).json({ message: 'Invalid request origin or CSRF protection' });
    }
    next();
  };
}
// Express routing is case-insensitive (/api/APPLICANT/... reaches applicant routes), so the cookie and store choice is too.
export const usesApplicantSession = (path: string) => path.toLowerCase().startsWith('/api/applicant/');
export const usesDriverSession = (path: string) => path.toLowerCase().startsWith('/api/driver/');
export function sessionOptions(env: Environment, store: session.Store): session.SessionOptions {
  return { store, name: cookieName(env.NODE_ENV === 'production'), secret: env.SESSION_SECRET,
    resave: false, saveUninitialized: false, rolling: false, proxy: true,
    cookie: { httpOnly: true, secure: env.NODE_ENV === 'production', sameSite: 'lax', path: '/', maxAge: env.SESSION_TTL_SECONDS * 1000 } };
}
export function installSessions(app: INestApplication, env: Environment): () => Promise<void> {
  // Only the authenticated BFF may supply forwarding headers; boundary runs before sessions.
  app.use(boundary(env));
  const pool = new Pool({ connectionString: env.DATABASE_URL, ssl: env.DATABASE_SSL ? { rejectUnauthorized: true } : false, max: 5, connectionTimeoutMillis: 5000 });
  pool.on('error', () => Logger.error('Session database connection failed', 'Sessions'));
  const Store = connectPgSimple(session);
  const store = new Store({ pool, tableName: 'staff_sessions', createTableIfMissing: false, disableTouch: true, pruneSessionInterval: 60,
    errorLog: () => Logger.error('Session store operation failed', 'Sessions') });
  const applicantStore = new Store({ pool, tableName: 'applicant_sessions', createTableIfMissing: false, disableTouch: true, pruneSessionInterval: 60,
    errorLog: () => Logger.error('Applicant session store operation failed', 'Sessions') });
  const driverStore = new Store({ pool, tableName: 'driver_sessions', createTableIfMissing: false, disableTouch: true, pruneSessionInterval: 60,
    errorLog: () => Logger.error('Driver session store operation failed', 'Sessions') });
  const staffMiddleware = session(sessionOptions(env, store));
  const applicantMiddleware = session({ ...sessionOptions(env, applicantStore), name: env.NODE_ENV === 'production' ? '__Host-applicant.sid' : 'applicant.sid' });
  const driverMiddleware = session({ ...sessionOptions(env, driverStore), name: env.NODE_ENV === 'production' ? '__Host-driver.sid' : 'driver.sid' });
  app.use((req: Request, res: Response, next: NextFunction) =>
    (usesApplicantSession(req.path) ? applicantMiddleware : usesDriverSession(req.path) ? driverMiddleware : staffMiddleware)(req, res, next));
  return async () => { store.close(); applicantStore.close(); driverStore.close(); await pool.end(); };
}
