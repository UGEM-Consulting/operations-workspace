import type { DataSource } from 'typeorm';

/** Under jest's 30 seconds, so a cleanup that really hangs still says so itself. */
const CLEANUP_TIMEOUT_MS = 25_000;

/**
 * Clears tables between tests: every TRUNCATE … CASCADE goes through here (clear-tables.spec.ts checks). It rewrites the files
 * of every table and index it reaches, empty or not (about 144 tables from users): 1 to 2.6 seconds on a busy computer, and now
 * and then past the 4-second statement limit the API's own queries keep (database/options.ts). It was measured, Dec 23, 2026:
 * none of 266 waited for a lock, so there is no leftover work to wait for. Only this transaction gets the longer limit.
 */
export const clearTables = (db: Pick<DataSource, 'transaction'>, sql: string) => db.transaction(async em => {
  await em.query(`SET LOCAL statement_timeout = ${CLEANUP_TIMEOUT_MS}`);
  await em.query(sql);
});
