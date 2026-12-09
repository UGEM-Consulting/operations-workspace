// Section 68 (drawn Dec 9, 2026, for approval): Claude for IT and admin work. Asked for by the user on Dec 9 ("all possible ways
// to use AI on my work ... for my work for now"): the IT and admin ideas only. Today Claude is authorized for one thing, the
// masked text of flagged claims-group messages (section 61); every use here needs the user's approval of what is sent.
// Claude drafts and explains; a person decides and acts. Fictional people only.
const base = require('./pages76.cjs')[0];
const PRE = base.pre;
const STYLE = base.style
  + '.ai{border:1px solid color-mix(in srgb,var(--primary) 30%,var(--border));border-radius:var(--radius-md);background:color-mix(in srgb,var(--primary) 5%,var(--card));padding:var(--space-4);display:grid;gap:var(--space-3)}'
  + '.ai__head{display:flex;justify-content:space-between;align-items:center;gap:var(--space-2);flex-wrap:wrap}.ai__head b{font:600 15px/22px var(--font-sans)}'
  + '.ai ol,.ai ul{margin:0;padding-left:20px;display:grid;gap:6px;font:400 14px/21px var(--font-sans)}.ai p{margin:0;font:400 14px/21px var(--font-sans)}'
  + '.ai__foot{display:flex;flex-wrap:wrap;gap:var(--space-2);align-items:center;justify-content:space-between;font:400 12px/18px var(--font-sans);color:var(--muted-foreground)}'
  + '.sent{font:400 12px/18px var(--font-mono,monospace);background:var(--muted);border-radius:var(--radius-sm);padding:var(--space-3);white-space:pre-wrap;margin:0}';
const G = 'Claude for IT and admin work';
const page = (name, width, height, subtitle, body) => ({ name, group: G, width, height, subtitle, body, style: STYLE, pre: PRE });
const crumbs = (...labels) => `[${labels.map(label => `{ label: '${label}' }`).join(', ')}]`;
const esc = text => text.replace(/'/g, '’');
const NOTE = (title, text) => `h('div', { className: 'stack-sm' }, h('h3', null, '${esc(title)}'), h('p', { className: 'small muted' }, '${esc(text)}'))`;
const shell = (active, crumb, body) => `h(Shell, { active: '${active}', sections: ADM_NAV, user: BEKA, crumbs: ${crumb} },
  ${body})`;
const BADGE = (tone, label) => `h(U.Badge, { tone: '${tone}', dot: true }, '${esc(label)}')`;
const BTN = (label, variant = 'outline', icon) => `h(U.Button, { size: 'sm', variant: '${variant}'${icon ? `, icon: '${icon}'` : ''} }, '${esc(label)}')`;
const LIST = (tag, items) => `h('${tag}', null, ${items.map(i => `h('li', null, '${esc(i)}')`).join(', ')})`;
// Every Claude answer looks the same: marked as drafted by Claude, with what it read one click away.
const AI = (title, body, foot, actions) => `h('div', { className: 'ai' },
  h('div', { className: 'ai__head' }, h('b', null, '${esc(title)}'), ${BADGE('info', 'Drafted by Claude · check before using')}),
  ${body},
  h('div', { className: 'ai__foot' }, h('span', null, '${esc(foot)}'), h('div', { className: 'row' }, ${actions || BTN('What Claude read', 'ghost', 'eye')})))`;
const SENT = text => `h('pre', { className: 'sent' }, '${esc(text).replace(/\n/g, '\\n')}')`;

// 1. Morning plan on the Admin and IT home -------------------------------------------------------------------------------------
const PLAN = AI('Your plan for today', LIST('ol', [
  'Finish Taylor Brooks’s removal first: 2 days overdue and the GM has been told. RingCentral and the DAT seat are left.',
  'Unlock Casey Morgan only after a quick call; the lock ends at 10:42 anyway.',
  'Jamie Fox’s last day is today: start the removal after 5 PM Eastern.',
  'Alex Kim starts tomorrow: Google Workspace and RingCentral are still open.',
  'Relink the IT Telegram group (the bot was removed), or alerts only reach you personally.']),
  'Written at 8:01 AM from the Needs you list · 1 of 30 this month', `${BTN('Write again', 'ghost', 'rotate-ccw')}, ${BTN('What Claude read', 'ghost', 'eye')}`);
const HOME = shell('home', crumbs('Home'), `h(U.PageHeader, { title: 'Good morning, Morgan', description: 'Everything waiting for IT and administration, most urgent first.' }),
  h('div', { className: 'two' }, ${PLAN},
    h(U.Card, { title: 'Needs you', description: 'The list the plan was written from.' }, h('p', { className: 'small muted', style: { margin: 0 } }, '7 items · overdue 1 · due today 2 · blocked 1 · alerts 2 · security 1'))),
  ${NOTE('What it is', 'Each weekday morning (and on Write again) Claude turns the Needs you list into a short ordered plan, with a reason for each step. It changes nothing; every row still opens its own page.')},
  ${NOTE('What is sent', 'The Needs you rows as shown to you: task kind, first name and last initial, due dates, steps left and failure codes. Never emails, phone numbers, notes, passwords or anything from an application. Low sensitivity.')}`);
const HOME_PHONE = shell('home', crumbs('Home'), `h(U.PageHeader, { title: 'Good morning, Morgan' }), ${AI('Today', LIST('ol', ['Finish Taylor B.’s removal (2 days overdue).', 'Call Casey M., then unlock.', 'Jamie F.’s removal after 5 PM.']), '8:01 AM')}`);

// 2. Explain a failure on System health ------------------------------------------------------------------------------------------
const EXPLAIN = shell('health', crumbs('Admin', 'System health'), `h(U.PageHeader, { title: 'System health' }),
  h(U.Card, { title: 'Messages not delivered', flush: true },
    h(U.Table, { caption: 'Messages not delivered', columns: [{ key: 'k', label: 'What' }, { key: 'r', label: 'Why' }, { key: 'x', label: 'Actions', srOnly: true, align: 'right' }],
      rows: [{ k: 'IT setup waiting · IT group', r: 'FORBIDDEN · bot removed', x: h('div', { className: 'row' }, ${BTN('Explain', 'ghost', 'pen-line')}, ${BTN('Link the group again')}) }] })),
  ${AI('Why it failed and what to do', LIST('ul', [
    'Telegram answered 403: the bot is no longer in the IT group (someone removed it, or the group was deleted).',
    'Nothing more is sent there; your personal alerts still arrive because IT’s alerts fall back to you.',
    'Fix: add @ugem_workspace_bot back to the group, then Admin › Telegram › Link group and type the code in the group.',
    'Safe to ignore the 2 skipped rows; they won’t be re-sent.']), 'Read the failure code, the outbox and the job’s last 5 runs')}`);

// 3. Drafting notes and messages --------------------------------------------------------------------------------------------
const DRAFT = `h('div', { className: 'dlgbg' }, h(U.Dialog, { title: 'RingCentral for Drew Park', description: 'Blocked needs a reason.', open: true, footer: [h(U.Button, { key: 'c', variant: 'outline' }, 'Cancel'), h(U.Button, { key: 's' }, 'Save')] },
  h(U.Select, { label: 'Status', value: 'b', options: [{ value: 'b', label: 'Blocked' }] }),
  h(U.Textarea, { label: 'Notes', rows: 3, value: 'Waiting on RingCentral support (case opened Dec 6): the number can’t be assigned until they unlock the extension range. Follow up Dec 10.' }),
  h('div', { className: 'row' }, ${BTN('Draft with Claude', 'ghost', 'pen-line')}, h('span', { className: 'small muted' }, 'From what you typed: “rc support stuck ext range, followup wed”')),
  ${AI('Message to RingCentral support', `h('p', null, 'Hello, we still can’t assign a number to a new user because the extension range on our account is locked (case opened Dec 6). Could you unlock it or tell us what you need from us? Thank you.')`, 'Copy and send it yourself; nothing is sent from the workspace', `${BTN('Copy', 'ghost', 'copy')}`)}))`;

// 4. Step-by-step guide on a checklist ---------------------------------------------------------------------------------------
const GUIDE = shell('it', crumbs('IT', 'IT tasks', 'Removal: Taylor Brooks'), `h(U.PageHeader, { title: 'Removal: Taylor Brooks', description: 'Last day Dec 7 · Archive the email, forward to Avery Quinn for 30 days.' }),
  h('div', { className: 'two' },
    h(U.Card, { title: 'Google Workspace', description: 'Archive the account; forward new email to Avery Quinn for 30 days.' }, h(U.Select, { label: 'Status', value: 'p', options: [{ value: 'p', label: 'In progress' }] })),
    ${AI('How to do it in Google Admin', LIST('ol', [
      'Admin console › Users › open the account › Reset sign-in cookies, then Reset password (don’t share it).',
      'Email routing: add a recipient address map to forward to the manager’s address for 30 days.',
      'More options › Archive user (keeps mail and Drive; uses an Archived User licence).',
      'Back here: mark Completed and choose Archived.']), 'From the checklist step and the manager’s choice; no names or addresses')}),
  ${NOTE('Guides', 'Each IT step (Google Workspace, RingCentral, load boards, leave forwarding) can show steps written for the choice the manager made. Claude sees the step and the choice only. You can save a guide you like so it’s the same next time.')}`);

// 5. Accounts cleanup and 6. security watch --------------------------------------------------------------------------------
const CLEANUP = shell('register', crumbs('IT', 'Accounts register'), `h(U.PageHeader, { title: 'Accounts register' }),
  ${AI('Suggestions from Claude (weekly)', LIST('ol', [
    'Close the Truckstop seat held by Jordan W.: no sign-in recorded since Oct and they moved to an MC without Truckstop.',
    'Truckstop uses 12 of 10 paid seats: ending the 2 seats of people who left Dec 7 brings it to 10.',
    'dispatch.desk@ has no owner: 3 dispatchers list it as shared; record one owner.']), 'Read: account kinds, holders’ first name and last initial, status, MC, dates. Never the emails or numbers themselves', `${BTN('Open each', 'ghost')}, ${BTN('What Claude read', 'ghost', 'eye')}`)},
  ${AI('Security this week', LIST('ul', ['1 lockout (Casey M., Tue 9:58 AM), unlocked after a call.', '2 new trusted devices; both from the person’s usual browser.', '3 staff still without two-step verification; they all sign in weekly.']), 'Read the week’s security events: kind, role, time; never codes, IPs or devices’ details')},
  ${NOTE('Needs your decision', 'These two send names (first name, last initial) and account metadata to Claude. Medium sensitivity: approve them separately from the low-sensitivity ones.')}`);

// 7. Weekly IT report -----------------------------------------------------------------------------------------------------
const WEEKLY = shell('home', crumbs('Home', 'Weekly IT report'), `h(U.PageHeader, { title: 'IT this week', description: 'Mon Dec 1 – Fri Dec 5' }),
  ${AI('Weekly report', `h('p', null, '4 new hires set up (average 2.5 days from approval), 3 removals finished (1 late by 2 days), 2 people on leave suspended, 5 load board seat changes. Waiting: 1 blocked setup on RingCentral support. Next week: 2 last days (Dec 12, Dec 15).')`, 'From counts and dates only', `${BTN('Copy', 'ghost', 'copy')}, ${BTN('Send to the GM by Telegram', 'outline', 'send')}`)},
  h(U.TelegramPreview, { chat: 'UGEM Workspace', messages: [{ title: 'Weekly IT report', text: '4 set up · 3 removed (1 late) · 2 on leave · 5 seat changes. 1 blocked. Next week: 2 last days.', time: 'Fri 4:00 PM', button: 'Open IT tasks' }] }),
  ${NOTE('Sending', 'Sending the report to the GM would be a new Telegram message kind (counts only, no names). Needs your approval.')}`);

// 8. Settings › Claude: one switch per use, what each sends -----------------------------------------------------------------
const ROW = (label, sends, level, on) => `{ u: '${esc(label)}', s: '${esc(sends)}', l: ${BADGE(level === 'Low' ? 'success' : 'warning', level)}, o: h(U.Switch, { label: '${esc(label)}', hideLabel: true, checked: ${on} }) }`;
const SETTINGS = shell('settings', crumbs('Admin', 'Settings', 'Claude'), `h(U.PageHeader, { title: 'Claude', description: 'What Claude may read, use by use. Only administrators change this; every answer is marked as drafted by Claude.' }),
  h(U.Card, { title: 'Uses', flush: true }, h(U.Table, { caption: 'Claude uses', columns: [{ key: 'u', label: 'Use' }, { key: 's', label: 'What is sent' }, { key: 'l', label: 'Sensitivity' }, { key: 'o', label: 'On', align: 'right' }],
    rows: [${[
      ROW('Claims messages (built)', 'Masked text of flagged claims-group messages', 'Medium', true),
      ROW('Morning plan', 'Needs you rows: kinds, first name and initial, dates, codes', 'Low', false),
      ROW('Explain a failure', 'Failure code, outbox, job runs', 'Low', false),
      ROW('Draft notes and messages', 'Only what you type in the box', 'Low', false),
      ROW('Step-by-step guides', 'The checklist step and the manager’s choice', 'Low', false),
      ROW('Weekly IT report', 'Counts and dates', 'Low', false),
      ROW('Accounts suggestions', 'Account metadata with first name and initial', 'Medium', false),
      ROW('Security weekly', 'Security event kinds, roles and times', 'Medium', false)].join(', ')}] })),
  h(U.Input, { label: 'Monthly limit for IT and admin uses', type: 'number', value: '300', hint: 'About $1.50 a month at today’s price' }),
  ${NOTE('Never sent to Claude', 'Passwords, recovery or sign-in codes, SSNs, test results, medical details, ID photos, personal emails and phone numbers, IP addresses and application answers. Each use reads only from the list above; AGENTS.md records the same list.')}`);

module.exports = [
  page('AiMorningPlanScreen', 1440, 950, 'Admin and IT home: Claude writes today’s plan from the Needs you list', HOME),
  page('AiMorningPlanPhoneScreen', 390, 700, 'Today’s plan on a phone', HOME_PHONE),
  page('AiExplainFailureScreen', 1440, 850, 'System health: Explain says why a message failed and what to do', EXPLAIN),
  page('AiDraftNoteScreen', 1440, 900, 'Draft with Claude: a blocked-task note from a few words, and a message to a vendor you send yourself', DRAFT),
  page('AiGuideScreen', 1440, 950, 'A checklist step shows how to do it, written for the manager’s choice', GUIDE),
  page('AiAccountsSecurityScreen', 1440, 1000, 'Weekly suggestions for the Accounts register and a security summary (medium sensitivity, separate approval)', CLEANUP),
  page('AiWeeklyReportScreen', 1440, 950, 'The weekly IT report, with an optional Telegram copy to the GM', WEEKLY),
  page('AiSettingsScreen', 1440, 1050, 'Settings › Claude: one switch per use, with what each sends and its sensitivity', SETTINGS),
];
