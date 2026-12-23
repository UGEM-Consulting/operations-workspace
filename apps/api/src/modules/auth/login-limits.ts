import { randomInt } from 'node:crypto';
import type { DataSource, EntityManager } from 'typeorm';
import { attemptKey, clearAttempts, readAttempts } from './attempts';

const WINDOW_SECONDS = 900;
// A little longer than the window it covers, so a try counted at the same moment has ended before the marker does.
const MARKER_SECONDS = WINDOW_SECONDS + 300;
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
