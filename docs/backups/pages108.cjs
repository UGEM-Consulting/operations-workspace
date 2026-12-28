// Section 97 (drawn Dec 28, 2026, for approval; rules sheet docs/workflow/sheets/section-97-backups.md): a copy of the database every
// night outside Render, and a practised restore. It adds one line to System health's background jobs (section 90's page, whose parts it
// uses from pages101.cjs) and a sentence to Keeping records. Fictional people and MCs.
const { kit: K } = require('./pages101.cjs');
const { esc, LINE, J, OK, QUIET, G_OK, S_OK, FAIL, WORDS, BADGE } = K;
const G = 'Backups and a practised restore';
const STYLE = K.STYLE
  + '.map{display:grid;gap:var(--space-6);padding:var(--space-6)}.map h2{margin:0;font:600 18px/26px var(--font-sans)}.flow{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:var(--space-6);margin:0;padding:0;list-style:none;counter-reset:s}'
  + '.flow li{position:relative;display:grid;gap:var(--space-2);align-content:start;padding:var(--space-4);border:1px solid var(--border);border-radius:var(--radius-lg,12px);background:var(--card)}.flow li:not(:last-child)::after{content:"→";position:absolute;right:calc(-1*var(--space-6));width:var(--space-6);top:40%;text-align:center;color:var(--muted-foreground)}'
  + '.flow b{font:600 14px/20px var(--font-sans)}.flow p,.ways p{margin:0;font:400 14px/20px var(--font-sans);color:var(--muted-foreground)}'
  + '.ways{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:var(--space-6)}.msg{margin:0;font:400 14px/20px var(--font-sans)}';
const page = (name, width, height, subtitle, body) => ({ name, group: G, width, height, subtitle, body, style: STYLE, pre: K.PRE });
const day = row => row.map((cell, i) => i === 2 ? cell.replace('Dec 22', 'Dec 28') : cell);
const NAME = 'Copying the database', EVERY = 'Every night';
const COPY = [NAME, EVERY, 'Dec 28, 3:06 AM', 'Working'];
const LATE = [NAME, EVERY, 'Dec 27, 3:05 AM', 'Late', [['Should have finished by Dec 28, 3:05 PM']]];
const FAILED = why => [NAME, EVERY, 'Dec 28, 3:01 AM', 'Failing', [[why], ['Last worked Dec 27, 3:05 AM']]];
const REFUSED = FAILED('Google Cloud refused the copy');
const REST = [...OK, S_OK, G_OK].map(day), QUIETS = QUIET.map((row, i) => i ? row : day(row));
const W = {
  refused: ['Google Cloud refused the copy', 'The database was copied and locked, but Google Cloud didn’t accept it. The earlier copies are safe.', 'Look at the job’s key and the copies’ bucket in Google Cloud. Then run the job by hand on Render.'],
  empty: ['The copy came out empty or damaged', 'The copy couldn’t be read back, or had no staff accounts in it, so it wasn’t sent. The earlier copies are safe.', 'First check that the workspace itself opens and its records are there. Then check that the job on Render uses the same database as the API.'],
  lock: ['The copy can’t be locked', 'The job needs the public keys of two people and doesn’t have both, so it copied nothing.', 'Check the job’s settings on Render. The public keys are in the password manager.'],
  late: ['Late: Copying the database', 'No copy was made or tried for 36 hours. The earlier copies are safe.', 'Open the job on Render and read its last run. After a restore, point it at the new database. Restarting the API doesn’t help: this job runs by itself.'],
};
const alert = (tone, title, text, see = true) => `h(U.Alert, { tone: '${tone}', title: '${esc(title)}'${see ? ", actions: h(U.Button, { size: 'sm', variant: 'outline', iconRight: 'arrow-down' }, 'See background jobs')" : ''} }, '${esc(text)}')`;
const NOMSG = 'No undelivered messages in the last 30 days.';

const BAD = K.HEALTH(alert('warning', 'Failing: Copying the database', NOMSG), [REFUSED, ...REST, ...QUIETS], [W.refused]);
const GOOD = K.HEALTH(alert('success', 'Everything is working', `${NOMSG} Every job that is on and set up is running on time. 2 jobs are turned off.`, false), [...REST.slice(0, 11), COPY, ...REST.slice(11), ...QUIETS], null, true);

const ONE = (title, text, body) => `h('section', null, h('h2', null, '${esc(title)}'), ${text ? `h('p', { className: 'small muted', style: { margin: '0 0 var(--space-2)' } }, '${esc(text)}'), ` : ''}${body})`;
const ROWS = rows => K.ROWSCARD(rows).replace(/title: 'Background jobs', description: '[^']*', /, '');
const NEEDS = (title, detail) => ['d', 'server-off', title, detail, 'Open System health'];
const STATES = `h('div', { className: 'page' }, h('div', { className: 'states', style: { padding: 'var(--space-6)' } }, ${[
  ONE('The job’s line, in every state', 'Not set up is how it starts: on staging, and in production until the job exists.', ROWS([REFUSED, FAILED('The copy came out empty or damaged'), FAILED('The copy can’t be locked'), LATE, COPY, [NAME, EVERY, 'Not yet', 'Not set up', [['The nightly copy isn’t set up']]]])),
  ONE('What these problems mean', 'Only the ones on the page are shown.', FAIL([W.refused, W.empty, W.lock, W.late])),
  ONE('Needs you, for administrators', 'After 36 hours without a good copy. One failed night shows on System health only.', K.CARD([NEEDS('Failing: Copying the database', 'Google Cloud refused the copy · last worked Dec 27, 3:05 AM'), NEEDS('Late: Copying the database', 'Last finished Dec 27, 3:05 AM · should have finished by Dec 28, 3:05 PM')], 'One of these at a time.')),
  ONE('Keeping records, under the title', '', `h('p', { className: 'msg' }, 'Records are kept for the time the law asks, then deleted for good, files included. Deleted records can stay in the locked backup copies for about 6 months.')`),
  ONE('System health after a restore', 'Messages that were waiting in the copy aren’t sent, since most went out before.', `h(U.Card, { title: 'Messages not delivered', flush: true }, h(U.Table, { caption: 'Messages not delivered', columns: [{ key: 'w', label: 'When', nowrap: true, muted: true }, { key: 'k', label: 'What', primary: true }, { key: 't', label: 'To' }, { key: 'y', label: 'Why' }], rows: [{ w: '${esc('Dec 28, 2:58 AM')}', k: h('div', { className: 'cell' }, h('span', null, 'Setup complete'), h('small', null, 'Staff alerts · Telegram')), t: 'A dispatch manager', y: h('div', { className: 'cell' }, ${BADGE('neutral', 'Not sent')}, h('small', null, 'The database was restored')) }] }))`),
].join(', ')}))`;

const STEP = (title, ...lines) => `h('li', null, h('b', null, '${esc(title)}'), ${lines.map(line => `h('p', null, '${esc(line)}')`).join(', ')})`;
const WAY = (title, ...lines) => `h(U.Card, { title: '${esc(title)}' }, h('div', { className: 'stack-sm' }, ${lines.map(line => `h('p', null, '${esc(line)}')`).join(', ')}))`;
const MAP = `h('div', { className: 'map' },
  h('h2', null, 'Every night'),
  h('ol', { className: 'flow' }, ${STEP('1. Copy', 'A small job on Render copies the database at about 3 AM.', 'Nobody has to stop working.')}, ${STEP('2. Check', 'It reads the copy back and looks for staff accounts.', 'An empty or damaged copy isn’t sent.')}, ${STEP('3. Lock', 'Only two people’s own keys open it.', 'The job, Render and Google can’t.')}, ${STEP('4. Keep', 'In a Google Cloud project of its own. The job can add copies, never read or delete them.', 'Nobody can delete one for 30 days.')}),
  h('h2', null, 'Three ways back'),
  h('div', { className: 'ways' }, ${WAY('A bad change, found within days', 'Render’s own recovery, to any minute of the last 3 or 7 days.', 'Lost: about 10 minutes.')}, ${WAY('The database or Render is gone', 'A nightly copy: any of the last 35 nights, or the first of a month for 6 months.', 'Lost: up to a day.')}, ${WAY('Files are gone', 'Google Cloud keeps deleted files for 30 days, and a daily second copy is kept apart.', 'Lost: files added since the last daily copy, if the first bucket is gone too.')}))`;

const PHONE = K.PHONEPAGE(alert('warning', 'Failing: Copying the database', NOMSG), K.PJOBS([REFUSED], `Show ${REST.length + QUIETS.length} other jobs`), [W.refused]);

module.exports = [
  page('BackupMapScreen', 1440, 620, 'For you, not a page in the workspace: how a copy is made, and the three ways back', MAP),
  page('BackupFailingScreen', 1440, 1200, 'System health when last night’s copy failed', BAD),
  page('BackupWorkingScreen', 1440, 2200, 'System health with every job open: the copy’s line when all is well', GOOD),
  page('BackupStatesScreen', 1100, 2000, 'Every state and its words, Needs you, Keeping records, and messages after a restore', STATES),
  page('BackupFailingPhoneScreen', 390, 1300, 'The failed copy on a phone', PHONE),
];
