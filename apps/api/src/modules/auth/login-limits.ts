import { randomInt } from 'node:crypto';
import type { DataSource, EntityManager } from 'typeorm';
import { attemptKey, clearAttempts, readAttempts } from './attempts';

export const WINDOW_SECONDS = 900;
// Atomic PostgreSQL counters shared by all API instances; keys are SHA-256 digests, so no email or IP address is stored.
// The client IP comes from the BFF (x-client-ip), which every request must authenticate with the server-only secret.
export const LOGIN_LIMITS = {
  // Service-wide circuit breaker against floods that would exhaust Argon2id CPU/memory; far above normal staff use.
  service: { limit: 1000, seconds: 60 },
  // One network address, all attempts (an office NAT shares it). Never cleared by a success.
  ip: { limit: 100, seconds: WINDOW_SECONDS },
  // One account from one address: password guessing. Cleared by a correct password.
  emailAndIp: { limit: 10, seconds: WINDOW_SECONDS },
  // One account from anywhere: counts failures only and is cleared by a correct password, so a user's own successful
  // sign-in resets it and a targeted lockout costs an attacker a sustained stream of attempts.
  emailFailures: { limit: 20, seconds: WINDOW_SECONDS },
};
// A little longer than the window it covers, so a try counted at the same moment has ended before the marker does.
const MARKER_SECONDS = LOGIN_LIMITS.emailAndIp.seconds + 300;
const markerKey = (email: string) => attemptKey('login-email-marker', email.toLowerCase());
export const loginEmailKey = (email: string) => attemptKey('login-email', email.toLowerCase());

/**
 * The counters of one sign-in try. The email-and-address counter can't be looked up by person (section 92: no address is kept
 * beside an account), so an administrator who ends someone's limits leaves a random marker for that email instead. Mixed into the
 * key here, it makes the earlier tries stop counting. Read for known and unknown emails alike; with none, the key is unchanged.
 */
export async function loginKeys(db: DataSource, email: string, ip: string) {
  const marker = await readAttempts(db, markerKey(email));
  return { ip: attemptKey('login-ip', ip), email: loginEmailKey(email), emailAndIp: attemptKey('login-email-ip', `${email}\n${ip}${marker ? `\n${marker}` : ''}`) };
}
/** Ends an account's password limits, from every address. The limit on an address itself (100 tries) stays. */
export async function endPasswordLimits(manager: EntityManager, email: string) {
  await clearAttempts(manager, loginEmailKey(email));
  await manager.query(`INSERT INTO login_attempts (key, attempts, "expiresAt") VALUES ($1, $2, now() + $3 * interval '1 second')
    ON CONFLICT (key) DO UPDATE SET attempts = EXCLUDED.attempts, "expiresAt" = EXCLUDED."expiresAt"`, [markerKey(email), randomInt(1, 2_147_483_647), MARKER_SECONDS]);
}
