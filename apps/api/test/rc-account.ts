import { randomBytes } from 'node:crypto';
import type { DataSource } from 'typeorm';
import { SecretBox } from '../src/modules/auth/mfa-crypto';
import { RingCentralAccounts } from '../src/modules/ringcentral/ringcentral-accounts';

const part = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
/** A fictional JWT (never signed by RingCentral): only its exp is read. */
export const FAKE_JWT = `${part({ alg: 'RS256' })}.${part({ exp: Date.UTC(2027, 2, 22) / 1000 })}.c2lnbmF0dXJl`;
/** Each suite's own RINGCENTRAL_KEYS_ENCRYPTION_KEY. */
export const RC_KEY = randomBytes(32).toString('base64');
/** The connection's id: the first of any two, so a number two accounts hold keeps its mark here. */
export const RC_ACCOUNT = '00000000-0000-4000-8000-000000000089';

/**
 * One MC's RingCentral, connected with fictional credentials that open, its checks on and a test passed, never read; and its Google
 * Workspace at `domain`, so people with an email there are expected in it. Starts again from there each time.
 */
export async function connectRcAccount(db: DataSource, name: string, domain: string): Promise<void> {
  const mc = (await db.query(`INSERT INTO mcs (name, "nameKey") VALUES ($1::varchar, lower($1::varchar)) ON CONFLICT ("nameKey") DO UPDATE SET "archivedAt" = NULL RETURNING id`, [name]))[0].id as string;
  await removeRcAccount(db, domain);
  const box = new SecretBox(RC_KEY), sealed = (value: string, field: 'secret' | 'jwt') => box.seal(value, RingCentralAccounts.aad(RC_ACCOUNT, mc, field));
  await db.query(`INSERT INTO rc_connections (id,"mcId","clientId","secretCiphertext","jwtCiphertext","checksOn","testPassedAt") VALUES ($1,$2,'fictional-client-1234',$3,$4,true,now())`, [RC_ACCOUNT, mc, sealed('fictional-secret-5678', 'secret'), sealed(FAKE_JWT, 'jwt')]);
  await db.query(`INSERT INTO google_connections (domain,"mcId","serviceAccount","keyCiphertext") VALUES ($1::varchar,$2,'reader@' || $1::varchar,'x')`, [domain, mc]);
}
export async function removeRcAccount(db: DataSource, domain: string): Promise<void> {
  await db.query(`DELETE FROM rc_connections WHERE id = $1`, [RC_ACCOUNT]); await db.query(`DELETE FROM google_connections WHERE domain = $1`, [domain]);
}
