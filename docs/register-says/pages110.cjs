// Section 99 (drawn Dec 29, 2026, for approval; rules sheet docs/workflow/sheets/section-99-register-says.md): the Accounts register
// says what Google and RingCentral said at the last read, puts what is still on first, and the home page warns about it. Built from
// section 87's screens and section 90's home. Fictional people, example.test addresses and 555-01xx numbers only.
const base = require('./pages98.cjs').find(x => x.name === 'RegisterAttentionScreen');
const homeBase = require('./pages101.cjs').find(x => x.name === 'JobHealthHomeScreen');
const G = 'Accounts register: what Google and RingCentral say';
const EXTRA = '.says,.who>span.says{display:flex;gap:6px;align-items:flex-start;font:500 13px/20px var(--font-sans)}.says .uo-icon{width:16px;height:16px;flex:none;margin-top:2px}.says.d .uo-icon{color:var(--danger)}.says.w .uo-icon{color:var(--warning)}.says.o .uo-icon,.says.n .uo-icon{color:var(--muted-foreground)}.says.n{font-weight:400;color:var(--muted-foreground)}'
  + '.lists{display:grid;gap:var(--space-5)}.reads{margin:0;font:400 13px/20px var(--font-sans);color:var(--muted-foreground)}.lh{display:grid;gap:2px}.lh h2{margin:0;font:600 16px/24px var(--font-sans)}.lh p{margin:0;font:400 13px/20px var(--font-sans);color:var(--muted-foreground)}'
  // The four lists' tables share one set of column widths, so they line up down the page.
  + '.lists table{table-layout:fixed;width:100%}.lists th:nth-child(1){width:28%}.lists th:nth-child(2){width:20%}.lists th:nth-child(3){width:32%}.lists th:nth-child(4){width:20%}.lists td{overflow-wrap:anywhere;vertical-align:top}'
  + '@media (max-width:639px){.regcards .regact>button{min-height:44px}}';
const page = (name, width, height, subtitle, body, home) => ({ name, group: G, width, height, subtitle, body, style: (home ? homeBase : base).style + EXTRA, pre: (home ? homeBase : base).pre });
const esc = text => String(text).replace(/'/g, '’').replace(/(\d) (AM|PM)/g, '$1\u00a0$2').replace(/(Dec|Nov|Oct) (\d)/g, '$1\u00a0$2');
const T = text => `'${esc(text)}'`;
const shell = (body, ...crumbs) => `h(Shell, { active: 'register', sections: REG_NAV, user: IT, crumbs: [${['IT', 'Accounts register', ...crumbs].map(label => `{ label: ${T(label)} }`).join(', ')}] },
  ${body})`;
const BADGE = (tone, label) => `h(U.Badge, { tone: '${tone}', dot: true }, ${T(label)})`;
const ON = BADGE('danger', 'Still on'), OPEN = BADGE('danger', 'Still open for someone who left'), OFF = BADGE('info', 'Off, not recorded as closed'), OWNER = BADGE('warning', 'No owner'), TWO = BADGE('warning', 'Held by 2 people'), USE = BADGE('success', 'In use'), CLOSED = BADGE('neutral', 'Closed');
const BTN = (label, about, variant = 'outline') => `h(U.Button, { size: 'sm', variant: '${variant}', 'aria-label': ${T(`${label}: ${about}`)} }, ${T(label)})`;
const MENU = (about, items) => `h(U.DropdownMenu, { triggerIcon: 'ellipsis', label: ${T(`More for ${about}`)}, align: 'end', items: [${items.map(([label, icon]) => `{ label: ${T(label)}, icon: '${icon}' }`).join(', ')}] })`;
const ACT = (about, button, menu) => button || menu ? `h('div', { className: 'regact' }, ${[button && BTN(button, about), menu && MENU(about, menu)].filter(Boolean).join(', ')})` : 'null';
const ICON = { d: 'triangle-alert', w: 'triangle-alert', o: 'circle-check', n: 'circle-help' };
// What the last read said: d still on, w differs, o as it should be, n can't be checked.
const SAYS = ([tone, text]) => `h('span', { className: 'says ${tone}' }, h(U.Icon, { name: '${ICON[tone]}' }), h('span', null, ${T(text)}))`;
const MAILBOX = [['Record as company mailbox', 'mail']], LINE = [['Record as company line', 'phone']];

// [value, held by lines, badge, what the read says, why, button, menu]
const STILL = [
  ['casey.hart@example.test', ['Casey Hart', 'Left Dec 19 · IT setup'], ON, ['d', 'Active in Google. Signed in Dec 27, after their last day'], 'IT’s finished removal lists it, but it is still on.', 'Open comparison', null],
  ['(202) 555-0181', ['Sky Martin', 'Left Nov 30 · Manager’s record'], ON, ['d', 'Enabled in RingCentral'], 'IT’s finished removal didn’t list it.', 'Record as closed', LINE],
  ['quinn.reed@example.test', ['Quinn Reed', 'Left Dec 28 · IT setup'], ON, ['d', 'Active in Google. Signed in Dec 28'], 'On their open removal.', 'Open removal', null]];
const HAND = [
  ['drew.park@lakeside.example.test', ['Drew Park', 'Left Oct 4 · At another company'], OPEN, ['n', 'The workspace can’t check this email'], 'No removal lists it.', 'Record as closed', MAILBOX],
  ['Seat on Lakeside DAT', ['Casey Hart', 'Left Dec 19'], OPEN, ['n', 'The workspace can’t check load boards'], 'No open removal lists it.', 'Open account', null, 'Load board seat']];
const FIX = [
  ['loads.blue@example.test', ['Nobody', 'Used by Riley Stone, Jordan Vale'], OWNER, ['o', 'Active in Google'], 'People here use it, but it is on nobody’s record.', 'Record as company mailbox', null],
  ['(202) 555-0163', ['Riley Stone', 'IT setup', 'Jordan Vale', 'Manager’s record'], TWO, ['o', 'Enabled in RingCentral'], 'Ask Jordan Vale’s manager to remove it from Jordan’s record. If Jordan uses it too, they then add it again as shared.', null, null],
  ['Bluebird DAT', ['12 of 11 seats used'], BADGE('warning', 'Over by 1'), null, 'End a seat nobody needs, or change the number of seats.', 'Open account', [['Edit number of seats', 'pen-line']], 'Load board account']];
const GONE = [
  ['taylor.reed@example.test', ['Taylor Reed', 'Left Nov 12 · Manager’s record'], OFF, ['o', 'Not in Google'], 'No removal lists it.', 'Record as closed', MAILBOX],
  ['(202) 555-0177', ['Morgan Fox', 'Left Dec 5 · IT setup'], OFF, ['o', 'Disabled in RingCentral'], 'On their open removal.', 'Open removal', null]];
const kindOf = row => row[7] || (row[0].startsWith('(') ? 'RingCentral number' : 'Company email');
const HELD = held => `h('span', { className: 'who' }, ${held.map(line => `h('span', { className: ${/^(Left |IT setup|Manager|At another|Also used|Used by|Handed)/.test(line) ? "'small muted'" : 'null'} }, ${T(line)})`).join(', ')})`;
const STATEOF = ([, , state, says, why]) => `h('span', { className: 'who' }, ${[state, says && SAYS(says), why && `h('span', { className: 'small muted' }, ${T(why)})`].filter(Boolean).join(', ')})`;
const TABLE = (caption, rows, kinds = true) => `h(U.Table, { caption: ${T(caption)}, columns: [{ key: 'v', label: ${kinds ? "'Account'" : "'Email or number'"} }, { key: 'h', label: 'Held by' }, { key: 's', label: 'State' }, { key: 'a', label: 'Actions', srOnly: true, align: 'right' }],
      rows: [${rows.map(row => `{ v: h('span', { className: 'who' }, h('span', { style: { overflowWrap: 'anywhere' } }, ${T(row[0])})${kinds ? `, h('span', { className: 'small muted' }, ${T(kindOf(row))})` : ''}), h: ${HELD(row[1])}, s: ${STATEOF(row)}, a: ${ACT(row[0], row[5], row[6])} }`).join(',\n        ')}] })`;
const LISTS = [
  ['Still on for people who left', 'They may still be able to sign in or call. Turn these off first.', STILL],
  ['Check by hand', 'The workspace can’t see whether these are off. Check each one where it is kept.', HAND],
  ['Records to correct', 'People here use these, but a record is missing or wrong.', FIX],
  ['Already off', 'Google or RingCentral says these are off or gone. Only the workspace still calls them open.', GONE]];
const HEADER = `h(U.PageHeader, { title: 'Accounts register', description: 'Every company email, RingCentral number and load board seat of dispatchers, supports and updaters, with who holds it. Office staff aren’t in it.', actions: h('div', { className: 'row' }, h(U.Button, { variant: 'outline' }, 'Compared with Google'), h(U.Button, { variant: 'outline' }, 'Compared with RingCentral')) })`;
const BAR = `h('div', { className: 'regbar' }, h(U.Input, { 'aria-label': 'Search email, number, person or load board account', icon: 'search', placeholder: 'Search email, number, person or account' }), h(U.Button, { variant: 'outline' }, 'Export CSV'))`;
const TABS = (value, counts) => `h(U.Tabs, { value: '${value}', label: 'Accounts register', items: [{ key: 'n', label: 'Needs attention', count: ${counts[0]} }, { key: 'e', label: 'Company emails', count: ${counts[1]} }, { key: 'r', label: 'RingCentral numbers', count: ${counts[2]} }, { key: 'b', label: 'Load boards', count: ${counts[3]} }] })`;
const ALERT = `h(U.Alert, { tone: 'danger', title: '3 accounts are still on for people who left' }, 'Also: 2 to check by hand, 3 records to correct and 2 already off.')`;
const READS = `h('p', { className: 'reads' }, ${T('Last read today: Google 2:05 PM, RingCentral 2:10 PM. A change made there since then shows after the next read.')})`;
const N = [10, 42, 39, 6];
const ATTENTION = shell(`${HEADER},
  ${ALERT},
  ${BAR},
  ${TABS('n', N)},
  ${READS},
  h('div', { className: 'lists' }, ${LISTS.map(([title, text, rows]) => `h(U.Card, { title: ${T(`${title} (${rows.length})`)}, description: ${T(text)}, flush: true }, ${TABLE(title, rows)})`).join(',\n    ')})`);

// ── Record as closed ───────────────────────────────────────────────────────────────────────────────────────────────────────
const DLG = (title, description, action, body) => `h(U.Dialog, { title: ${T(title)}, description: ${T(description)}, cancelLabel: 'Cancel', actions: [h(U.Button, { key: 'a' }, ${T(action)})] },
    h('div', { className: 'stack' }, ${body}))`;
const P = text => `h('p', { className: 'small', style: { margin: 0 } }, ${T(text)})`;
const NOTE = `h(U.Input, { label: 'Note', optional: true, width: 'full', hint: 'For example, where you checked. Never a password.' })`;
const WARN = (title, text) => `h(U.Alert, { tone: 'warning', title: ${T(title)} }, ${T(text)})`;
const GONE_DLG = DLG('Record taylor.reed@example.test as closed?', 'Company email · Taylor Reed, left Nov 12', 'Record as closed', [
  P('Google had no account with this email at 2:05 PM today. This only changes the register, not Google.'), NOTE].join(', '));
const ON_DLG = DLG('Record (202) 555-0181 as closed?', 'RingCentral number · Sky Martin, left Nov 30', 'Record as closed', [
  WARN('RingCentral said this is enabled at 2:10 PM today', 'Turn it off there first. If it is still on at the next read, this row comes back.'),
  P('This only changes the register, not RingCentral.'), NOTE].join(', '));
const BOTH_DLG = DLG('Record Drew Park’s account at Lakeside Logistics as closed?', 'drew.park@lakeside.example.test · (202) 555-0190 · left Oct 4', 'Record as closed', [
  P('This closes the email and the number together, here and on Drew’s page. Nothing changes in Google or RingCentral. Only an administrator can open it again, on Drew’s page.'),
  P('Email: Google had no account with it at 2:05 PM today.'),
  WARN('Number: RingCentral said it is enabled at 2:10 PM today', 'Turn it off there first. If it is still on at the next read, this row comes back.')].join(', '));
const over = (body, dialog) => body.replace(/\)\s*$/, `,\n  h('div', { className: 'dlgover' }, ${dialog}))`);

const EMAILROWS = [
  ['alex.kim@example.test', ['Alex Kim', 'IT setup'], USE, ['o', 'Active in Google. Signed in Dec 29'], '', null, null],
  STILL[0],
  ['jordan.vale@example.test', ['Jordan Vale', 'Manager’s record'], USE, ['w', 'Not in Google'], 'Counted on Compared with Google.', null, null],
  ['kim.lane@cedar.example.test', ['Kim Lane', 'At another company'], USE, ['n', 'The workspace can’t check this email'], '', null, null],
  ['robin.shaw@example.test', ['Robin Shaw', 'Left Sep 3 · IT setup'], CLOSED, ['o', 'Suspended in Google'], 'On IT’s finished removal.', null, null],
  GONE[0]];
const EMAILS = shell(`${HEADER},
  ${ALERT},
  ${BAR},
  ${TABS('e', N)},
  ${READS},
  h('div', { className: 'lists' }, h(U.Card, { title: 'Company emails', description: 'Each with who holds it, where it is recorded and what Google says.', flush: true },
    ${TABLE('Company emails', EMAILROWS, false)}))`);

// ── States ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────
const CARD = row => `h('li', null, h('span', null, ${row[2]}), h('span', { className: 'who' }, h('span', { className: 'big' }, ${T(row[0])}), h('span', { className: 'small muted' }, ${T(kindOf(row))})), ${row[3] ? `${SAYS(row[3])}, ` : ''}${HELD(row[1])}, h('span', { className: 'small muted' }, ${T(row[4])}), ${ACT(row[0], row[5], row[6])})`;
const CARDS = (...rows) => `h('ul', { className: 'regcards' }, ${rows.map(CARD).join(', ')})`;
const STATE = (title, body) => `h('div', null, h('h3', null, ${T(title)}), ${body})`;
const STATES = shell(`h(U.PageHeader, { title: 'Section 99: other states', meta: ['A design page'] }),
  h('div', { className: 'dstates' },
    ${STATE('Record as closed: an email and a number together, one still on', BOTH_DLG)},
    ${STATE('Couldn’t load what they say: today’s one list stays', WARN('Couldn’t load what Google and RingCentral say', 'The rows below go by the workspace’s records only. Reload to try again.'))},
    ${STATE('The last read failed', `h('p', { className: 'reads' }, ${T('Last read: Google today 9:05 AM (the read at 2:05 PM failed), RingCentral today 2:10 PM.')})`)},
    ${STATE('Nothing read for more than 24 hours: still on keeps its date', CARDS(['sam.hill@example.test', ['Sam Hill', 'Left Dec 20 · IT setup'], ON, ['d', 'Active in Google on Dec 27, the last read'], 'No removal lists it.', 'Record as closed', MAILBOX]))},
    ${STATE('Nothing read for more than 24 hours: gone is not trusted, so it is under Check by hand', CARDS(['taylor.reed@example.test', ['Taylor Reed', 'Left Nov 12 · Manager’s record'], OPEN, ['n', 'Google hasn’t been read since Dec 27'], 'No removal lists it.', 'Record as closed', MAILBOX]))},
    ${STATE('The address is now another name for someone else’s account', CARDS(['pat.lowe@example.test', ['Pat Lowe', 'Left Oct 30 · IT setup'], OFF, ['o', 'Now another address of Riley Stone’s Google account'], 'No removal lists it.', 'Record as closed', MAILBOX]))},
    ${STATE('Closed here but still enabled in RingCentral', CARDS(['(202) 555-0144', ['Robin Shaw', 'Left Sep 3 · IT setup'], ON, ['d', 'Enabled in RingCentral'], 'Checked by Taylor Brooks, Dec 22, 2026, but it is still on.', 'Open comparison', null]))},
    ${STATE('Marked as known on a compare page: stays here, not counted on the home page', CARDS(['lee.ford@example.test', ['Lee Ford', 'Left Dec 1 · IT setup'], ON, ['d', 'Active in Google. Signed in Nov 30'], 'No removal lists it. Marked as known by Taylor Brooks: kept until Jan 5 for a vendor.', 'Record as closed', MAILBOX]))},
    ${STATE('Only already off: nothing is urgent', `h(U.Alert, { tone: 'info', title: '2 accounts are off but not recorded as closed' }, 'Nobody who left can use them.')`)},
    ${STATE('Nothing flagged', `h(U.Alert, { tone: 'success', title: 'Nothing flagged' }, 'Google and RingCentral agree that everyone who left is off, for the accounts the workspace can check.')`)})`, 'States');

// ── Phone ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────
const SHOW = `h(U.Field, { label: 'Show' }, h(U.Select, { options: [{ value: 'n', label: 'Needs attention (${N[0]})' }, { value: 'e', label: 'Company emails (${N[1]})' }, { value: 'r', label: 'RingCentral numbers (${N[2]})' }, { value: 'b', label: 'Load boards (${N[3]})' }], value: 'n' }))`;
const PHONE = shell(`h(U.PageHeader, { title: 'Accounts register', description: 'Who holds each company email, RingCentral number and load board seat. Office staff aren’t in it.', actions: h('div', { className: 'phoneacts' }, h(U.Button, { variant: 'outline', block: true }, 'Compared with Google'), h(U.Button, { variant: 'outline', block: true }, 'Compared with RingCentral')) }),
  ${ALERT},
  h(U.Input, { 'aria-label': 'Search email, number, person or load board account', icon: 'search', placeholder: 'Search email, number, person or account' }),
  h(U.Button, { variant: 'outline', block: true }, 'Export CSV'),
  ${SHOW},
  ${READS},
  ${LISTS.map(([title, text, rows]) => `h('section', { className: 'stack' }, h('div', { className: 'lh' }, h('h2', null, ${T(`${title} (${rows.length})`)}), h('p', null, ${T(text)})), h('ul', { className: 'regcards' }, ${rows.map(CARD).join(', ')}))`).join(',\n  ')}`);

// ── Home ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────
const URG = items => `h('ul', { className: 'urg' }, ${items.map(([tone, icon, title, detail, action]) => `h('li', null, h(U.Icon, { name: '${icon}', className: '${tone}' }), h('div', null, h('b', null, ${T(title)}), h('span', null, ${T(detail)})), h(U.Button, { size: 'sm', variant: 'outline', 'aria-label': ${T(`${action}: ${title}`)} }, ${T(action)}))`).join(', ')})`;
const ROWS = [
  ['d', 'user-minus', 'Removal 1 day overdue: Quinn Reed', 'Was due Dec 28', 'Open'],
  ['d', 'mail', '1 Google account still active for someone who left', 'They may still be able to sign in and read mail. Turn it off in Google.', 'Open'],
  ['d', 'phone', '1 number still enabled in RingCentral for someone who left', 'They may still be able to call and text. Disable the user in the Admin Portal.', 'Open'],
  ['w', 'calendar-clock', 'Due today: Setup for Alex Kim', 'Due by the end of today', 'Open'],
  ['w', 'pause', 'Blocked: Setup for Drew Park', 'Due Dec 31', 'Open'],
  ['w', 'key-round', '2 accounts of people who left to check by hand', 'The workspace can’t see whether they are off', 'Open']];
const NEEDS = `h(U.Card, { title: 'Needs you', description: 'Overdue first, then accounts still on for people who left, due today, blocked, messages that didn’t go and security.', flush: true }, ${URG(ROWS)})`;
const TILES = cls => `h('div', { className: '${cls}' }, h(U.StatCard, { label: 'Overdue', value: 1, tone: 'danger', href: '#' }), h(U.StatCard, { label: 'Due today', value: 1, tone: 'warning', href: '#' }), h(U.StatCard, { label: 'Blocked', value: 1, tone: 'warning', href: '#' }), h(U.StatCard, { label: 'Alerts not delivered', value: 0, tone: 'neutral', href: '#' }))`;
const home = body => `h(Shell, { active: 'home', sections: ADM_NAV, user: BEKA, crumbs: [{ label: 'Home' }] }, h(U.PageHeader, { title: 'Good afternoon, Morgan' }), ${body})`;
const HOME = home(`${TILES('tiles4')},
  h('div', { className: 'two' }, ${NEEDS}, h('div', { className: 'stack' }, h(U.Card, { title: 'Onboarding' }, h(U.DescriptionList, { layout: 'rows', items: [{ label: 'Waiting for review', value: '2' }] })), h(U.Card, { title: 'IT tasks' }, h(U.DescriptionList, { layout: 'rows', items: [{ label: 'Open', value: '7' }] }))))`);
const PHONEHOME = home(`${TILES('tiles2')}, ${NEEDS}`);

module.exports = [
  page('RegisterSaysAttentionScreen', 1440, 1700, 'Slice 1 · Needs attention in four lists, the most urgent first; each row says what Google or RingCentral said at the last read', ATTENTION),
  page('RegisterSaysCloseScreen', 1440, 1700, 'Slice 1 · Record as closed for an email Google no longer has: the read replaces “First check in Google”', over(ATTENTION, GONE_DLG)),
  page('RegisterSaysCloseOnScreen', 1440, 1700, 'Slice 1 · Record as closed for a number that is still on: a warning, not a refusal', over(ATTENTION, ON_DLG)),
  page('RegisterSaysEmailsScreen', 1440, 1100, 'Slice 1 · Company emails: the same line for everyone, also people working here', EMAILS),
  page('RegisterSaysStatesScreen', 1440, 1700, 'Old and failed reads, an address that is someone else’s now, closed but still on, marked as known, and the calmer alerts', STATES),
  page('RegisterSaysHomeScreen', 1440, 800, 'Slice 2 · Home: Google accounts still active for people who left, and accounts to check by hand', HOME, true),
  page('RegisterSaysPhoneScreen', 390, 3200, 'Phone: the four lists as cards, what the read says under each account', PHONE),
  page('RegisterSaysHomePhoneScreen', 390, 1300, 'Phone: the home rows', PHONEHOME, true),
];
