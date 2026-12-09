// Section 68 (drawn Dec 9, 2026, revised after review the same day, for approval): Claude for IT and admin work. Asked for by the
// user on Dec 9 ("all possible ways to use AI on my work ... for my work for now"). After review, three uses stay (a morning plan
// with no names sent, drafting notes and vendor messages from masked text, and guides drafted in Settings and checked by a person
// before they show); failure explanations are fixed wording with no Claude; the accounts suggestions, security weekly and weekly
// report were dropped (section 67 shows those flags and counts; the user decided on Dec 9 against a weekly Telegram summary).
// Fictional people only.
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
const AI = (title, body, foot, actions, badge = 'Drafted by Claude · check before using') => `h('div', { className: 'ai' },
  h('div', { className: 'ai__head' }, h('b', null, '${esc(title)}'), ${BADGE('info', badge)}),
  ${body},
  h('div', { className: 'ai__foot' }, h('span', null, '${esc(foot)}'), h('div', { className: 'row' }, ${actions || BTN('What Claude read', 'ghost', 'eye')})))`;
const SENT = (title, text) => `h(U.Card, { title: '${esc(title)}' }, h('pre', { className: 'sent' }, '${esc(text).replace(/\n/g, '\\n')}'))`;

// 1. Morning plan: names never sent ----------------------------------------------------------------------------------------------
const PLAN = AI('Your plan for today', LIST('ol', [
  'Taylor Brooks’s removal first: 2 days overdue and the GM has been told. RingCentral and the load board seat are left.',
  'Casey Morgan is locked out: call them, then unlock (the lock ends at 10:42 anyway).',
  'Jamie Fox’s removal is due today.',
  'Alex Kim starts tomorrow: Google Workspace and RingCentral are still open.',
  'The IT Telegram group lost the bot: link it again so group alerts arrive.']),
  'Written at 8:01 AM from the Needs you list · names added back here, never sent', `${BTN('Write again', 'ghost', 'rotate-ccw')}, ${BTN('What Claude read', 'ghost', 'eye')}`);
const HOME = shell('home', crumbs('Home'), `h(U.PageHeader, { title: 'Good morning, Morgan', description: 'Everything waiting for IT and administration, most urgent first.' }),
  h('div', { className: 'two' }, ${PLAN},
    ${SENT('What Claude read', 'Today is Wednesday, Dec 9. Order these rows for one person doing IT. Answer with each row number once and a short reason; add nothing else.\n1. Removal · Person 1 · 2 days overdue · steps left: RingCentral, load board seat · GM told\n2. Lockout · Person 2 · lock ends 10:42\n3. Removal · Person 3 · due today\n4. Setup · Person 4 · first day tomorrow · steps left: Google Workspace, RingCentral\n5. Telegram group · IT · bot removed')}),
  ${NOTE('Names stay here', 'Each row goes to Claude as Person 1, Person 2… with its kind, dates, steps left and failure codes; the workspace puts the names back when the plan shows. Claude never gets names, emails, numbers or notes, so this use is Low.')},
  ${NOTE('A fixed shape', 'Claude answers only with row numbers and a short reason for each; the page builds the plan from the real rows, so Claude can’t merge, drop or invent one. A row number missing or repeated, or an answer in another shape, shows the Needs you order instead. Claude adds no rules or steps of its own.')},
  ${NOTE('Least value of the three', 'Needs you is already ordered most urgent first, so the plan is a reading aid, off until you turn it on. Kept, off until you turn it on (decided Dec 9).')}`);
const HOME_PHONE = shell('home', crumbs('Home'), `h(U.PageHeader, { title: 'Good morning, Morgan' }), ${AI('Today', LIST('ol', ['Taylor Brooks’s removal (2 days overdue).', 'Call Casey Morgan, then unlock.', 'Jamie Fox’s removal is due today.']), '8:01 AM · names never sent')}`);

// 2. Drafting a note or a vendor message, from masked text -------------------------------------------------------------------
const DRAFT = `h('div', { className: 'dlgbg' }, h(U.Dialog, { title: 'RingCentral for Drew Park', description: 'Blocked needs a reason.', open: true, footer: [h(U.Button, { key: 'c', variant: 'outline' }, 'Cancel'), h(U.Button, { key: 's' }, 'Save')] },
  h(U.Select, { label: 'Status', value: 'b', options: [{ value: 'b', label: 'Blocked' }] }),
  h(U.Textarea, { label: 'Notes', rows: 3, value: 'rc support stuck ext range, case 48213, call them back 469 555 0142 wed' }),
  h('div', { className: 'row' }, ${BTN('Draft the note', 'outline', 'pen-line')}, ${BTN('Draft a message to the vendor', 'ghost', 'send')}),
  h('p', { className: 'small muted', style: { margin: 0 } }, 'Claude reads what you typed with numbers and emails masked and numbered ([number 1], [number 2]); the workspace puts them back in the draft. Never type passwords here.'),
  ${AI('Note (draft)', `h('p', null, 'Waiting on RingCentral support (case 48213): the number can’t be assigned until they unlock the extension range. Call them back Wednesday at 469 555 0142.')`, 'Read: “rc support stuck ext range, case [number 1], call them back [number 2] wed” · numbers put back here', `${BTN('Use as note', 'outline', 'check')}, ${BTN('Discard', 'ghost')}`)}))`;
const VENDOR = `h('div', { className: 'dlgbg' }, h(U.Dialog, { title: 'Message to the vendor (draft)', description: 'Copy it and send it yourself. Nothing is sent from the workspace.', open: true, footer: [h(U.Button, { key: 'c', variant: 'outline' }, 'Close')] },
  ${AI('Message to RingCentral support', `h('p', null, 'Hello, we still can’t assign a number to a new user because the extension range on our account is locked (case 48213). Could you unlock it or tell us what you need from us? Thank you.')`, 'The case number was masked for Claude and put back here', `${BTN('Copy', 'ghost', 'copy')}`)}))`;

// 3. Guides: drafted in Settings, shown only once checked -----------------------------------------------------------------------
const GUIDES = shell('settings', crumbs('Admin', 'Settings', 'IT guides'), `h(U.PageHeader, { title: 'IT guides', description: 'How to do each checklist step in Google Admin, RingCentral and the load boards. Only checked guides show on checklists.' }),
  h(U.Card, { flush: true }, h(U.Table, { caption: 'IT guides', columns: [{ key: 's', label: 'Step' }, { key: 'c', label: 'For' }, { key: 'st', label: 'State' }, { key: 'x', label: 'Actions', srOnly: true, align: 'right' }],
    rows: [
      { s: 'Google Workspace · removal', c: 'Archive, forward 30 days', st: ${BADGE('success', 'Checked · Morgan Ellis, Dec 9')}, x: ${BTN('Edit')} },
      { s: 'Google Workspace · removal', c: 'Delete', st: ${BADGE('warning', 'Drafted by Claude · not checked')}, x: ${BTN('Review')} },
      { s: 'RingCentral · removal', c: 'Turn off user, SMS, recording', st: ${BADGE('neutral', 'No guide')}, x: ${BTN('Draft with Claude', 'ghost', 'pen-line')} }] })),
  ${AI('Google Workspace · removal · Delete', LIST('ol', [
    'Check with the manager that nothing in the mailbox or Drive must be kept: Google restores a deleted user for only 20 days.',
    'Transfer their Drive files to the manager (Admin console › Users › the user › Delete › transfer data).',
    'Delete the user. Note today’s date; after 20 days it can’t be restored.',
    'Back here: mark Completed and choose Deleted.']), 'Drafted from the step and the choice only; nothing about people', `${BTN('Edit', 'ghost', 'pen-line')}, ${BTN('Mark as checked', 'outline', 'check')}`, 'Drafted by Claude · not checked')},
  ${NOTE('Checked before it shows', 'As with section 66’s drafts: Claude drafts a guide here, it stays Not checked and never shows on a checklist until you edit it as needed and press Mark as checked. Claude doesn’t know how our Google Admin or RingCentral are set up, and a wrong step there can lose an account. Changing a checked guide makes it Not checked again.')}`);
const GUIDE = shell('it', crumbs('IT', 'IT tasks', 'Removal: Taylor Brooks'), `h(U.PageHeader, { title: 'Removal: Taylor Brooks', description: 'Last day Dec 7 · Archive the email, forward to Avery Quinn for 30 days.' }),
  h('div', { className: 'two' },
    h(U.Card, { title: 'Google Workspace', description: 'Archive the account; forward new email to Avery Quinn for 30 days.' }, h(U.Select, { label: 'Status', value: 'p', options: [{ value: 'p', label: 'In progress' }] })),
    ${AI('How to do it', LIST('ol', [
      'Admin console › Users › the user › Reset sign-in cookies, then Reset password (don’t share it).',
      'Set up forwarding to the manager for 30 days (our routing rule “Leavers forward”).',
      'More options › Archive user.',
      'Back here: mark Completed and choose Archived.']), 'IT guide checked by Morgan Ellis, Dec 9', `${BTN('Open in IT guides', 'ghost')}`, 'Checked guide')}),
  ${NOTE('On the checklist', 'Only a checked guide shows, for the choice the manager made. A step with no checked guide shows nothing; nothing is written live here.')}`);

// 4. Failure explanations: fixed wording, no Claude ---------------------------------------------------------------------------
const FAILURES = shell('health', crumbs('Admin', 'System health'), `h(U.PageHeader, { title: 'System health' }),
  h(U.Card, { title: 'Messages not delivered', flush: true },
    h(U.Table, { caption: 'Messages not delivered', columns: [{ key: 'k', label: 'What' }, { key: 'r', label: 'Why' }, { key: 'x', label: 'Actions', srOnly: true, align: 'right' }],
      rows: [{ k: 'IT setup waiting · IT group', r: 'FORBIDDEN · bot removed', x: ${BTN('Link the group again')} }] })),
  h(U.Card, { title: 'What FORBIDDEN means', description: 'Written once for each failure code; no Claude.' },
    h('p', { className: 'small', style: { margin: 0 } }, 'Telegram refused the message: the bot is no longer in the group, or the person blocked it. Nothing more is sent there. IT’s alerts still reach IT people personally. To fix it, add the bot back to the group and link it again in Admin › Telegram.')),
  ${NOTE('Fixed wording', 'Failure codes are a short fixed list (FORBIDDEN, NOT_CONNECTED, INACTIVE, NO_ADDRESS, NOT_RECIPIENT, NO_LONGER_DUE, MAX_ATTEMPTS, TIMEOUT, the mail codes, and Telegram’s RATE_LIMITED, UNCONFIRMED and its other permanent failures). Each gets one written explanation and what to do, kept with the code, always right, free, and nothing is sent anywhere. This replaces Explain a failure.')}`);

// 5. Settings › Claude: every use in one place ----------------------------------------------------------------------------------
const ROW = (group, label, sends, level, cost, on) => `{ g: '${esc(group)}', u: '${esc(label)}', s: '${esc(sends)}', l: ${BADGE(level === 'Low' ? 'success' : 'warning', level)}, c: '${esc(cost)}', o: h(U.Switch, { label: '${esc(label)}', hideLabel: true, checked: ${on} }) }`;
const SETTINGS = shell('settings', crumbs('Admin', 'Settings', 'Claude'), `h(U.PageHeader, { title: 'Claude', description: 'Every use of Claude in the workspace, what each sends, and its monthly limit. Only administrators change this.' }),
  h(U.Card, { title: 'Uses', flush: true }, h(U.Table, { caption: 'Claude uses', columns: [{ key: 'g', label: 'Area' }, { key: 'u', label: 'Use' }, { key: 's', label: 'What is sent' }, { key: 'l', label: 'Sensitivity' }, { key: 'c', label: 'About each' }, { key: 'o', label: 'On', align: 'right' }],
    rows: [${[
      ROW('Claims (section 61)', 'Keyword checks', 'Masked text of flagged claims-group messages', 'Medium', '$0.005', true),
      ROW('Claims (section 66)', 'Translations', 'Masked text of messages kept in a report', 'Medium', '$0.002', true),
      ROW('Claims (section 66)', 'Draft with Claude', 'The English words of the claims manager’s boxes', 'Low', '$0.01', true),
      ROW('IT and admin', 'Morning plan', 'Needs you rows as Person 1, 2…: kinds, dates, steps, codes', 'Low', 'about $0.02 (estimate)', false),
      ROW('IT and admin', 'Draft notes and vendor messages', 'What you typed, numbers and emails masked', 'Medium', 'about $0.01 (estimate)', false),
      ROW('IT and admin', 'Draft IT guides', 'The step and the manager’s choice', 'Low', 'about $0.03 (estimate)', false),
      ROW('IT and admin (section 69)', 'Sort unclear mentions of IT', 'The masked text of the one message that mentions IT', 'Medium', '$0.005', true),
      ROW('IT and admin (section 69)', 'English line on Help tickets', 'Masked text of Russian or Kyrgyz ticket messages', 'Medium', '$0.002', false)].join(', ')}] })),
  h(U.Card, { title: 'Monthly limits', description: 'Three limits, so one area can’t use up another’s.' },
    h(U.DescriptionList, { layout: 'rows', items: [{ label: 'Claims keyword checks', value: '143 of 2,000 · about $0.72' }, { label: 'Translations and drafts (claims)', value: '310 of 3,000 · about $0.65' }, { label: 'IT and admin', value: '0 of 200 · new; set after a week of real counts (mention sorting adds to it)' }] })),
  ${NOTE('Never sent to Claude', 'Names (the morning plan sends Person 1, 2…), passwords and codes, SSNs, test results, medical details, ID photos, personal emails and phone numbers (masked in typed text), IP addresses, devices and application answers. Each use reads only what its row says; AGENTS.md lists the same.')},
  ${NOTE('Costs', 'Claims prices are the ones in the code today. The IT and admin ones are estimates from the length of what each sends, to be set from measured use once built.')}`);

module.exports = [
  page('AiMorningPlanScreen', 1440, 1050, 'Admin and IT home: Claude orders the Needs you list; names are sent as Person 1, 2… and put back here', HOME),
  page('AiMorningPlanPhoneScreen', 390, 700, 'Today’s plan on a phone', HOME_PHONE),
  page('AiDraftNoteScreen', 1440, 900, 'Draft the note (Use as note) or a vendor message, from what you typed with numbers and emails masked', DRAFT),
  page('AiVendorMessageScreen', 1440, 650, 'The vendor message draft: copy and send it yourself', VENDOR),
  page('AiGuidesSettingsScreen', 1440, 1050, 'Settings › IT guides: Claude drafts a guide; it shows on checklists only after you mark it checked', GUIDES),
  page('AiGuideScreen', 1440, 950, 'A checklist step shows its checked guide for the manager’s choice', GUIDE),
  page('FailureWordsScreen', 1440, 800, 'System health: each failure code has fixed wording on what it means and what to do (no Claude)', FAILURES),
  page('AiSettingsScreen', 1440, 1150, 'Settings › Claude: every use (claims and IT), what each sends, cost per use and three monthly limits', SETTINGS),
];
