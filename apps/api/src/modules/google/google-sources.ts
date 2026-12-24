import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { serviceAccountKey, type ServiceAccountKey } from '../../config/environment';
import { SecretBox } from '../auth/mfa-crypto';
import { GoogleClient, type DirectoryClient } from './google.client';

/**
 * Section 75: which Google account an email belongs to. The main company's connection (Render's settings, id null) and each
 * MC's own connection (google_connections, its key stored encrypted with GOOGLE_KEYS_ENCRYPTION_KEY). An email is checked
 * only against the connection for its domain; any other domain stays checked by hand.
 */
export interface GoogleSource {
  /** null: the main company's connection. */
  id: string | null;
  domain: string;
  /** The MC's name, or null for the main company. */
  mcName: string | null;
  client: DirectoryClient;
  /** The stored key this source signed in with (MC connections): a read saves only while it is still the connection's key. */
  cipher: string | null;
}
/** An MC's name as an owner (“Lakeside’s”, “Bluebird Logistics’”), for messages. */
export const possessive = (name: string) => /s$/i.test(name) ? `${name}’` : `${name}’s`;
/** Token failures mean Google refused the key itself (expired, disabled or deleted): the connection then needs a new one. */
export const KEY_REFUSED = /^(TOKEN_HTTP_(400|401|403)|BAD_KEY)$/;
export interface ConnectionKeyRow { id: string; domain: string; mcName?: string | null; keyCiphertext: string | null }

/** A connection (c) whose checks may read Google: the one condition, also for the Accounts register's "a read covers it". */
export const READING_CONNECTION = `c."removedAt" IS NULL AND c."checksOn" AND c."keyRefusedAt" IS NULL AND c."testPassedAt" IS NOT NULL AND c."keyCiphertext" IS NOT NULL`;

/**
 * Whose email domain this is: the MC of the live Google connection for it, whatever its checks or key say (section 89: a person's
 * RingCentral account is that MC's too), by domain. Google's own checks use forDomain, which asks whether it may be read.
 */
export async function mcDomains(db: Pick<DataSource, 'query'>): Promise<Map<string, { id: string; name: string }>> {
  const rows = await db.query(`SELECT c.domain, m.id, m.name FROM google_connections c JOIN mcs m ON m.id = c."mcId" WHERE c."removedAt" IS NULL`) as { domain: string; id: string; name: string }[];
  return new Map(rows.map(({ domain, id, name }) => [domain, { id, name }]));
}

@Injectable()
export class GoogleSources {
  readonly box: SecretBox | null;
  /** One client per stored key, so its access token is reused between reads; a replaced key gets a new one. */
  private readonly clients = new Map<string, { cipher: string; client: DirectoryClient }>();

  constructor(private readonly db: DataSource, private readonly google: GoogleClient, config: ConfigService) {
    const key = config.get<string>('GOOGLE_KEYS_ENCRYPTION_KEY');
    this.box = key ? new SecretBox(key) : null;
  }

  /** Associated data: a ciphertext opens only in its own connection, for its own domain. */
  static aad(id: string, domain: string, what: 'key' | 'oauth') { return `google-connection:${what}:${id}:${domain}`; }

  /** Drops a connection's opened key and client (Remove, Replace key), so a key that is gone isn't kept in memory. */
  forget(id: string) { this.clients.delete(id); }

  /** The main company's connection, when Render's settings have the key and the domain. */
  main(): GoogleSource | null {
    return this.google.connected && this.google.domain ? { id: null, domain: this.google.domain, mcName: null, client: this.google, cipher: null } : null;
  }

  /** A connection's key, opened; null when it doesn't open (another GOOGLE_KEYS_ENCRYPTION_KEY, or no key stored). */
  openKey(row: ConnectionKeyRow): ServiceAccountKey | null {
    if (!this.box || !row.keyCiphertext) return null;
    try { return serviceAccountKey(this.box.open(row.keyCiphertext, GoogleSources.aad(row.id, row.domain, 'key'))); } catch { return null; }
  }

  /** A connection as a source to read: null when its key doesn't open. */
  source(row: ConnectionKeyRow): GoogleSource | null {
    if (!row.keyCiphertext) return null;
    const cached = this.clients.get(row.id);
    if (cached && cached.cipher === row.keyCiphertext) return { id: row.id, domain: row.domain, mcName: row.mcName ?? null, client: cached.client, cipher: row.keyCiphertext };
    const key = this.openKey(row);
    if (!key) return null;
    const client = this.google.forConnection(key, row.domain);
    this.clients.set(row.id, { cipher: row.keyCiphertext, client });
    return { id: row.id, domain: row.domain, mcName: row.mcName ?? null, client, cipher: row.keyCiphertext };
  }

  /** Why a connection whose checks are on isn't read now, in the order it is said; null: it is read (the same rule as checking). */
  pausedReason(row: ConnectionKeyRow & { keyRefusedAt: Date | null; testPassedAt: Date | null }): 'KEY_REFUSED' | 'KEY_NOT_TESTED' | 'KEY_UNREADABLE' | null {
    return row.keyRefusedAt ? 'KEY_REFUSED' : !row.testPassedAt ? 'KEY_NOT_TESTED' : this.source(row) ? null : 'KEY_UNREADABLE';
  }

  /**
   * MC connections whose checks may read Google: live, checks on, the key's test passed and not refused (after Google refuses a
   * key, or a key is replaced, reads stop until a test of the new key passes).
   */
  async checking(): Promise<GoogleSource[]> {
    const rows: ConnectionKeyRow[] = await this.db.query(`SELECT c.id, c.domain, m.name AS "mcName", c."keyCiphertext" FROM google_connections c JOIN mcs m ON m.id = c."mcId"
      WHERE ${READING_CONNECTION} ORDER BY m.name`);
    // A connection removed, or no longer checking, has its opened key dropped here too (on every instance, at its next read).
    for (const id of this.clients.keys()) if (!rows.some(row => row.id === id)) this.clients.delete(id);
    return rows.map(row => this.source(row)).filter((source): source is GoogleSource => source !== null);
  }

  /** The domain's own connection when it may be read (main, or an MC's with checks on); null: checked by hand. */
  async forDomain(domain: string, mainOn: boolean): Promise<GoogleSource | null> {
    const main = this.main();
    if (main && domain === main.domain) return mainOn ? main : null;
    if (!domain) return null;
    const [row] = await this.db.query(`SELECT c.id, c.domain, m.name AS "mcName", c."keyCiphertext" FROM google_connections c JOIN mcs m ON m.id = c."mcId"
      WHERE c.domain = $1 AND ${READING_CONNECTION}`, [domain]) as ConnectionKeyRow[];
    return row ? this.source(row) : null;
  }
}
