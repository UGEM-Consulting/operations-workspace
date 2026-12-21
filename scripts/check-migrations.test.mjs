// Shows each rule of scripts/check-migrations.mjs can fail: one fixture per rule, in a throwaway git folder whose
// origin/dev holds the "dev" migrations. Run: node --test scripts/check-migrations.test.mjs (CI's quick job does).
import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('check-migrations.mjs', import.meta.url));
const MIGRATIONS = 'apps/api/src/database/migrations';
const REFUSE = "await q.query(`DO $$ BEGIN IF EXISTS (SELECT 1 FROM things) THEN RAISE EXCEPTION 'kept'; END IF; END $$`);";
let root;

const write = (path, text) => { mkdirSync(join(root, path, '..'), { recursive: true }); writeFileSync(join(root, path), text); };
const git = (...args) => execFileSync('git', ['-c', 'user.email=check@example.test', '-c', 'user.name=Check', ...args], { cwd: root, stdio: 'ignore' });
const migration = (stamp, name, up, down, className = `${name}${stamp}`) =>
  write(`${MIGRATIONS}/${stamp}-${name}.ts`, `export class ${className} {\n  async up(q) {\n    ${up}\n  }\n  async down(q) {\n    ${down}\n  }\n}\n`);
const rollbackTest = (...names) => write('apps/api/test/rollback.integration.spec.ts', `${names.map(name => `await undoTo(db, '${name}');`).join('\n')}\n`);
const baseline = (existing, sharedTimestamps = {}) => write('docs/workflow/migration-baseline.json', JSON.stringify({ sharedTimestamps, existing }));
function run() {
  const result = spawnSync(process.execPath, [script], { env: { ...process.env, MIGRATION_CHECK_ROOT: root }, encoding: 'utf8' });
  return { code: result.status, out: `${result.stdout}${result.stderr}` };
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'migration-check-'));
  // Dev: one old migration, in the baseline.
  migration('1793000000000', 'Old', 'await q.query(`DROP TABLE legacy`);', 'await q.query(`DROP TABLE things`);');
  baseline(['Old1793000000000']);
  rollbackTest();
  git('init', '-q'); git('add', '-A'); git('commit', '-qm', 'dev'); git('update-ref', 'refs/remotes/origin/dev', 'HEAD');
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe('the migration check', () => {
  it('passes an additive migration with a refusing rollback and a rollback test, and leaves the baseline alone', () => {
    migration('1793100000000', 'Good', 'await q.query(`ALTER TABLE things ADD "note" text NULL`);', `${REFUSE}\n    await q.query(\`ALTER TABLE things DROP COLUMN "note"\`);`);
    rollbackTest('Good1793100000000');
    const { code, out } = run();
    assert.equal(code, 0, out);
    assert.match(out, /judged: 1 \(Good1793100000000\)/);
  });

  it('refuses a class name that differs from the file', () => {
    migration('1793100000000', 'Named', 'await q.query(`SELECT 1`);', 'await q.query(`SELECT 1`);', 'Other1793100000000');
    rollbackTest('Named1793100000000');
    const { code, out } = run();
    assert.equal(code, 1);
    assert.match(out, /class isn't named Named1793100000000/);
  });

  it('refuses a timestamp not above dev\'s newest, and one another migration uses', () => {
    migration('1792900000000', 'Below', 'await q.query(`SELECT 1`);', 'await q.query(`SELECT 1`);');
    migration('1793000000000', 'Same', 'await q.query(`SELECT 1`);', 'await q.query(`SELECT 1`);');
    rollbackTest('Below1792900000000', 'Same1793000000000');
    const { code, out } = run();
    assert.equal(code, 1);
    assert.match(out, /1792900000000 is not above dev's newest \(1793000000000\)/);
    assert.match(out, /timestamp 1793000000000 is also used by 1793000000000-Old\.ts/);
  });

  it('refuses a drop, a rename, a retype and a NOT NULL in up unless a reviewed comment says why', () => {
    migration('1793100000000', 'Risky', [
      'await q.query(`ALTER TABLE things DROP COLUMN "old"`);',
      'await q.query(`ALTER TABLE things RENAME COLUMN a TO b`);',
      'await q.query(`ALTER TABLE things ALTER COLUMN c TYPE text`);',
      'await q.query(`ALTER TABLE things ALTER COLUMN d SET NOT NULL`);',
      'await q.query(`ALTER TABLE things ADD "e" text NOT NULL`);',
      'await q.query(`ALTER TABLE things ADD "f" text NOT NULL DEFAULT \'x\'`);',
      'await q.query(`ALTER TABLE things ADD COLUMN "g" integer DEFAULT 0 NOT NULL`);',
      'await q.query(`ALTER TYPE user_role ADD VALUE \'NEW\'`);',
      'await q.query(`ALTER TYPE claim_kind OWNER TO someone`);',
      'await q.dropTable(\'things\');',
    ].join('\n    '), 'await q.query(`SELECT 1`);');
    rollbackTest('Risky1793100000000');
    const { code, out } = run();
    assert.equal(code, 1);
    for (const what of ['drops a table or column', 'renames', 'changes a column type', 'makes a column NOT NULL', 'adds a NOT NULL column with no DEFAULT', 'alters a type', 'drops, renames or changes through the query runner']) assert.ok(out.includes(`up ${what}`), what);
    assert.equal(out.match(/: up /g)?.length, 7, out); // a NOT NULL with a DEFAULT and ADD VALUE are additive
  });

  it('passes the same up when each risky line carries a migration-check comment', () => {
    migration('1793100000000', 'Allowed', '// migration-check: nothing has read "old" since section 70\n    await q.query(`ALTER TABLE things DROP COLUMN "old"`);', 'await q.query(`SELECT 1`);');
    rollbackTest('Allowed1793100000000');
    assert.equal(run().code, 0);
  });

  it('refuses a down that loses data before its refusal, including an aliased UPDATE and a "throw" in a comment', () => {
    migration('1793100000000', 'Lossy', 'await q.query(`SELECT 1`);',
      `// throw new Error('kept'); RAISE EXCEPTION, in a comment: not a refusal\n    await q.query(\`UPDATE dispatch_members d SET status = 'ACTIVE' FROM teams t WHERE t.id = d."teamId"\`);\n    ${REFUSE}`);
    rollbackTest('Lossy1793100000000');
    const { code, out } = run();
    assert.equal(code, 1);
    assert.match(out, /down loses data \(line 7\) with no refusal before it/);
  });

  it('finds every kind of loss in down before the refusal', () => {
    const lossy = { Dropped: 'await q.query(`DROP TABLE things`);', Deleted: 'await q.query(`DELETE FROM things`);', Truncated: 'await q.query(`TRUNCATE things`);',
      Retyped: 'await q.query(`ALTER TABLE things ALTER COLUMN c TYPE int USING 0`);', Runner: 'await q.dropColumn(\'things\', \'c\');' };
    Object.entries(lossy).forEach(([name, statement], i) => migration(`17931${i}0000000`, name, 'await q.query(`SELECT 1`);', `${statement}\n    ${REFUSE}`));
    rollbackTest(...Object.keys(lossy).map((name, i) => `${name}17931${i}0000000`));
    const { out } = run();
    for (const name of Object.keys(lossy)) assert.match(out, new RegExp(`-${name}\\.ts: down loses data`), name);
  });

  it('refuses a new migration on a shared timestamp the baseline lists for others only', () => {
    migration('1793000000000', 'Twin', 'await q.query(`SELECT 1`);', 'await q.query(`SELECT 1`);');
    baseline(['Old1793000000000', 'Twin1793000000000'], { 1793000000000: ['Old1793000000000', 'Twin1793000000000'] });
    rollbackTest('Twin1793000000000');
    git('add', '-A'); git('commit', '-qm', 'dev with a shared timestamp'); git('update-ref', 'refs/remotes/origin/dev', 'HEAD');
    migration('1793000000000', 'Third', 'await q.query(`SELECT 1`);', 'await q.query(`SELECT 1`);');
    rollbackTest('Twin1793000000000', 'Third1793000000000');
    const { code, out } = run();
    assert.equal(code, 1);
    assert.match(out, /Third\.ts: timestamp 1793000000000 is also used by/);
  });

  it('finds a schema-qualified or templated UPDATE in down', () => {
    migration('1793100000000', 'Qualified', 'await q.query(`SELECT 1`);', 'await q.query(`UPDATE "public"."users" SET x = NULL`);');
    migration('1793200000000', 'Templated', 'await q.query(`SELECT 1`);', 'await q.query(`UPDATE ${table} SET x = NULL`);');
    rollbackTest('Qualified1793100000000', 'Templated1793200000000');
    const { out } = run();
    assert.match(out, /Qualified\.ts: down loses data/);
    assert.match(out, /Templated\.ts: down loses data/);
  });

  it('refuses a migration no rollback test names, even when its name is in a comment', () => {
    migration('1793100000000', 'Untested', 'await q.query(`SELECT 1`);', 'await q.query(`SELECT 1`);');
    write('apps/api/test/rollback.integration.spec.ts', "await undoTo(db, 'Old1793000000000'); // Untested1793100000000 comes later\n");
    const { code, out } = run();
    assert.equal(code, 1);
    assert.match(out, /no API test names Untested1793100000000 and calls undoTo/);
  });

  it('refuses a name added to the baseline, and a new migration sharing a baselined timestamp', () => {
    migration('1793100000000', 'Sneaky', 'await q.query(`DROP TABLE things`);', 'await q.query(`SELECT 1`);');
    migration('1793000000000', 'Twin', 'await q.query(`SELECT 1`);', 'await q.query(`SELECT 1`);');
    baseline(['Old1793000000000', 'Sneaky1793100000000'], { 1793000000000: ['Old1793000000000', 'Twin1793000000000'] });
    rollbackTest('Twin1793000000000');
    const { code, out } = run();
    assert.equal(code, 1);
    const added = /never add to the baseline \(([^)]*)\)/.exec(out)?.[1] ?? '';
    assert.ok(added.includes('Sneaky1793100000000') && added.includes('Twin1793000000000'), out);
  });
});
