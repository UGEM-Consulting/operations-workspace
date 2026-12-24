// Section 90 (drawn Dec 22, 2026, for approval; rules sheet docs/workflow/sheets/section-90-late-and-off-jobs.md):
// System health's background jobs say Late, Off, No longer set up and Not set up beside Working and Failing; the banner names what needs
// a look; Needs you gets one row for jobs. Built from section 67's screens and the page as built. Fictional people and MCs.
const p76 = require('./pages76.cjs');
const base = p76.find(x => x.name === 'SystemHealthScreen');
// The built menu has no count on System health.
const PRE = base.pre.replace("icon: 'server-off', count: 2", "icon: 'server-off'");
const G = 'System health: late and switched-off jobs';
const STYLE = base.style
  + '.two{display:grid;grid-template-columns:minmax(0,1.6fr) minmax(0,1fr);gap:var(--space-6);align-items:start}'
  + '.jobs{display:grid;grid-template-columns:minmax(0,1.35fr) minmax(0,1fr);gap:var(--space-6);align-items:start}'
  + '.cell{display:grid;gap:2px;justify-items:start}.cell small,.jl small{font:400 12px/16px var(--font-sans);color:var(--muted-foreground)}'
  + '.link{color:var(--primary);font-weight:500;text-decoration:underline;text-underline-offset:2px}'
  + '.fail{margin:0}.fail>div{padding:var(--space-3) var(--space-5);border-top:1px solid var(--border);display:grid;gap:var(--space-1);font:400 14px/20px var(--font-sans)}.fail dt{font-weight:500}.fail dd{margin:0;color:var(--muted-foreground)}.fail dd+dd{color:var(--foreground)}'
  + '.jl{list-style:none;margin:0;padding:0}.jl li{display:grid;gap:var(--space-1);padding:var(--space-3) var(--space-4);border-top:1px solid var(--border)}.jl li:first-child{border-top:0}.jl .top{display:flex;justify-content:space-between;align-items:flex-start;gap:var(--space-3)}.jl b{font:500 14px/20px var(--font-sans)}.jl .top>span{flex:none}.jl .link{display:flex;align-items:center;min-height:40px;font:500 14px/20px var(--font-sans)}'
  + '.more{display:flex;align-items:center;gap:var(--space-2);min-height:44px;padding:0 var(--space-4);border-top:1px solid var(--border);font:500 14px/20px var(--font-sans);color:var(--primary)}'
  + '.none{margin:0;padding:var(--space-4) var(--space-5);border-top:1px solid var(--border)}.up{transform:rotate(180deg)}.states{display:grid;gap:var(--space-6)}.states h2{margin:0 0 var(--space-2);font:600 14px/20px var(--font-sans)}'
  + '@media (max-width:1279px){body .jobs,body .two{grid-template-columns:minmax(0,1fr)}}'
  + '@media (max-width:639px){.urg li{grid-template-columns:24px minmax(0,1fr)!important;padding:var(--space-3) var(--space-4)!important}.urg li>button{grid-column:2;justify-self:start;min-height:44px}.fail>div,.jl li,.more,.urg li{padding-left:0!important;padding-right:0!important}}';
const page = (name, width, height, subtitle, body) => ({ name, group: G, width, height, subtitle, body, style: STYLE, pre: PRE });
// Times stay on one line.
const esc = text => text.replace(/'/g, '’').replace(/(\d) (AM|PM)/g, '$1\u00a0$2').replace(/(Dec) (\d)/g, '$1\u00a0$2');
const crumbs = (...labels) => `[${labels.map(label => `{ label: '${label}' }`).join(', ')}]`;
const shell = (active, crumb, body) => `h(Shell, { active: '${active}', sections: ADM_NAV, user: BEKA, crumbs: ${crumb} },
  ${body})`;
const BADGE = (tone, label) => `h(U.Badge, { tone: '${tone}', dot: true }, '${esc(label)}')`;
const LINK = text => `h('a', { className: 'link', href: '#' }, '${esc(text)}')`;
// A line under a state: words, then the setting it names as a link.
const LINE = ([text, link]) => `h('small', null, '${esc(text)}'${link ? `, ' ', ${LINK(link)}` : ''})`;

const TONE = { Failing: 'danger', Late: 'danger', 'No longer set up': 'danger', 'Not set up': 'neutral', Working: 'success', 'Nothing to do yet': 'neutral', Off: 'neutral' };
// One job: [name, how often, last finished, state, lines under the state]
const J = {
  google: ['Reading Google Workspace', 'Every hour, 7 AM to 7 PM Eastern', 'Dec 22, 10:14 AM', 'Failing', [['Google refused the key'], ['Last worked Dec 21, 6:58 PM']]],
  safety: ['Safety reminders', 'Every 10 minutes', 'Dec 22, 6:40 AM', 'Late', [['Should have finished by 7:10 AM']]],
  telegram: ['Reading Telegram', 'Every 30 seconds, or kept open', 'Dec 22, 10:21 AM', 'Working'],
  staff: ['Staff alerts', 'Every 2 minutes', 'Dec 22, 10:20 AM', 'Working'],
  applicant: ['Applicant updates', 'Every 2 minutes', 'Dec 22, 10:20 AM', 'Working'],
  groups: ['Telegram group messages', 'Every minute', 'Dec 22, 10:21 AM', 'Working'],
  ann: ['Announcements', 'Every minute', 'Dec 22, 10:21 AM', 'Working'],
  leaving: ['Last days, leave and overdue removals', 'Every 10 minutes', 'Dec 22, 10:12 AM', 'Working'],
  insurance: ['Insurance reminders', 'Every hour', 'Dec 22, 9:31 AM', 'Working'],
  copiesA: ['Saving new hires’ signed copies', 'Every 2 minutes', 'Dec 22, 10:20 AM', 'Working'],
  copiesD: ['Saving drivers’ signed copies', 'Every 2 minutes', 'Dec 22, 10:20 AM', 'Working'],
  scan: ['Clearing leftover files', 'Every 6 hours', 'Dec 22, 6:31 AM', 'Working'],
  videos: ['Keeping claim videos', 'Every minute', 'Dec 22, 10:21 AM', 'Working'],
  help: ['Help requests: closing ones nobody answered', 'Every 10 minutes', 'Dec 22, 10:13 AM', 'Working'],
  follow: ['Follow-ups after removals: catching up', 'Every hour', 'Dec 22, 9:32 AM', 'Working'],
  mc: ['Reading Google Workspace: Lakeside Carriers', 'Every hour, 7 AM to 7 PM Eastern', 'Dec 22, 9:59 AM', 'Working'],
  retention: ['Keeping records', 'Mondays, checked every hour', 'Dec 22, 9:36 AM', 'Nothing to do yet'],
  rc: ['Reading RingCentral', 'Every hour, 7 AM to 7 PM Eastern', 'Dec 19, 4:02 PM', 'Off', [['Turned off in', 'Settings › RingCentral']]],
  transfers: ['Google: moving leavers’ Drive files', 'Every 15 minutes, 7 AM to 7 PM Eastern', 'Not yet', 'Off', [['Turned off in the API’s settings on Render']]],
};
const OK = ['telegram', 'staff', 'applicant', 'groups', 'ann', 'leaving', 'insurance', 'copiesA', 'copiesD', 'scan', 'videos', 'help', 'follow', 'mc'].map(key => J[key]);
const QUIET = [J.retention, J.rc, J.transfers];
const STATE = ([, , , state, lines = []]) => `h('div', { className: 'cell' }, ${[BADGE(TONE[state], state), ...lines.map(LINE)].join(', ')})`;
const ROWSCARD = rows => `h(U.Card, { title: 'Background jobs', description: 'What needs a look comes first. Finished means the run ended, even if it failed or had nothing to do.', flush: true },
      h(U.Table, { caption: 'Background jobs', columns: [{ key: 'j', label: 'Job', primary: true }, { key: 'l', label: 'Last finished', nowrap: true, muted: true }, { key: 's', label: 'State' }],
        rows: [${rows.map(row => `{ j: h('div', { className: 'cell' }, h('span', null, '${esc(row[0])}'), h('small', null, '${esc(row[1])}')), l: '${row[2]}', s: ${STATE(row)} }`).join(',\n        ')}] }))`;
// At every width: the jobs that need a look (10 at most), then the rest behind one line, as Needs you does.
const JOBS = (rows, open) => {
  const bad = rows.filter(row => TONE[row[3]] === 'danger'), first = bad.slice(0, 10), rest = [...bad.slice(10), ...rows.filter(row => !bad.includes(row))];
  const table = list => ROWSCARD(list).replace(/^[\s\S]*?flush: true },\s*/, '').replace(/\)$/, '');
  return ROWSCARD(rows).replace(/flush: true },[\s\S]*$/, () => `flush: true }, ${first.length ? table(first) : `h('p', { className: 'small muted none' }, 'No job needs a look.')`}, ${MORE(open ? 'Show fewer jobs' : first.length ? `Show ${rest.length} other jobs` : `Show all ${rest.length} jobs`, open)}${open ? `, ${table(rest)}` : ''})`);
};
const MORE = (text, open) => `h('div', { className: 'more' }, h(U.Icon, { name: 'chevron-down', size: 'sm'${open ? ", className: 'up'" : ''} }), '${text}')`;
const SETUP = `h(U.Card, { title: 'Set up', description: 'Shown only here, to administrators.' }, h(U.DescriptionList, { layout: 'rows', items: [{ label: 'File storage', value: 'Google Cloud Storage' }, { label: 'Email', value: 'Set up' }, { label: 'Telegram bot', value: 'Set up' }, { label: 'Claude', value: 'On · 143 of 2000 this month' }, { label: 'Google Workspace', value: 'Read-only checks on' }, { label: 'Database', value: 'PostgreSQL 16.16' }] }))`;
const MESSAGES = `h(U.Card, { title: 'Messages not delivered', description: 'The last 30 days, newest first.' }, h('p', { className: 'small muted', style: { margin: 0 } }, 'Nothing undelivered.'))`;
const FAIL = items => `h(U.Card, { title: 'What these problems mean', description: 'Each problem once, with what to do.', flush: true }, h('dl', { className: 'fail' }, ${items.map(([t, means, todo]) => `h('div', null, h('dt', null, '${esc(t)}'), h('dd', null, '${esc(means)}'), h('dd', null, h('b', null, 'What to do: '), '${esc(todo)}'))`).join(', ')}))`;
const WORDS = {
  key: ['Google refused the key', 'Google refused the service account’s key.', 'Make a new key in Google Cloud. For the main company, replace it in the API’s secret settings on Render. For another MC, use Replace key in Settings › Google Workspace.'],
  late: ['Late', 'The job hasn’t finished a run when it should have, so its work is waiting.', 'If the server just restarted, wait 15 minutes. If it doesn’t finish soon, restart the API service on Render, which starts every job again.'],
  setup: ['No longer set up', 'The server no longer has the setting this job needs, so its work has stopped.', 'Check the API’s secret settings on Render. A deploy may have lost one. Then restart the API service.'],
};
const HEAD = `h(U.PageHeader, { title: 'System health', description: 'Messages that weren’t delivered, the background jobs and what is set up.' })`;
const SEE = `h(U.Button, { size: 'sm', variant: 'outline', iconRight: 'arrow-down' }, 'See background jobs')`;
const ALERT = (tone, title, text, see) => `h(U.Alert, { tone: '${tone}', title: '${esc(title)}'${see ? `, actions: ${SEE}` : ''} }${text ? `, '${esc(text)}'` : ''})`;
const HEALTH = (alert, rows, words, open) => shell('health', crumbs('Admin', 'System health'), [HEAD, alert, MESSAGES, `h('div', { className: 'jobs' }, ${JOBS(rows, open)}, h('div', { className: 'stack' }, ${[...(words ? [FAIL(words)] : []), SETUP].join(', ')}))`].join(',\n  '));

const NEEDS = HEALTH(ALERT('warning', 'Failing: Reading Google Workspace · Late: Safety reminders', 'No undelivered messages in the last 30 days.', true), [J.google, J.safety, ...OK, ...QUIET], [WORDS.key, WORDS.late]);
const G_OK = ['Reading Google Workspace', J.google[1], 'Dec 22, 9:58 AM', 'Working'], S_OK = ['Safety reminders', J.safety[1], 'Dec 22, 10:15 AM', 'Working'];
const GREEN = HEALTH(ALERT('success', 'Everything is working', 'No undelivered messages in the last 30 days. Every job that is on and set up is running on time. 2 jobs are turned off.'), [...OK.slice(0, 6), S_OK, ...OK.slice(6, 13), G_OK, OK[13], ...QUIET]);
const OPENALL = HEALTH(ALERT('warning', 'Failing: Reading Google Workspace · Late: Safety reminders', 'No undelivered messages in the last 30 days.', true), [J.google, J.safety, ...OK, ...QUIET], [WORDS.key, WORDS.late], true);
// A big outage: every list stops at its limit.
const STOPPED = row => [row[0], row[1], /7 PM/.test(row[1]) ? 'Dec 21, 6:58 PM' : 'Dec 22, 6:40 AM', 'Late', [['Should have finished by ' + (/7 PM/.test(row[1]) ? '9:58 AM' : /hour/.test(row[1]) ? '9:40 AM' : /10 min/.test(row[1]) ? '7:10 AM' : '6:55 AM')]]];
const MISSED = [['Setup complete', 'Applicant updates', 'An applicant'], ['Review waiting', 'Staff alerts', 'A dispatch manager'], ['Removal waiting', 'Telegram groups', 'IT’s group'], ['Document reminder', 'Safety reminders', 'A driver'], ['Announcement', 'Announcements', 'A team’s group']];
const MANY = `h(U.Card, { title: 'Messages not delivered', description: 'The last 30 days: stuck ones first, then the newest. Showing 100 of 130.', flush: true }, h(U.Table, { caption: 'Messages not delivered', columns: [{ key: 'w', label: 'When', nowrap: true, muted: true }, { key: 'k', label: 'What', primary: true }, { key: 't', label: 'To' }, { key: 'y', label: 'Why' }], rows: [${Array.from({ length: 10 }, (_, i) => [MISSED[i % 5], i]).map(([[what, box, to], i]) => `{ w: '${esc(`Dec 22, 6:${39 - i * 2} AM`)}', k: h('div', { className: 'cell' }, h('span', null, '${esc(what)}'), h('small', null, '${box}')), t: '${esc(to)}', y: h('div', { className: 'cell' }, ${BADGE(i < 2 ? 'warning' : 'danger', i < 2 ? 'Stuck sending' : 'Not delivered')}${i < 2 ? '' : ", h('small', null, 'Couldn’t reach the service')"}) }`).join(', ')}] }), ${MORE('Show 90 more')})`;
const OUTAGE = HEALTH(ALERT('warning', 'Late: Reading Telegram, Staff alerts and 13 more jobs', '130 messages not delivered in the last 30 days.', true), [...OK.slice(0, 6), J.safety, ...OK.slice(6).filter(row => row !== J.scan), G_OK].map(STOPPED).concat([J.scan], QUIET), [WORDS.late, ['Couldn’t reach the service', 'The server couldn’t reach the service at all.', 'Usually brief. If it lasts more than an hour, check the service’s status and the server’s logs.']]).replace(MESSAGES, MANY);
const LOST = (name, every) => [name, every, 'Dec 20, 5:43 PM', 'No longer set up', [['Worked until Dec 20, 5:43 PM'], ['The Telegram bot isn’t set up any more']]];
const LOSTPAGE = HEALTH(ALERT('warning', 'No longer set up: Reading Telegram, Telegram group messages and 1 more job', 'Telegram alerts are being skipped. 4 messages not delivered in the last 30 days.', true),
  [LOST(...J.telegram), LOST(...J.groups), LOST(...J.ann), [...J.staff, [['Emails only: the Telegram bot isn’t set up']]], ...OK.filter(row => ![J.telegram, J.staff, J.groups, J.ann].includes(row)), G_OK, S_OK, ...QUIET], [WORDS.setup]).replace(MESSAGES, `h(U.Card, { title: 'Messages not delivered', description: 'The last 30 days, newest first.' }, h('p', { className: 'small muted', style: { margin: 0 } }, '4 messages, listed as today.'))`).replace("{ label: 'Telegram bot', value: 'Set up' }", "{ label: 'Telegram bot', value: 'Not set up' }");

const ONE = (title, text, rows) => `h('section', null, h('h2', null, '${esc(title)}'), h('p', { className: 'small muted', style: { margin: '0 0 var(--space-2)' } }, '${esc(text)}'), ${ROWSCARD(rows).replace(/title: 'Background jobs', description: '[^']*', /, '')})`;
const STATES = `h('div', { className: 'page' }, h('div', { className: 'states', style: { padding: 'var(--space-6)' } }, ${[
  ONE('Needs a look', 'These are named in the banner and in Needs you.', [J.google, J.safety, LOST(...J.telegram),
    ['Safety reminders', J.safety[1], 'Dec 21, 6:40 AM', 'Late', [['Should have finished by Dec 21, 7:10 AM'], ['Server restarted Dec 22, 10:19 AM']]],
    ['Keeping claim videos', J.videos[1], 'Not yet', 'Late', [['Should have finished by 9:15 AM']]],
    ['Keeping records', J.retention[1], 'Dec 22, 9:36 AM', 'Failing', [['Didn’t finish on Monday, Dec 21'], ['Runs again Monday, Dec 28']]],
    ['Reading Google Workspace: Harbor Line', J.google[1], 'Dec 21, 6:20 PM', 'Failing', [['Its key can’t be opened on this server. Replace it in', 'Settings › Google Workspace']]],
    ['Reading Google Workspace: Lakeside Carriers', J.google[1], 'Dec 21, 6:21 PM', 'Failing', [['The new key hasn’t been tested. Test it in', 'Settings › Google Workspace']]],
    ['Reading RingCentral', J.google[1], 'Dec 22, 8:04 AM', 'Failing', [['RingCentral refused the workspace’s sign-in. Fix it in', 'Settings › RingCentral']]]]),
  ONE('Doesn’t need a look', 'None of these changes the banner’s color.', [J.staff, J.retention,
    ['Keeping records', J.retention[1], 'Dec 22, 9:36 AM', 'Off', [['Deleting is turned off in', 'Keeping records']]], J.rc,
    ['Reading Google Workspace', J.google[1], 'Dec 19, 4:10 PM', 'Off', [['Checks turned off in', 'Settings › Google Workspace']]],
    ['Reading Google Workspace: Lakeside Carriers', J.google[1], 'Dec 19, 4:11 PM', 'Off', [['Checks turned off in', 'Settings › Google Workspace']]], J.transfers,
    ['Google: moving leavers’ Drive files', J.transfers[1], 'Dec 19, 4:00 PM', 'Off', [['Actions turned off in', 'Settings › Google Workspace']]],
    ['Saving drivers’ signed copies', J.copiesD[1], 'Not yet', 'Not set up', [['File storage isn’t set up']]]])].join(', ')}))`;

// Needs you ------------------------------------------------------------------------------------------------------------------
const URG = items => `h('ul', { className: 'urg' }, ${items.map(([tone, icon, title, detail, action]) => `h('li', null, h(U.Icon, { name: '${icon}', className: '${tone}' }), h('div', null, h('b', null, '${esc(title)}'), h('span', null, '${esc(detail)}')), h(U.Button, { size: 'sm', variant: 'outline' }, '${esc(action)}'))`).join(', ')})`;
const ONEJOB = ['d', 'server-off', 'Late: Safety reminders', 'Last finished 6:40 AM · should have finished by 7:10 AM', 'Open System health'];
const TWOJOBS = ['d', 'server-off', '2 background jobs need a look', 'Failing: Reading Google Workspace · Late: Safety reminders', 'Open System health'];
const FAILJOB = ['d', 'server-off', 'Failing: Reading Google Workspace', 'Google refused the key · last worked Dec 21, 6:58 PM', 'Open System health'];
const LOSTJOB = ['d', 'server-off', '3 background jobs need a look', 'No longer set up: Reading Telegram, Telegram group messages and 1 more job', 'Open System health'];
const OLDJOB = ['d', 'server-off', 'Late: Safety reminders', 'Last finished Dec 21, 6:40 AM · should have finished by Dec 21, 7:10 AM', 'Open System health'];
const ALLJOBS = ['d', 'server-off', '18 background jobs need a look', 'Late: Reading Telegram, Staff alerts and 16 more jobs', 'Open System health'];
const KEEPJOB = ['w', 'server-off', 'Failing: Keeping records', 'Didn’t finish on Monday · runs again Monday, Dec 28', 'Open System health'];
const REST = [['d', 'user-minus', 'Removal 2 days overdue: Taylor Brooks', 'Was due Dec 20', 'Open'], ['w', 'calendar-clock', 'Due today: Setup for Alex Kim', 'Due by the end of today', 'Open'], ['w', 'pause', 'Blocked: Setup for Drew Park', 'Due Dec 24', 'Open']];
const CARD = (rows, text = 'Background jobs first, then overdue, due today, blocked, messages that didn’t go and security.') => `h(U.Card, { title: 'Needs you', description: '${esc(text)}', flush: true }, ${URG(rows)})`;
const TILES = cls => `h('div', { className: '${cls}' }, h(U.StatCard, { label: 'Overdue', value: 1, tone: 'danger', href: '#' }), h(U.StatCard, { label: 'Due today', value: 1, tone: 'warning', href: '#' }), h(U.StatCard, { label: 'Blocked', value: 1, tone: 'warning', href: '#' }), h(U.StatCard, { label: 'Alerts not delivered', value: 0, tone: 'neutral', href: '#' }))`;
const HOME = shell('home', crumbs('Home'), `h(U.PageHeader, { title: 'Good morning, Morgan' }), ${TILES('tiles4')},
  h('div', { className: 'two' }, ${CARD([TWOJOBS, ...REST])}, h('div', { className: 'stack' }, h(U.Card, { title: 'Onboarding' }, h(U.DescriptionList, { layout: 'rows', items: [{ label: 'Waiting for review', value: '2' }] })), h(U.Card, { title: 'IT tasks' }, h(U.DescriptionList, { layout: 'rows', items: [{ label: 'Open', value: '7' }] }))))`);
const ROWS = `h('div', { className: 'page' }, h('div', { className: 'states', style: { padding: 'var(--space-6)' } }, h('section', null, h('h2', null, 'One row, whatever is wrong (each line is one case)'), h(U.Card, { flush: true }, ${URG([ONEJOB, OLDJOB, FAILJOB, TWOJOBS, LOSTJOB, ALLJOBS])})), h('section', null, h('h2', null, 'Keeping records alone: amber, below overdue work'), ${CARD([REST[0], KEEPJOB], 'Overdue first, then due today, blocked, messages that didn’t go and security.')}), h('section', null, h('h2', null, 'Only a job needs you'), ${CARD([ONEJOB], 'Nothing overdue, due today or blocked, but a background job needs a look.')})))`;

// Phone ----------------------------------------------------------------------------------------------------------------------
const PJOB = row => `h('li', null, h('div', { className: 'top' }, h('b', null, '${esc(row[0])}'), h('span', null, ${BADGE(TONE[row[3]], row[3])})), ${[...(row[4] || []), [row[2] === 'Not yet' ? 'Hasn’t finished a run yet' : `Last finished ${row[2]}`], [row[1]]].map(LINE).join(', ')})`;
const PJOBS = (rows, more, open) => `h(U.Card, { title: 'Background jobs', description: 'What needs a look comes first. Finished means the run ended, even if it failed or had nothing to do.', flush: true }, h('ul', { className: 'jl' }, ${(rows.length ? rows.map(PJOB) : [`h('li', { className: 'small muted' }, 'No job needs a look.')`]).join(', ')}), h('div', { className: 'more' }, h(U.Icon, { name: 'chevron-down', size: 'sm'${open ? ", className: 'up'" : ''} }), '${more}')${open ? `, h('ul', { className: 'jl' }, ${open.map(PJOB).join(', ')})` : ''})`;
const PHONEPAGE = (alert, jobs, words) => shell('health', crumbs('System health'), [`h(U.PageHeader, { title: 'System health' })`, alert, MESSAGES, jobs, ...(words ? [FAIL(words)] : []), SETUP].join(', '));
const PBAD = ALERT('warning', 'Failing: Reading Google Workspace · Late: Safety reminders', 'No undelivered messages in the last 30 days.', true);
const PHONE = PHONEPAGE(PBAD, PJOBS([J.google, J.safety], 'Show 17 other jobs'), [WORDS.key, WORDS.late]);
const PHONEOK = PHONEPAGE(ALERT('success', 'Everything is working', 'No undelivered messages in the last 30 days. Every job that is on and set up is running on time. 2 jobs are turned off.'), PJOBS([], 'Show all 19 jobs'));
const PHONEOPEN = PHONEPAGE(PBAD, PJOBS([J.google, J.safety], 'Show fewer jobs', [...OK, ...QUIET]), [WORDS.key, WORDS.late]);
const PHONEHOME = shell('home', crumbs('Home'), `h(U.PageHeader, { title: 'Good morning, Morgan' }), ${TILES('tiles2')}, ${CARD([TWOJOBS, ...REST])}`);

module.exports = [
  page('JobHealthNeedsLookScreen', 1440, 1200, 'Something needs a look: the banner names the jobs, which come first in the list; Off is grey and says where it was turned off', NEEDS),
  page('JobHealthWorkingScreen', 1440, 1000, 'Everything is working: green only when every job runs on time; jobs turned off are said, not counted', GREEN),
  page('JobHealthAllJobsScreen', 1440, 2000, 'The other jobs opened: Show fewer jobs folds them again', OPENALL),
  page('JobHealthOutageScreen', 1440, 2000, 'A big outage: ten jobs and ten messages show, the rest behind one line, and the page says when a list is cut', OUTAGE),
  page('JobHealthLostSetupScreen', 1440, 1200, 'A setting lost in a deploy: its jobs worked before, so they count as a problem and never as Off', LOSTPAGE),
  page('JobHealthStatesScreen', 1100, 1600, 'Every state a job can show, with its line', STATES),
  page('JobHealthHomeScreen', 1440, 800, 'The administrator’s home: one row at the top of Needs you for all jobs', HOME),
  page('JobHealthNeedsYouRowsScreen', 900, 900, 'The Needs you row in each case, and when nothing else needs you', ROWS),
  page('JobHealthPhoneScreen', 390, 1600, 'System health on a phone: jobs that need a look, the rest behind one line', PHONE),
  page('JobHealthPhoneWorkingScreen', 390, 1300, 'On a phone with nothing wrong: every job behind one line', PHONEOK),
  page('JobHealthPhoneListScreen', 390, 3000, 'On a phone with the other jobs open: settings links on their own line', PHONEOPEN),
  page('JobHealthHomePhoneScreen', 390, 1100, 'The home on a phone: the row at the top of Needs you', PHONEHOME),
];
// Shared with section 93 (pages104.cjs), which draws the same page.
module.exports.kit = { STYLE, PRE, esc, shell, crumbs, BADGE, LINE, J, OK, QUIET, JOBS, ROWSCARD, MORE, SETUP, FAIL, WORDS, HEAD, HEALTH, MESSAGES, URG, REST, CARD, PHONEPAGE, PJOBS, G_OK, S_OK };
