// Migration check (review log, built check 5): the rules a reviewer kept applying by hand to every new migration.
//   node scripts/check-migrations.mjs         judge every migration not in docs/workflow/migration-baseline.json
//   node scripts/check-migrations.mjs --all   also report the baselined ones (never fails; to find old problems)
// For each migration not in the baseline (that is, every one added since the check was built):
//   1. its file and class names agree (1793840000000-PhoneStops.ts holds `export class PhoneStops1793840000000`);
//   2. its timestamp is used by no other migration and, when it is new against origin/dev, is above dev's newest
//      (AGENTS.md: renumber yours above dev's newest before you merge);
//   3. its `up` drops, renames, retypes or tightens nothing the previous release uses: DROP TABLE/COLUMN, RENAME, ALTER
//      TYPE (but ADD VALUE), ALTER COLUMN … TYPE, SET NOT NULL and a NOT NULL column with no DEFAULT are refused unless a
//      `// migration-check: <why it is safe>` comment sits on that line or up to 3 lines above it, for a person to
//      confirm in review (Render runs the old API beside the new one during a deploy). Constraints and indexes stay the
//      reviewer's to judge;
//   4. its `down` refuses (RAISE EXCEPTION, or throw new) before the first thing it would lose (DROP TABLE/COLUMN,
//      DELETE, TRUNCATE, UPDATE, ALTER … TYPE), unless that statement carries the same allow comment (for example a
//      column that only copies Google, so nothing is lost). Comments are never read as statements or refusals;
//   5. an API test that calls undoTo names its class in a string (apps/api/test/migrations.ts), so its rollback is run.
//      Whether that test asserts the refusal stays the reviewer's to check.
// MIGRATION_CHECK_ROOT runs it on another folder (scripts/check-migrations.test.mjs gives it fixtures).
// The baseline lists the migrations that existed when the check was built: they are not re-judged. Never add a name to
// it (a branch that does fails here); the shared timestamp it records is a real problem left open in the review log.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = process.env.MIGRATION_CHECK_ROOT || fileURLToPath(new URL('..', import.meta.url));
const dirRel = 'apps/api/src/database/migrations';
const dir = join(root, dirRel);
const baselineRel = 'docs/workflow/migration-baseline.json';
const baseline = JSON.parse(readFileSync(join(root, baselineRel), 'utf8'));
const all = process.argv.includes('--all');

const FILE = /^(\d{13})-([A-Za-z0-9]+)\.ts$/;
const ALLOW = /\/\/\s*migration-check:\s*\S/;
const UP_RISKY = [
  [/\bDROP\s+(TABLE|COLUMN)\b/gi, 'drops a table or column'],
  [/\bRENAME\b/gi, 'renames'],
  [/\bALTER\s+TYPE\s+"?\w+"?\s+(?!ADD\s+VALUE\b)/gi, 'alters a type (other than ADD VALUE)'],
  [/\bALTER\s+(COLUMN\s+)?"?\w+"?\s+(SET\s+DATA\s+)?TYPE\b/gi, 'changes a column type'],
  [/\.(dropTable|dropColumns?|renameTable|renameColumn|changeColumns?)\(/g, 'drops, renames or changes through the query runner'],
  [/\bSET\s+NOT\s+NULL\b/gi, 'makes a column NOT NULL (the old API may still insert without it)'],
  [/\bADD\s+(COLUMN\s+)?(IF\s+NOT\s+EXISTS\s+)?(?!CONSTRAINT\b)(?![^,;`]*\bDEFAULT\b)"?\w+"?\s[^,;`]*?\bNOT\s+NULL\b/gi, 'adds a NOT NULL column with no DEFAULT (the old API may still insert without it)'],
];
const DOWN_LOSSY = [
  /\bDROP\s+(TABLE|COLUMN)\b/gi, /\bDELETE\s+FROM\b/gi, /\bTRUNCATE\b/gi, /\bUPDATE\s+(ONLY\s+)?(\$\{[^}]+\}|[\w."]+)(\s+(AS\s+)?\w+)?\s+SET\b/gi,
  /\bALTER\s+TYPE\b/gi, /\bALTER\s+(COLUMN\s+)?"?\w+"?\s+(SET\s+DATA\s+)?TYPE\b/gi, /\.(dropTable|dropColumns?|changeColumns?|clearTable)\(/g,
];
const REFUSAL = /\bRAISE\s+EXCEPTION\b|\bthrow\s+new\b/g;
// Comments blanked out (same length, lines kept), so a word in a comment is never read as a statement or a refusal.
// A // after a colon is a URL in a string ('https://…'), not a comment.
const code = text => text.replace(/\/\*[\s\S]*?\*\/|(?<!:)\/\/[^\n]*/g, comment => comment.replace(/[^\n]/g, ' '));

const git = (...args) => { try { return execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }); } catch { return null; } };

const files = readdirSync(dir).filter(name => name.endsWith('.ts')).sort();
const stamp = file => FILE.exec(file)?.[1] ?? '';
const className = file => { const m = FILE.exec(file); return m ? `${m[2]}${m[1]}` : file; };
const existing = new Set(baseline.existing);

// Migrations on origin/dev, to find the ones this branch adds (a shallow fetch of dev is enough: CI runs
// `git fetch --depth=1 origin dev` first).
const devList = git('ls-tree', '--name-only', 'origin/dev', `${dirRel}/`);
const devFiles = devList === null ? null : devList.split('\n').filter(Boolean).map(path => path.split('/').pop());
const devNewest = devFiles?.map(stamp).filter(Boolean).sort().pop();

// Tests that run a rollback, read once.
function sources(path) {
  if (!existsSync(path)) return [];
  return readdirSync(path, { withFileTypes: true }).flatMap(entry => {
    const full = join(path, entry.name);
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : sources(full);
    return /\.ts$/.test(entry.name) ? [full] : [];
  });
}
const rollbackTests = [...sources(join(root, 'apps/api/test')), ...sources(join(root, 'apps/api/src')).filter(path => /\.spec\.ts$/.test(path))]
  .map(path => code(readFileSync(path, 'utf8'))).filter(text => text.includes('undoTo('));

const lineOf = (text, index) => text.slice(0, index).split('\n').length;
function allowed(text, index) {
  const lines = text.split('\n'), at = lineOf(text, index) - 1;
  return lines.slice(Math.max(0, at - 3), at + 1).some(line => ALLOW.test(line));
}
function body(text, name) {
  const start = text.search(new RegExp(`\\basync\\s+${name}\\s*\\(`));
  if (start < 0) return null;
  const other = text.slice(start + 1).search(new RegExp(`\\basync\\s+${name === 'up' ? 'down' : 'up'}\\s*\\(`));
  return text.slice(start, other < 0 ? undefined : start + 1 + other);
}

function judge(file, isNew) {
  const problems = [];
  const text = readFileSync(join(dir, file), 'utf8');
  const m = FILE.exec(file);
  if (!m) return [`file name isn't <13-digit timestamp>-<Name>.ts`];
  const name = className(file);
  if (!new RegExp(`export\\s+class\\s+${name}\\b`).test(text)) problems.push(`class isn't named ${name} (file and class names must agree)`);
  const named = /\bname\s*=\s*['"](\w+)['"]/.exec(text);
  if (named && named[1] !== name) problems.push(`its name property is ${named[1]}, not ${name}`);

  const sharing = files.filter(other => other !== file && stamp(other) === m[1]);
  const known = baseline.sharedTimestamps?.[m[1]] ?? [];
  if (sharing.length && ![name, ...sharing.map(className)].every(each => known.includes(each))) problems.push(`timestamp ${m[1]} is also used by ${sharing.join(', ')}`);
  if (isNew && devNewest && m[1] <= devNewest) problems.push(`timestamp ${m[1]} is not above dev's newest (${devNewest}): renumber it (class, file and any test naming it)`);

  const plain = code(text), up = body(plain, 'up'), down = body(plain, 'down');
  if (up === null || down === null) problems.push('has no up or no down');
  if (up) for (const [pattern, what] of UP_RISKY) for (const hit of up.matchAll(pattern)) {
    if (!allowed(text, plain.indexOf(up) + hit.index)) problems.push(`up ${what} (line ${lineOf(text, plain.indexOf(up) + hit.index)}): the old API may still read it during the deploy; make it additive, or add a "// migration-check: <why it is safe>" comment for review`);
  }
  if (down) {
    const offset = plain.indexOf(down);
    const firstRefusal = [...down.matchAll(REFUSAL)][0]?.index ?? Infinity;
    const lossy = DOWN_LOSSY.flatMap(pattern => [...down.matchAll(pattern)].map(hit => hit.index)).sort((a, b) => a - b);
    const unguarded = lossy.find(index => index < firstRefusal && !allowed(text, offset + index));
    if (unguarded !== undefined) problems.push(`down loses data (line ${lineOf(text, offset + unguarded)}) with no refusal before it: RAISE EXCEPTION once anything was recorded, or add a "// migration-check: <why nothing is lost>" comment`);
  }
  if (!rollbackTests.some(test => ['\'', '"', '`'].some(quote => test.includes(`${quote}${name}${quote}`)))) problems.push(`no API test names ${name} and calls undoTo (apps/api/test/migrations.ts)`);
  return problems;
}

let failed = false;
const say = (file, problems, prefix = '') => { for (const problem of problems) console.error(`${prefix}${dirRel}/${file}: ${problem}`); };

const bad = files.filter(file => !FILE.test(file));
if (bad.length) { failed = true; say(bad[0], ['only migrations belong in this folder, named <13-digit timestamp>-<Name>.ts']); }

// Never add to the baseline: compare with dev's copy when there is one.
const devBaseline = git('show', `origin/dev:${baselineRel}`);
if (devBaseline) {
  const dev = JSON.parse(devBaseline), before = new Set(dev.existing);
  const shared = Object.entries(baseline.sharedTimestamps ?? {}).flatMap(([at, names]) => names.filter(name => !(dev.sharedTimestamps?.[at] ?? []).includes(name)));
  const added = [...baseline.existing.filter(name => !before.has(name)), ...shared];
  if (added.length) { failed = true; console.error(`${baselineRel}: never add to the baseline (${added.join(', ')}); fix the migration instead`); }
}

const judged = files.filter(file => FILE.test(file) && !existing.has(className(file)));
for (const file of judged) {
  const problems = judge(file, devFiles !== null && !devFiles.includes(file));
  if (problems.length) { failed = true; say(file, problems); }
}
if (all) {
  let count = 0;
  for (const file of files.filter(file => existing.has(className(file)))) {
    const problems = judge(file, false);
    count += problems.length;
    say(file, problems, '(baseline) ');
  }
  console.log(`${count} problems in baselined migrations (reported only).`);
}
if (devFiles === null) console.log('origin/dev not found: the "above dev\'s newest" rule was skipped (git fetch origin dev).');
console.log(`Migrations: ${files.length}, judged: ${judged.length}${judged.length ? ` (${judged.map(className).join(', ')})` : ''}, baseline: ${existing.size}.`);
if (failed) process.exit(1);
