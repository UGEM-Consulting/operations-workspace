// Section 99 (drawn Dec 29, 2026, for approval; rules sheet docs/workflow/sheets/section-99-register-says.md): the Accounts register
// says what Google and RingCentral said at the last read, puts what is still on first, and the home page warns about it. Built from
// section 87's screens and section 90's home. Fictional people, example.test addresses and 555-01xx numbers only.
const base = require('./pages98.cjs').find(x => x.name === 'RegisterAttentionScreen');
const homeBase = require('./pages101.cjs').find(x => x.name === 'JobHealthHomeScreen');
const G = 'Accounts register: what Google and RingCentral say';
const EXTRA = '.says,.who>span.says{display:flex;gap:6px;align-items:flex-start;font:500 13px/20px var(--font-sans)}.says .uo-icon{width:16px;height:16px;flex:none;margin-top:2px}.says.d .uo-icon{color:var(--danger)}.says.w .uo-icon{color:var(--warning)}.says.o .uo-icon,.says.n .uo-icon{color:var(--muted-foreground)}.says.n{font-weight:400;color:var(--muted-foreground)}'
  + '.lists{display:grid;gap:var(--space-5)}.reads{margin:0;font:400 13px/20px var(--font-sans);color:var(--muted-foreground)}.lh{display:grid;gap:2px}.lh h2{margin:0;font:600 16px/24px var(--font-sans)}.lh p{margin:0;font:400 13px/20px var(--font-sans);color:var(--muted-foreground)}'
  // The four lists' tables share one set of column widths, so they line up down the page.
  + '.lists table{table-layout:fixed;width:100%}.lists th:nth-child(2){width:18%}.lists th:nth-child(3){width:30%}.lists th:nth-child(4){width:264px}'
  // On a tablet or a zoomed laptop the buttons' words wrap, so nothing scrolls sideways.
  + '@media (max-width:1023px){.lists th:nth-child(2){width:20%}.lists th:nth-child(3){width:32%}.lists th:nth-child(4){width:184px}.lists .regact{flex-wrap:nowrap}.lists td .who>*{max-width:100%;white-space:normal;height:auto}.lists .regact>button{white-space:normal;height:auto;min-height:32px;padding-block:4px}}.lists td{overflow-wrap:anywhere;vertical-align:top}'
  + '@media (max-width:639px){.regcards .regact>button{min-height:44px}}';
const page = (name, width, height, subtitle, body, home) => ({ name, group: G, width, height, subtitle, body, style: (home ? homeBase : base).style + EXTRA, pre: (home ? homeBase : base).pre });
const esc = text => String(text).replace(/'/g, '’').replace(/(\d) (AM|PM)/g, '$1\u00a0$2').replace(/(Dec|Nov|Oct) (\d)/g, '$1\u00a0$2');
const T = text => `'${esc(text)}'`;
const shell = (body, ...crumbs) => `h(Shell, { active: 'register', sections: REG_NAV, user: IT, crumbs: [${['IT', 'Accounts register', ...crumbs].map(label => `{ label: ${T(label)} }`).join(', ')}] },
  ${body})`;
const BADGE = (tone, label) => `h(U.Badge, { tone: '${tone}', dot: true }, ${T(label)})`;
const ON = BADGE('danger', 'Still on'), OPEN = BADGE('danger', 'Still open for someone who left'), OFF = BADGE('info', 'Off, not recorded as closed'), MOVED = BADGE('info', 'Not theirs now, not recorded as closed'), OWNER = BADGE('warning', 'No owner'), TWO = BADGE('warning', 'Held by 2 people'), USE = BADGE('success', 'In use'), CLOSED = BADGE('neutral', 'Closed');
const BTN = (label, about, variant = 'outline') => `h(U.Button, { size: 'sm', variant: '${variant}', 'aria-label': ${T(`${label}: ${about}`)} }, ${T(label)})`;
const MENU = (about, items) => `h(U.DropdownMenu, { triggerIcon: 'ellipsis', label: ${T(`More for ${about}`)}, align: 'end', items: [${items.map(([label, icon]) => `{ label: ${T(label)}, icon: '${icon}' }`).join(', ')}] })`;
const ACT = (about, button, menu) => button || menu ? `h('div', { className: 'regact' }, ${[button && BTN(button, about), menu && MENU(about, menu)].filter(Boolean).join(', ')})` : 'null';
const ICON = { d: 'triangle-alert', w: 'triangle-alert', o: 'circle-check', n: 'circle-help' };
// What the last read said: d still on, w differs, o as it should be, n can't be checked.
const SAYS = ([tone, text]) => `h('span', { className: 'says ${tone}' }, h(U.Icon, { name: '${ICON[tone]}' }), h('span', null, ${T(text)}))`;
const MAILBOX = [['Record as company mailbox', 'mail']], LINE = [['Record as company line', 'phone']];

const GOOGLE = 'Compared with Google', RINGCENTRAL = 'Compared with RingCentral', CLOSE = ['Record as closed', 'circle-check'], NOTCLOSED = ['Not closed', 'undo-2'];
// [value, held by lines, badge, what the read says, why, button, menu]
const STILL = [
  ['casey.hart@example.test', ['Casey Hart', 'Left Dec 19 · IT setup'], ON, ['d', 'Active in Google. Signed in Dec 27, after their last day'], 'IT’s finished removal lists it, but it is still on.', GOOGLE, null],
  ['(202) 555-0181', ['Sky Martin', 'Left Nov 30 · Manager’s record'], ON, ['d', 'Enabled in RingCentral'], 'IT’s finished removal didn’t list it.', RINGCENTRAL, [CLOSE, ...LINE]],
  ['quinn.reed@example.test', ['Quinn Reed', 'Left Dec 28 · IT setup'], ON, ['d', 'Active in Google. Signed in Dec 28'], 'On their open removal.', 'Open removal', null]];
const HAND = [
  ['drew.park@lakeside.example.test', ['Drew Park', 'Left Oct 4 · At another company'], OPEN, ['n', 'Not checked: no connected Google account covers this email'], 'No removal lists it.', 'Record as closed', MAILBOX],
  ['Seat on Lakeside DAT', ['Casey Hart', 'Left Dec 19'], OPEN, ['n', 'Not checked: the workspace isn’t connected to DAT'], 'No open removal lists it.', 'Open account', null, 'Load board seat']];
const FIX = [
  ['loads.blue@example.test', ['Nobody', 'Used by Riley Stone, Jordan Vale'], OWNER, null, 'People here use it, but it is on nobody’s record.', 'Record as company mailbox', null],
  ['(202) 555-0163', ['Riley Stone', 'IT setup', 'Jordan Vale', 'Manager’s record'], TWO, null, 'Ask Jordan Vale’s manager to remove it from Jordan’s record. If Jordan uses it too, they then add it again as shared.', null, null],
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
  ['Still on for people who left', '2 emails and 1 number. They may still be able to sign in or call. Turn each one off in Google or RingCentral first.', STILL],
  ['Check by hand', 'The workspace can’t see whether these are off. Check each one in Google, RingCentral or the load board.', HAND],
  ['Records to correct', 'People here use these, but a record is missing or wrong.', FIX],
  ['Already off', 'Google or RingCentral says these are off, gone or someone else’s now. Only the workspace still calls them open.', GONE]];
const HEADER = `h(U.PageHeader, { title: 'Accounts register', description: 'Every company email, RingCentral number and load board seat of dispatchers, supports and updaters, with who holds it. Office staff aren’t in it.', actions: h('div', { className: 'row' }, h(U.Button, { variant: 'outline' }, 'Compared with Google'), h(U.Button, { variant: 'outline' }, 'Compared with RingCentral')) })`;
const BAR = `h('div', { className: 'regbar' }, h(U.Input, { 'aria-label': 'Search email, number, person or load board account', icon: 'search', placeholder: 'Search email, number, person or account' }), h(U.Button, { variant: 'outline' }, 'Export CSV'))`;
const TABS = (value, counts) => `h(U.Tabs, { value: '${value}', label: 'Accounts register', items: [{ key: 'n', label: 'Needs attention', count: ${counts[0]} }, { key: 'e', label: 'Company emails', count: ${counts[1]} }, { key: 'r', label: 'RingCentral numbers', count: ${counts[2]} }, { key: 'b', label: 'Load boards', count: ${counts[3]} }] })`;
const ALERT = `h(U.Alert, { tone: 'danger', title: '3 accounts are still on for people who left' }, 'Also: 2 to check by hand, 3 records to correct and 2 already off.')`;
const LINES = (...lines) => `h('div', { className: 'reads' }, ${lines.map(line => `h('p', { style: { margin: 0 } }, ${T(line)})`).join(', ')})`;
const READS = LINES('Last read today: Google 2:05 PM, RingCentral 2:10 PM (the oldest of each). A change made there since then shows after the next read.');
// Today's list of what the register can't check (section 86), kept below the lists and inside the green alert.
const UNCHECKED = `h('div', { className: 'reads' }, 'Not checked by the register:', h('ul', { className: 'plain' }, h('li', null, '1 DAT account has no number of seats: ', h('a', { href: '#' }, 'Cedar DAT')), h('li', null, '2 sign-ins are on ', h('a', { href: '#' }, 'DAT account not recorded'))))`;
const N = [10, 42, 39, 6];
const ATTENTION = shell(`${HEADER},
  ${ALERT},
  ${BAR},
  ${TABS('n', N)},
  ${READS},
  h('div', { className: 'lists' }, ${LISTS.map(([title, text, rows]) => `h(U.Card, { title: ${T(`${title} (${rows.length})`)}, description: ${T(text)}, flush: true }, ${TABLE(title, rows)})`).join(',\n    ')}, ${UNCHECKED})`);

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
  ['alex.kim@example.test', ['Alex Kim', 'IT setup'], USE, null, '', null, null],
  STILL[0],
  ['jordan.vale@example.test', ['Jordan Vale', 'Manager’s record'], USE, null, '', null, null],
  ['kim.lane@cedar.example.test', ['Kim Lane', 'At another company'], USE, null, '', null, null],
  ['robin.shaw@example.test', ['Robin Shaw', 'Left Sep 3 · IT setup'], CLOSED, ['o', 'Suspended in Google'], 'On IT’s finished removal.', null, null],
  GONE[0]];
const EMAILS = shell(`${HEADER},
  ${ALERT},
  ${BAR},
  ${TABS('e', N)},
  ${READS},
  h('div', { className: 'lists' }, h(U.Card, { title: 'Company emails', description: 'Each with who holds it and where it is recorded. For someone who left, also what Google says.', flush: true },
    ${TABLE('Company emails', EMAILROWS, false)}))`);

// ── States ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────
const CARD = row => `h('li', null, h('span', null, ${row[2]}), h('span', { className: 'who' }, h('span', { className: 'big' }, ${T(row[0])}), h('span', { className: 'small muted' }, ${T(kindOf(row))})), ${row[3] ? `${SAYS(row[3])}, ` : ''}${HELD(row[1])}, ${row[4] ? `h('span', { className: 'small muted' }, ${T(row[4])})` : 'null'}, ${ACT(row[0], row[5], row[6])})`;
const CARDS = (...rows) => `h('ul', { className: 'regcards' }, ${rows.map(CARD).join(', ')})`;
const STATE = (title, body) => `h('div', null, h('h3', null, ${T(title)}), ${body})`;
const GREEN = (text, more) => `h(U.Alert, { tone: 'success', title: 'Nothing flagged' }, ${T(text)}${more ? `, ${more}` : ''})`;
const BLUE = (title, text) => `h(U.Alert, { tone: 'info', title: ${T(title)} }, ${T(text)})`;
const STATES = shell(`h(U.PageHeader, { title: 'Section 99: rarer rows', meta: ['A design page'] }),
  h('div', { className: 'dstates' },
    ${STATE('Closed with Record as closed, but still on: Not closed is in the menu', CARDS(['(202) 555-0144', ['Robin Shaw', 'Left Sep 3 · IT setup'], ON, ['d', 'Enabled in RingCentral'], 'Checked by Taylor Brooks, Dec 22, 2026, but it is still on.', RINGCENTRAL, [NOTCLOSED]]))},
    ${STATE('On a leaver’s RingCentral user, and the workspace has no record of it', CARDS(['(202) 555-0129', ['Morgan Fox', 'Left Dec 5'], ON, ['d', 'Enabled in RingCentral'], 'The workspace has no record of this number.', RINGCENTRAL, null]))},
    ${STATE('Marked as known: last in its list, and not in the red count', CARDS(['lee.ford@example.test', ['Lee Ford', 'Left Dec 1 · IT setup'], ON, ['d', 'Active in Google. Signed in Nov 30'], 'No removal lists it. Marked as known by Taylor Brooks: kept until Jan 5 for a vendor.', GOOGLE, [CLOSE, ...MAILBOX]]))},
    ${STATE('The leaver’s own account under a new name is still on', CARDS(['kai.moss@example.test', ['Kai Moss', 'Left Dec 10 · IT setup'], ON, ['d', 'Active in Google as kai.lane@example.test. Signed in Dec 9'], 'No removal lists it.', GOOGLE, [CLOSE, ...MAILBOX]]))},
    ${STATE('Someone else’s now: an address, and a number', CARDS(['pat.lowe@example.test', ['Pat Lowe', 'Left Oct 30 · IT setup'], MOVED, ['o', 'Now another address of Riley Stone’s Google account'], 'No removal lists it.', 'Record as closed', MAILBOX], ['(202) 555-0136', ['Pat Lowe', 'Left Oct 30 · IT setup'], MOVED, ['o', 'Now on Riley Stone’s RingCentral user'], 'No removal lists it.', 'Record as closed', LINE]))},
    ${STATE('People here still use it, and it is on: under Still on, with other advice', CARDS(['loads.lake@example.test', ['Casey Hart', 'Left Dec 19 · Manager’s record', 'Also used by Riley Stone'], ON, ['d', 'Active in Google. Signed in Dec 27, after their last day'], 'Riley Stone still uses it, so don’t turn it off. Change its password and sign out its other devices, then ask Riley’s manager to record it.', GOOGLE, MAILBOX]))},
    ${STATE('Nothing read for more than 24 hours: still on keeps its date', CARDS(['sam.hill@example.test', ['Sam Hill', 'Left Dec 20 · IT setup'], ON, ['d', 'Active in Google on Dec 27, the last read'], 'No removal lists it.', GOOGLE, [CLOSE, ...MAILBOX]]))},
    ${STATE('Nothing read for more than 24 hours: gone isn’t trusted, so it is under Check by hand', CARDS(['taylor.reed@example.test', ['Taylor Reed', 'Left Nov 12 · Manager’s record'], OPEN, ['n', 'Not checked: Google hasn’t been read since Dec 27'], 'No removal lists it.', 'Record as closed', MAILBOX]))},
    ${STATE('Checks turned off for that MC', CARDS(['noa.birch@bluebird.example.test', ['Noa Birch', 'Left Dec 2 · At another company'], OPEN, ['n', 'Not checked: Bluebird’s Google checks are off'], 'No removal lists it.', 'Record as closed', MAILBOX]))},
    ${STATE('Record as closed: an email and a number together, one still on', BOTH_DLG)},
    ${STATE('Record as closed: the address is someone else’s now', DLG('Record pat.lowe@example.test as closed?', 'Company email · Pat Lowe, left Oct 30', 'Record as closed', [P('Google says this is now another address of Riley Stone’s account, so leave it on there. This only changes the register, not Google.'), NOTE].join(', ')))})`, 'States');
const ALERTS = shell(`h(U.PageHeader, { title: 'Section 99: alerts, reads and searches', meta: ['A design page'] }),
  h('div', { className: 'dstates' },
    ${STATE('Nothing still on: check by hand comes first', WARN('2 accounts of people who left to check by hand', 'Also: 3 records to correct and 2 already off.'))},
    ${STATE('Only records to correct', WARN('3 records to correct', 'People here use these, but a record is missing or wrong.'))},
    ${STATE('Only already off: nothing is urgent', BLUE('2 accounts of people who left aren’t recorded as closed', 'They are off, gone or someone else’s now.'))},
    ${STATE('Only marked as known', BLUE('1 account is still on, marked as known', 'Its row says who marked it, and why.'))},
    ${STATE('Nothing flagged', GREEN('Nothing needs attention at the last read of Google and RingCentral.', UNCHECKED))},
    ${STATE('Nothing flagged, and nothing read', GREEN('Nothing needs attention in the workspace’s records. Google and RingCentral haven’t been read.'))},
    ${STATE('The line above the lists: one MC’s read failed, one MC’s checks are off, one not read yet', LINES('Last read today: Google 2:05 PM, RingCentral 9:05 AM (the oldest of each). A change made there since then shows after the next read.', 'Couldn’t read Bluebird’s RingCentral since 9:05 AM today, showing that read.', 'Bluebird’s Google checks are off.', 'Cedar’s Google hasn’t been read yet.'))},
    ${STATE('Couldn’t load what they say: today’s one list stays', WARN('Couldn’t load what Google and RingCentral say', 'The rows below go by the workspace’s records only. Reload to try again.'))},
    ${STATE('A search with no match in any list', `h(U.Card, null, h('div', { className: 'stack' }, h('p', { style: { margin: 0 } }, 'Nothing matches “harper” here.'), h('div', null, h(U.Button, { size: 'sm', variant: 'outline' }, 'Clear search'))))`)},
    ${STATE('The emergency administrator, only a leaver’s number is open', WARN('1 number still open for someone who left', 'This goes by the workspace’s records only.'))},
    ${STATE('The emergency administrator: Google only, and leavers’ numbers in a list of their own', `h('div', { className: 'stack' }, h(U.Alert, { tone: 'danger', title: '2 accounts are still on for people who left' }, 'Also: 1 number still open, 2 to check by hand, 3 records to correct and 1 already off.'), ${LINES('Last read today: Google 2:05 PM. A change made there since then shows after the next read.')}, h('div', { className: 'lh' }, h('h2', null, 'Numbers still open for people who left (1)'), h('p', null, 'These go by the workspace’s records only. RingCentral isn’t shown to the emergency administrator.')), ${CARDS(['(202) 555-0181', ['Sky Martin', 'Left Nov 30 · Manager’s record'], OPEN, null, 'IT’s finished removal didn’t list it.', null, null])})`)})`, 'States');

// ── Phone ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────
const SHOW = `h(U.Field, { label: 'Show' }, h(U.Select, { options: [{ value: 'n', label: 'Needs attention (${N[0]})' }, { value: 'e', label: 'Company emails (${N[1]})' }, { value: 'r', label: 'RingCentral numbers (${N[2]})' }, { value: 'b', label: 'Load boards (${N[3]})' }], value: 'n' }))`;
const PHONE = shell(`h(U.PageHeader, { title: 'Accounts register', description: 'Who holds each company email, RingCentral number and load board seat. Office staff aren’t in it.', actions: h('div', { className: 'phoneacts' }, h(U.Button, { variant: 'outline', block: true }, 'Compared with Google'), h(U.Button, { variant: 'outline', block: true }, 'Compared with RingCentral')) }),
  ${ALERT},
  h(U.Input, { 'aria-label': 'Search email, number, person or load board account', icon: 'search', placeholder: 'Search email, number, person or account' }),
  h(U.Button, { variant: 'outline', block: true }, 'Export CSV'),
  ${SHOW},
  ${READS},
  ${LISTS.map(([title, text, rows]) => `h('section', { className: 'stack' }, h('div', { className: 'lh' }, h('h2', null, ${T(`${title} (${rows.length})`)}), h('p', null, ${T(text)})), h('ul', { className: 'regcards' }, ${rows.map(CARD).join(', ')}))`).join(',\n  ')},
  ${UNCHECKED}`);

// ── Home ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────
const URG = items => `h('ul', { className: 'urg' }, ${items.map(([tone, icon, title, detail, action]) => `h('li', null, h(U.Icon, { name: '${icon}', className: '${tone}' }), h('div', null, h('b', null, ${T(title)}), h('span', null, ${T(detail)})), h(U.Button, { size: 'sm', variant: 'outline', 'aria-label': ${T(`${action}: ${title}`)} }, ${T(action)}))`).join(', ')})`;
const ROWS = [
  ['d', 'user-minus', 'Removal 1 day overdue: Quinn Reed', 'Was due Dec 28', 'Open'],
  ['d', 'mail', '2 Google accounts still active for people who left', 'They may still be able to sign in and read mail. The register says what to do with each.', 'Open'],
  ['d', 'phone', '1 number still enabled in RingCentral for someone who left', 'They may still be able to call and text. Disable the user in the Admin Portal.', 'Open'],
  ['w', 'calendar-clock', 'Due today: Setup for Alex Kim', 'Due by the end of today', 'Open'],
  ['w', 'pause', 'Blocked: Setup for Avery Cole', 'Due Dec 31', 'Open'],
  ['w', 'key-round', '2 accounts of people who left to check by hand', 'The workspace can’t see whether they are off', 'Open']];
const NEEDS = `h(U.Card, { title: 'Needs you', description: 'Overdue first, then accounts still on for people who left, due today, blocked, accounts to check by hand, messages that didn’t go and security.', flush: true }, ${URG(ROWS)})`;
const TILES = cls => `h('div', { className: '${cls}' }, h(U.StatCard, { label: 'Overdue', value: 1, tone: 'danger', href: '#' }), h(U.StatCard, { label: 'Due today', value: 1, tone: 'warning', href: '#' }), h(U.StatCard, { label: 'Blocked', value: 1, tone: 'warning', href: '#' }), h(U.StatCard, { label: 'Alerts not delivered', value: 0, tone: 'neutral', href: '#' }))`;
const home = body => `h(Shell, { active: 'home', sections: ADM_NAV, user: BEKA, crumbs: [{ label: 'Home' }] }, h(U.PageHeader, { title: 'Good afternoon, Morgan' }), ${body})`;
const HOME = home(`${TILES('tiles4')},
  h('div', { className: 'two' }, ${NEEDS}, h('div', { className: 'stack' }, h(U.Card, { title: 'Onboarding' }, h(U.DescriptionList, { layout: 'rows', items: [{ label: 'Waiting for review', value: '2' }] })), h(U.Card, { title: 'IT tasks' }, h(U.DescriptionList, { layout: 'rows', items: [{ label: 'Open', value: '7' }] }))))`);
const PHONEHOME = home(`${TILES('tiles2')}, ${NEEDS}`);

module.exports = [
  page('RegisterSaysAttentionScreen', 1440, 1700, 'Slice 2 · Needs attention in four lists, the most urgent first; each row says what Google or RingCentral said at the last read', ATTENTION),
  page('RegisterSaysCloseScreen', 1440, 1700, 'Slice 2 · Record as closed for an email Google no longer has: the read replaces “First check in Google”', over(ATTENTION, GONE_DLG)),
  page('RegisterSaysCloseOnScreen', 1440, 1700, 'Slice 2 · Record as closed, from the menu, for a number that is still on: a warning, not a refusal', over(ATTENTION, ON_DLG)),
  page('RegisterSaysEmailsScreen', 1440, 1100, 'Slice 2 · Company emails: what Google says, for people who left only', EMAILS),
  page('RegisterSaysStatesScreen', 1440, 2300, 'Rarer rows: closed but still on, not recorded, marked as known, renamed, someone else’s now, still used here, old reads and checks off', STATES),
  page('RegisterSaysAlertsScreen', 1440, 1500, 'The alert on top when nothing is still on, the reads line, a search with no match, and what the emergency administrator sees', ALERTS),
  page('RegisterSaysHomeScreen', 1440, 800, 'Slice 3 · Home: Google accounts still active for people who left, and accounts to check by hand', HOME, true),
  page('RegisterSaysPhoneScreen', 390, 3200, 'Phone: the four lists as cards, what the read says under each account', PHONE),
  page('RegisterSaysHomePhoneScreen', 390, 1300, 'Phone: the home rows', PHONEHOME, true),
];
