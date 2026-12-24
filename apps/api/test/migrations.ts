import { DataSource } from 'typeorm';

// Walking migrations back in tests without naming the newest one, so adding a migration never means editing old tests.
// Names are the class names (e.g. GoogleActions1793670000000); order is their 13-digit timestamp.
const stamp = (name: string) => Number(/(\d{13})$/.exec(name)?.[1] ?? 0);

export function migrationNames(db: DataSource): string[] {
  return db.migrations.map(migration => migration.name ?? migration.constructor.name).sort((a, b) => stamp(a) - stamp(b));
}

/** The newest migration in the code, which runMigrations leaves applied. */
export function newestMigration(db: DataSource): string {
  const names = migrationNames(db);
  return names[names.length - 1];
}

/** The newest migration applied to the test database now. */
export async function latestApplied(db: DataSource): Promise<string | undefined> {
  return (await db.query('SELECT name FROM migrations ORDER BY id DESC LIMIT 1'))[0]?.name;
}

/** Messages about a changed administrator, which any suite with an administrator may have left in the shared database: not what a later suite's walk back is about. */
const LEFT_OVER: Record<string, string> = { AdministratorChanged1793960000000: `DELETE FROM notification_deliveries WHERE kind = 'ADMIN_CHANGED'` };

/**
 * Rolls back every applied migration newer than `target`, newest first; nothing when none is newer.
 * `before` runs a query just before a named migration is rolled back (to clear what its rollback refuses to discard).
 */
export async function undoTo(db: DataSource, target: string, before: Record<string, string> = {}): Promise<void> {
  if (!migrationNames(db).includes(target)) throw new Error(`Unknown migration ${target}`);
  for (let name = await latestApplied(db); name && stamp(name) > stamp(target); name = await latestApplied(db)) {
    if (LEFT_OVER[name]) await db.query(LEFT_OVER[name]);
    if (before[name]) await db.query(before[name]);
    await db.undoLastMigration();
  }
}
