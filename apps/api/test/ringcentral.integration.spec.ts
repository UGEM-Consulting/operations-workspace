import { randomBytes } from 'node:crypto';
import { DataSource } from 'typeorm';
import { validateEnvironment } from '../src/config/environment';
import { databaseOptions } from '../src/database/options';
import { latestApplied, migrationNames, newestMigration, undoTo } from './migrations';

// Section 85's rc_settings, the main company's settings: nothing uses the table since the main company's RingCentral was taken out
// (Dec 24, 2026; only MCs have RingCentral), and it stays so an older API still starts during a deploy.
const integration = process.env.TEST_DATABASE_URL ? describe : describe.skip;

integration('The main company’s old RingCentral settings (disposable PostgreSQL)', () => {
  let db: DataSource;
  beforeAll(async () => {
    const env = validateEnvironment({ NODE_ENV: 'test', DATABASE_URL: process.env.TEST_DATABASE_URL, CORS_ORIGINS: 'http://localhost:3000', WEB_ORIGIN: 'http://localhost:3000',
      SESSION_SECRET: randomBytes(32).toString('hex'), BFF_SHARED_SECRET: randomBytes(32).toString('hex'), SESSION_TTL_SECONDS: 3600 });
    if (!new URL(env.DATABASE_URL).pathname.endsWith('_test')) throw new Error('Dedicated _test database required');
    db = await new DataSource(databaseOptions(env)).initialize(); await db.runMigrations();
  }, 60000);
  afterAll(async () => { await db?.destroy(); });

  it('refuses to roll back once the settings changed, and rolls back from a fresh row', async () => {
    const names = migrationNames(db), previous = names[names.indexOf('RingCentralSettings1793890000000') - 1];
    await db.query('DELETE FROM rc_known'); await db.query('DELETE FROM rc_connections'); await db.query('UPDATE rc_settings SET version = 2 WHERE id = 1');
    await undoTo(db, 'RingCentralSettings1793890000000');
    await expect(db.undoLastMigration()).rejects.toThrow('Refusing to roll back');
    await db.query(`UPDATE rc_settings SET "checksOn" = false, version = 1 WHERE id = 1`);
    await undoTo(db, previous);
    expect(await latestApplied(db)).toBe(previous);
    await db.runMigrations();
    expect(await latestApplied(db)).toBe(newestMigration(db));
  });
});
