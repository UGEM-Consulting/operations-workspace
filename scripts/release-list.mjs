// Lists what a release to production would carry, for the user to approve in one go.
// Usage: npm run release:list [-- <from> <to>] [--record]   (default origin/main origin/dev; run git fetch first)
// --record leaves out the before-merging checklist: the release-record workflow uses it for a release already made.
// Prints commits, new migrations, whether the API and web change, and the deploy notes added to AGENTS.md and docs.
import { execFileSync } from 'node:child_process';

const record = process.argv.includes('--record');
const [from = 'origin/main', to = 'origin/dev'] = process.argv.slice(2).filter(arg => arg !== '--record');
const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).trim();
const range = `${from}..${to}`;

const commits = git('log', '--no-merges', '--reverse', '--format=%h %s', range).split('\n').filter(Boolean);
if (!commits.length) { console.log(`Nothing to release: ${to} has no commits that ${from} lacks.`); process.exit(0); }
const files = git('diff', '--name-status', `${from}...${to}`).split('\n').filter(Boolean).map(line => line.split('\t'));
const touched = prefix => files.some(([, path]) => path.startsWith(prefix));
const migrations = files.filter(([status, path]) => status === 'A' && /apps\/api\/src\/database\/migrations\/\d{13}-/.test(path)).map(([, path]) => path.split('/').pop());
const docDiff = git('diff', `${from}...${to}`, '--', 'AGENTS.md', 'docs').split('\n');
// A line removed in one file and added in another was only moved (AGENTS.md into docs/areas), not a new note.
const removed = new Set(docDiff.filter(line => line.startsWith('-') && !line.startsWith('---')).map(line => line.slice(1).trim()));
const notes = docDiff
  .filter(line => line.startsWith('+') && !line.startsWith('+++') && !removed.has(line.slice(1).trim()))
  .filter(line => !/^\+\s*(#|\*\*Problem|\*\*Why|- \*\*The first release|What an older API|After that release|What still needs|\d+\. \*\*Merge|Deploys need|- \*\*A release to main)/.test(line))
  .filter(line => /deploy (the )?(api|web)|residual risk|quiet time|overlapping deploy/i.test(line))
  .map(line => line.slice(1).trim().replace(/^[-*]\s+/, ''));

console.log(`# Release ${from} → ${to}\n`);
console.log(`**${commits.length} commits.** Changes the API: ${touched('apps/api/') ? 'yes' : 'no'}. Changes the web: ${touched('apps/web/') ? 'yes' : 'no'}.`);
console.log(`\n## New migrations (${migrations.length})`);
console.log(migrations.length ? migrations.map(m => `- ${m}`).join('\n') : '- none');
console.log(`\n## Deploy notes (${notes.length})`);
const short = note => note.length > 300 ? `${note.slice(0, 300)}…` : note;
console.log(notes.length ? notes.map(n => `- ${short(n)}`).join('\n') : '- none');
console.log('\n## Commits');
console.log(commits.map(c => `- ${c}`).join('\n'));
if (record) process.exit(0);
console.log('\n## Before merging to main');
console.log('- CI is green on dev, and the staging test lists for these slices are ticked off.');
console.log('- When migrations or new alert kinds are listed: deploy at a quiet time, API first (Render), then the web (Vercel).');
