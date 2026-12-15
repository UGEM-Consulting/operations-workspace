import { MigrationInterface, QueryRunner } from 'typeorm';
// Section 75, slice 1 (approved Dec 15, 2026, docs/workflow/sheets/section-75-mc-google-domains.md): one connection per
// other MC's Google Workspace account, each with its own service account key and, optionally, its own Sign in with Google
// OAuth client, both stored encrypted (AES-256-GCM, GOOGLE_KEYS_ENCRYPTION_KEY, the connection's ID and domain as
// associated data). The main company's connection stays in Render's settings and has no row here.
// - google_connections: the domain and MC (one live connection for each), what the page may show (the service account's
//   email, the key's ID, who added it and when), the ciphertexts, the parts' switches (off; turned on in later slices), the
//   last test and its result as safe codes, when Google refused the key, and removedAt: a removed connection keeps its row
//   as history, with its secrets and the readings it owned deleted.
// - "connectionId" on the tables the checks and sign-in fill, NULL for the main connection, so the main read replaces only
//   its own rows. Emails at different domains never collide, so the existing unique keys stay.
// No key to users or mcs (as google_settings): a TRUNCATE users or mcs CASCADE (as tests do) must never reach the
// connections and the five tables below; MCs are archived, never deleted, and the service checks the MC exists.
// The rollback refuses while any connection exists, removed ones included.
export class GoogleMcConnections1793710000000 implements MigrationInterface {
 async up(q: QueryRunner): Promise<void> {
  await q.query(`CREATE TABLE google_connections (id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
   domain varchar(200) NOT NULL, "mcId" uuid NOT NULL,
   "serviceAccount" varchar(254) NOT NULL, "keyId" varchar(100) NULL, "keyCiphertext" text NULL, "keyAddedAt" timestamptz NOT NULL DEFAULT now(), "keyAddedBy" uuid NULL,
   "oauthClientId" varchar(200) NULL, "oauthSecretCiphertext" text NULL,
   "checksOn" boolean NOT NULL DEFAULT false, "actionsOn" boolean NOT NULL DEFAULT false, "signInOn" boolean NOT NULL DEFAULT false,
   "lastTestAt" timestamptz NULL, "lastTest" jsonb NULL, "testPassedAt" timestamptz NULL, "keyRefusedAt" timestamptz NULL, "keyRefusedCode" varchar(40) NULL,
   "createdAt" timestamptz NOT NULL DEFAULT now(), "createdBy" uuid NULL, "updatedAt" timestamptz NOT NULL DEFAULT now(), "updatedBy" uuid NULL,
   "removedAt" timestamptz NULL, "removedBy" uuid NULL, version integer NOT NULL DEFAULT 1,
   CONSTRAINT "CHK_google_connections_domain" CHECK (domain ~ '^([a-z0-9-]+\\.)+[a-z]{2,}$'),
   CONSTRAINT "CHK_google_connections_live_key" CHECK ("removedAt" IS NOT NULL OR "keyCiphertext" IS NOT NULL),
   CONSTRAINT "CHK_google_connections_removed" CHECK ("removedAt" IS NULL OR ("keyCiphertext" IS NULL AND "oauthSecretCiphertext" IS NULL AND NOT "checksOn" AND NOT "actionsOn" AND NOT "signInOn")))`);
  await q.query(`CREATE UNIQUE INDEX "UQ_google_connections_domain" ON google_connections (domain) WHERE "removedAt" IS NULL`);
  await q.query(`CREATE UNIQUE INDEX "UQ_google_connections_mc" ON google_connections ("mcId") WHERE "removedAt" IS NULL`);
  // Each MC its own service account (a leaked key reaches one company only), even when two are added at the same moment.
  await q.query(`CREATE UNIQUE INDEX "UQ_google_connections_account" ON google_connections (lower("serviceAccount")) WHERE "removedAt" IS NULL`);
  for (const table of ['google_directory_users', 'google_group_members', 'google_known', 'google_missed', 'staff_google_links']) {
   await q.query(`ALTER TABLE ${table} ADD "connectionId" uuid NULL REFERENCES google_connections(id) ON DELETE CASCADE`);
   await q.query(`CREATE INDEX "IDX_${table}_connection" ON ${table} ("connectionId") WHERE "connectionId" IS NOT NULL`);
  }
 }
 async down(q: QueryRunner): Promise<void> {
  const [row] = await q.query(`SELECT EXISTS (SELECT 1 FROM google_connections) AS used`);
  if (row?.used) throw new Error('Refusing to roll back: an MC Google connection exists');
  for (const table of ['google_directory_users', 'google_group_members', 'google_known', 'google_missed', 'staff_google_links']) {
   await q.query(`DROP INDEX "IDX_${table}_connection"`);
   await q.query(`ALTER TABLE ${table} DROP COLUMN "connectionId"`);
  }
  await q.query(`DROP TABLE google_connections`);
 }
}
