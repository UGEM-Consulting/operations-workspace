import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource, type EntityManager } from 'typeorm';
import { SecretBox } from '../auth/mfa-crypto';
import { type RcCredential, type RingCentralAccount, RingCentralClient } from './ringcentral.client';

type Query = Pick<EntityManager, 'query'>;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
/**
 * One account's rows of the copy and the marks (section 89: every account's sit in the same tables, an MC's with its
 * connectionId). Every statement on rc_directory_users, rc_numbers and rc_known names its account, joins and guards included
 * (this folder, and readCoverage in it/account-closures.ts). Written into the statement, not a parameter: IS NOT DISTINCT FROM uses no index.
 */
export function accountIs(id: string | null) {
  if (id === null) return '"connectionId" IS NULL';
  if (!UUID.test(id)) throw new Error('Not a connection id');
  return `"connectionId" = '${id}'`;
}
/** The main company's rows. */
export const MAIN_ACCOUNT = accountIs(null);
export const COPY_TABLES = ['rc_directory_users', 'rc_numbers', 'rc_known'] as const;
/** The copy of an account's users is emptied after this many days without a good read. */
export const COPY_DAYS = 30;
/**
 * Empties one account's copy, and the marks made on it (its checks went off, the main company's credential was removed, a test
 * found another account, or 30 days without a good read). DELETE, never TRUNCATE: nothing waits on a read.
 */
export async function emptyCopy(em: Query, id: string | null = null) {
  // The account's own row first, as every write of its copy takes it, so the two never wait on each other.
  const state = id ? { table: 'rc_connections', where: `id = '${id}'` } : { table: 'rc_settings', where: 'id = 1' };
  await em.query(`SELECT 1 FROM ${state.table} WHERE ${state.where} FOR UPDATE`);
  for (const table of COPY_TABLES) await em.query(`DELETE FROM ${table} WHERE ${accountIs(id)}`);
  await em.query(`UPDATE ${state.table} SET "lastReadAt" = NULL, "lastGoodReadAt" = NULL, "lastReadUsers" = NULL, "lastReadNumbers" = NULL, "lastReadMs" = NULL, "lastFailureCode" = NULL${id ? ', "copyAccountId" = NULL' : ''}
    WHERE ${state.where} AND ("lastReadAt" IS NOT NULL OR "lastFailureCode" IS NOT NULL${id ? ' OR "copyAccountId" IS NOT NULL' : ''})`);
}

/** What the checks keep of an account: in rc_settings for the main company's, on its connection for an MC's. */
export interface RcReadState {
  version: number; checksOn: boolean; testPassedAt: Date | null; refusedAt: Date | null; refusedCode: string | null;
  lastFailureCode: string | null; lastReadAt: Date | null; lastGoodReadAt: Date | null; lastReadUsers: number | null; lastReadNumbers: number | null; lastReadMs: number | null;
}
/** One RingCentral account the workspace is connected to. */
export interface RcSource extends RcReadState {
  /** null: the main company's, from the server's settings. */
  id: string | null; mcId: string | null;
  /** The MC's name, or null for the main company. */
  mcName: string | null;
  /** RingCentral through the account's own app; null while an MC's credentials don't open (another RINGCENTRAL_KEYS_ENCRYPTION_KEY). */
  account: RingCentralAccount | null;
  /** When its settings last changed, or a test last passed: a failure from before says nothing about it now. */
  changedAt: Date | null;
}
/** Why an account isn't read now, in the order it is said. */
export type RcPaused = 'CHECKS_OFF' | 'UNREADABLE' | 'REFUSED' | 'NOT_TESTED';
/** null: it is read. The one rule for the timer, checklists, Read now and System health. */
export function pausedReason(source: RcSource): RcPaused | null {
  return !source.checksOn ? 'CHECKS_OFF' : !source.account || source.refusedCode === 'KEY_UNREADABLE' ? 'UNREADABLE' : source.refusedAt ? 'REFUSED' : !source.testPassedAt ? 'NOT_TESTED' : null;
}
/** The same rule in SQL, for a write of an MC's rows: its connection may be read, and is the one the read started with. */
export const READING = `"removedAt" IS NULL AND "checksOn" AND "refusedAt" IS NULL AND "testPassedAt" IS NOT NULL`;

export interface RcCredentialRow { id: string; mcId: string; clientId: string; secretCiphertext: string | null; jwtCiphertext: string | null; onlyEmails: string[] }
type ConnectionRow = RcCredentialRow & RcReadState & { mcName: string; changedAt: Date | null };
const STATE = ['version', 'checksOn', 'testPassedAt', 'refusedAt', 'refusedCode', 'lastFailureCode', 'lastReadAt', 'lastGoodReadAt', 'lastReadUsers', 'lastReadNumbers', 'lastReadMs'] as const;
const stateSql = (table: string) => [...STATE.map(field => `${table}."${field}"`), `greatest(${table}."updatedAt", ${table}."testPassedAt") AS "changedAt"`].join(', ');
const stateOf = (row: RcReadState): RcReadState => Object.fromEntries(STATE.map(field => [field, row[field]])) as unknown as RcReadState;

/** The main company's RingCentral account and each MC's own (section 89), as GoogleSources does for Google: where to read, and whether it may be. */
@Injectable()
export class RingCentralAccounts {
  readonly box: SecretBox | null;
  /** One client per stored credential, so its token and its wait after a 429 are shared; replaced credentials get a new one. */
  private readonly clients = new Map<string, { cipher: string; account: RingCentralAccount }>();

  constructor(private readonly db: DataSource, private readonly client: RingCentralClient, config: ConfigService) {
    const key = config.get<string>('RINGCENTRAL_KEYS_ENCRYPTION_KEY');
    this.box = key ? new SecretBox(key) : null;
  }

  /** Associated data: a ciphertext opens only as its own field, in its own connection, for its own MC. */
  static aad(id: string, mcId: string, field: 'secret' | 'jwt') { return `rc-connection:${field}:${id}:${mcId}`; }
  /** The stored credential, opened; null when it doesn't open (another RINGCENTRAL_KEYS_ENCRYPTION_KEY). */
  open(row: RcCredentialRow): RcCredential | null {
    if (!this.box || !row.secretCiphertext || !row.jwtCiphertext) return null;
    try {
      return { clientId: row.clientId, clientSecret: this.box.open(row.secretCiphertext, RingCentralAccounts.aad(row.id, row.mcId, 'secret')), jwt: this.box.open(row.jwtCiphertext, RingCentralAccounts.aad(row.id, row.mcId, 'jwt')) };
    } catch { return null; }
  }
  /** An MC's account, through its own app and (staging) only for its own test users. The row must have been read just now. */
  account(row: RcCredentialRow): RingCentralAccount | null {
    // The test users too: a staging list that was cleared or changed never reads with the old one.
    const cached = this.clients.get(row.id), cipher = `${row.mcId} ${row.jwtCiphertext} ${row.secretCiphertext} ${JSON.stringify(row.onlyEmails)}`;
    if (cached?.cipher === cipher) return cached.account;
    const credential = this.open(row);
    if (!credential) return null;
    const account = this.client.forConnection(credential, row.onlyEmails);
    this.clients.set(row.id, { cipher, account });
    return account;
  }
  /** Drops a connection's opened credentials and token (Remove, Replace), so they aren't kept in memory. */
  forget(id: string) { this.clients.delete(id); }

  /** The main company's account; null when the server's settings have no credentials for one. */
  async main(): Promise<RcSource | null> {
    if (!this.client.configured) return null;
    const [row] = await this.db.query(`SELECT ${stateSql('s')} FROM rc_settings s WHERE s.id = 1`) as (RcReadState & { changedAt: Date | null })[];
    return { ...stateOf(row), id: null, mcId: null, mcName: null, account: this.client, changedAt: row.changedAt };
  }
  /** Every live connection, whatever its state. */
  async connections(): Promise<RcSource[]> {
    const rows = await this.rows(`c."removedAt" IS NULL`);
    // One removed on another instance has its opened credentials dropped here too, at the next read.
    for (const id of this.clients.keys()) if (!rows.some(row => row.id === id)) this.clients.delete(id);
    return rows.map(row => this.source(row));
  }
  /** The main company's first, then the MCs' by name. */
  async all(): Promise<RcSource[]> {
    const [main, mcs] = await Promise.all([this.main(), this.connections()]);
    return main ? [main, ...mcs] : mcs;
  }
  /** The same account as it is now: null once its connection is removed or, for an MC's, changed since (its version). */
  async again(source: RcSource): Promise<RcSource | null> {
    if (!source.id) return this.main();
    const [row] = await this.rows(`c.id = $1 AND c."removedAt" IS NULL`, [source.id]);
    return row && row.version === source.version ? this.source(row) : null;
  }
  async one(id: string): Promise<RcSource | null> {
    const [row] = await this.rows(`c.id = $1 AND c."removedAt" IS NULL`, [id]);
    return row ? this.source(row) : null;
  }
  private rows(where: string, params: unknown[] = []): Promise<ConnectionRow[]> {
    return this.db.query(`SELECT c.id, c."mcId", m.name AS "mcName", c."clientId", c."secretCiphertext", c."jwtCiphertext", c."onlyEmails", ${stateSql('c')} FROM rc_connections c JOIN mcs m ON m.id = c."mcId" WHERE ${where} ORDER BY m.name, c.id`, params);
  }
  private source(row: ConnectionRow): RcSource {
    return { ...stateOf(row), id: row.id, mcId: row.mcId, mcName: row.mcName, account: this.account(row), changedAt: row.changedAt };
  }
}
