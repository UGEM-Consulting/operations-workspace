// Section 99 (drawn Dec 29, 2026, for approval; rules sheet docs/workflow/sheets/section-99-register-says.md): the Accounts register
// says what Google and RingCentral said at the last read, puts what is still on first, finds extensions and one person's accounts, and the home page warns about it. Built from
// section 87's screens and section 90's home. Fictional people, example.test addresses and 555-01xx numbers only.
const base = require('./pages98.cjs').find(x => x.name === 'RegisterAttentionScreen');
const homeBase = require('./pages101.cjs').find(x => x.name === 'JobHealthHomeScreen');
const G = 'Accounts register: what Google and RingCentral say';
const EXTRA = '.dlgover.dlgfull{padding:0!important;align-items:stretch!important;justify-content:stretch}.dlgover.dlgfull>*{width:100%!important;max-width:none!important;padding:0!important}.dlgfull .uo-dialog{max-width:none;border-radius:0;border:0;min-height:100%}.says,.who>span.says{display:flex;gap:6px;align-items:flex-start;font:500 13px/20px var(--font-sans)}.says .uo-icon{width:16px;height:16px;flex:none;margin-top:2px}.says.d .uo-icon{color:var(--danger)}.says.w .uo-icon{color:var(--warning)}.says.o .uo-icon,.says.n .uo-icon,.says.k .uo-icon{color:var(--muted-foreground)}.says.n,.says.k{font-weight:400;color:var(--muted-foreground)}'
  + '.lists{display:grid;gap:var(--space-5)}.bar2{display:flex;flex-wrap:wrap;gap:var(--space-3);align-items:center}.bar2>:first-child{flex:1 1 220px;max-width:400px}.bar2>:last-child{margin-left:auto}.tabsw{min-width:0}.showw{display:none}@media (max-width:1099px){.tabsw{display:none}.showw{display:block;max-width:320px}}.linkname{font:inherit;background:none;border:0;padding:0;color:inherit;text-decoration:underline;text-underline-offset:4px;text-align:left;cursor:pointer}.miss{color:var(--warning);font-weight:500}.acc{list-style:none;margin:0;padding:0;display:grid}.acc li{display:flex;flex-wrap:wrap;justify-content:space-between;gap:4px 16px;padding:10px 0;border-top:1px solid var(--border)}.acc li:first-child{border-top:0}.acc li>.who{flex:1 1 230px}.reads{margin:0;font:400 13px/20px var(--font-sans);color:var(--muted-foreground)}.lh{display:grid;gap:2px}.lh h2{margin:0;font:600 16px/24px var(--font-sans)}.lh p{margin:0;font:400 13px/20px var(--font-sans);color:var(--muted-foreground)}'
  // The four lists' tables share one set of column widths, so they line up down the page.
  + '.lists table{table-layout:fixed;width:100%}.lists th:nth-child(2){width:18%}.lists th:nth-child(3){width:30%}.lists th:nth-child(4){width:264px}'
  + '.lists.ptab th:nth-child(1){width:23%}.lists.ptab th:nth-child(2){width:auto}.lists.ptab th:nth-child(3){width:23%}.lists.ptab th:nth-child(4){width:14%}.lists.ptab th:nth-child(5){width:112px}'
  // On a tablet or a zoomed laptop the buttons' words wrap, so nothing scrolls sideways.
  + '@media (max-width:1023px){.lists:not(.ptab) th:nth-child(2){width:20%}.lists:not(.ptab) th:nth-child(3){width:32%}.lists:not(.ptab) th:nth-child(4){width:184px}.lists .regact{flex-wrap:nowrap}.lists td .who>*{max-width:100%;white-space:normal;height:auto}.lists .regact>button{white-space:normal;height:auto;min-height:32px;padding-block:4px}}.lists td{overflow-wrap:anywhere;vertical-align:top}'
  + '@media (max-width:639px){.regcards .regact>button{min-height:44px}.linkname{min-height:40px;display:flex;align-items:center}.regcards .who:has(>.linkname){gap:0}}';
const page = (name, width, height, subtitle, body, home) => ({ name, group: G, width, height, subtitle, body, style: (home ? homeBase : base).style + EXTRA, pre: (home ? homeBase : base).pre });
const esc = text => String(text).replace(/'/g, '’').replace(/(\d) (AM|PM)/g, '$1\u00a0$2').replace(/(Dec|Nov|Oct) (\d)/g, '$1\u00a0$2');
const T = text => `'${esc(text)}'`;
const shell = (body, ...crumbs) => `h(Shell, { active: 'register', sections: REG_NAV, user: IT, crumbs: [${['IT', 'Accounts register', ...crumbs].map(label => `{ label: ${T(label)} }`).join(', ')}] },
  ${body})`;
const BADGE = (tone, label) => `h(U.Badge, { tone: '${tone}', dot: true }, ${T(label)})`;
const ON = BADGE('danger', 'Still on'), OPEN = BADGE('danger', 'Still open for someone who left'), OFF = text => BADGE('neutral', text), MOVED = OFF('Someone else’s now'), REPLACED = OFF('Replaced'), OWNER = BADGE('warning', 'No owner'), TWO = BADGE('warning', 'Held by 2 people'), USE = BADGE('success', 'In use');
const BTN = (label, about, variant = 'outline') => `h(U.Button, { size: 'sm', variant: '${variant}', 'aria-label': ${T(`${label}: ${about}`)} }, ${T(label)})`;
const MENU = (about, items) => `h(U.DropdownMenu, { triggerIcon: 'ellipsis', label: ${T(`More for ${about}`)}, align: 'end', items: [${items.map(([label, icon]) => `{ label: ${T(label)}, icon: '${icon}' }`).join(', ')}] })`;
const ACT = (about, button, menu) => button || menu ? `h('div', { className: 'regact' }, ${[button && BTN(button, about), menu && MENU(about, menu)].filter(Boolean).join(', ')})` : 'null';
const ICON = { d: 'triangle-alert', w: 'triangle-alert', o: 'circle-check', n: 'circle-help', k: 'circle-check' };
// What the last read said: d still on, w differs, o as it should be, n can't be checked.
const SAYS = ([tone, text]) => `h('span', { className: 'says ${tone}' }, h(U.Icon, { name: '${ICON[tone]}' }), h('span', null, ${T(text)}))`;
const MAILBOX = [['Record as company mailbox', 'mail']], LINE = [['Record as company line', 'phone']];

const GOOGLE = 'Compared with Google', RINGCENTRAL = 'Compared with RingCentral', CONFIRM = 'Confirm it’s off', NOTOFF = ['It isn’t off', 'undo-2'];
// [value, held by lines, badge, what the read says, why, button, menu]
const STILL = [
  ['casey.hart@example.test', ['Casey Hart', 'Left Dec 19 · IT setup'], ON, ['d', 'Active in Google. Signed in Dec 27, after their last day'], 'IT’s finished removal lists it, but it is still on.', GOOGLE, null],
  ['(202) 555-0181, ext. 231', ['Sky Martin', 'Left Nov 30 · Manager’s record'], ON, ['d', 'Enabled in RingCentral'], 'IT’s finished removal didn’t list it.', RINGCENTRAL, LINE],
  ['quinn.reed@example.test', ['Quinn Reed', 'Left Dec 28 · IT setup'], ON, ['d', 'Active in Google. Signed in Dec 28'], 'On their open removal.', 'Open removal', null]];
const HAND = [
  ['drew.park@lakeside.example.test', ['Drew Park', 'Left Oct 4 · At another company'], OPEN, ['n', 'Not checked: no connected Google account covers this email'], 'No removal lists it.', CONFIRM, MAILBOX],
  ['Seat on Lakeside DAT', ['Casey Hart', 'Left Dec 19'], OPEN, ['n', 'Not checked: the workspace isn’t connected to DAT'], 'No open removal lists it.', 'Open account', null, 'Load board seat']];
const FIX = [
  ['loads.blue@example.test', ['Nobody', 'Used by Riley Stone, Jordan Vale'], OWNER, null, 'People here use it, but it is on nobody’s record.', 'Record as company mailbox', null],
  ['(202) 555-0163', ['Riley Stone', 'IT setup', 'Jordan Vale', 'Manager’s record'], TWO, null, 'Ask Jordan Vale’s manager to remove it from Jordan’s record. If Jordan uses it too, they then add it again as shared.', null, null],
  ['Bluebird DAT', ['12 of 11 seats used'], BADGE('warning', 'Over by 1'), null, 'End a seat nobody needs, or change the number of seats.', 'Open account', [['Edit number of seats', 'pen-line']], 'Load board account'],
  ['Seat on Bluebird DAT', ['Alex Kim'], BADGE('warning', 'Email of someone who left'), null, 'Signs in with taylor.reed@example.test, the email of Taylor Reed, who left Nov 12. Change the sign-in on Bluebird DAT, then record it.', 'Open account', null, 'Load board seat'],
  ['(202) 555-0118, ext. 204', ['Riley Stone', 'IT setup'], BADGE('warning', 'Replaced, still on'), ['w', 'Enabled in RingCentral'], 'Not Riley’s main number now: (202) 555-0192 is. Turn it off if nobody needs it.', RINGCENTRAL, LINE]];
// Off by the last read: no list, no button. They are on their own tabs.
const GONE = [
  ['taylor.reed@example.test', ['Taylor Reed', 'Left Nov 12 · Manager’s record'], OFF('Not in Google'), null, 'Last read today, 2:05 PM.', null, null],
  ['(202) 555-0177, ext. 219', ['Morgan Fox', 'Left Dec 5 · IT setup'], OFF('Disabled in RingCentral'), null, 'On their open removal.', 'Open removal', null]];
const kindOf = row => row[7] || (row[0].startsWith('(') ? 'RingCentral number' : 'Company email');
const HELD = held => `h('span', { className: 'who' }, ${held.map(line => /^(Left |IT setup|Manager|At another|Also used|Used by|Handed)/.test(line) ? `h('span', { className: 'small muted' }, ${T(line)})` : /^(Nobody|\d)/.test(line) ? `h('span', null, ${T(line)})` : `h('button', { type: 'button', className: 'linkname', 'aria-label': ${T(`${line}: show their accounts`)} }, ${T(line)})`).join(', ')})`;
const STATEOF = ([, , state, says, why]) => `h('span', { className: 'who' }, ${[state, says && SAYS(says), why && `h('span', { className: 'small muted' }, ${T(why)})`].filter(Boolean).join(', ')})`;
const TABLE = (caption, rows, kinds = true) => `h(U.Table, { caption: ${T(caption)}, columns: [{ key: 'v', label: ${kinds ? "'Account'" : "'Email or number'"} }, { key: 'h', label: 'Held by' }, { key: 's', label: 'State' }, { key: 'a', label: 'Actions', srOnly: true, align: 'right' }],
      rows: [${rows.map(row => `{ v: h('span', { className: 'who' }, h('span', { style: { overflowWrap: 'anywhere' } }, ${T(row[0])})${kinds ? `, h('span', { className: 'small muted' }, ${T(kindOf(row))})` : ''}), h: ${HELD(row[1])}, s: ${STATEOF(row)}, a: ${ACT(row[0], row[5], row[6])} }`).join(',\n        ')}] })`;
const LISTS = [
  ['Still on for people who left', '2 emails and 1 number. They may still be able to sign in or call. Turn each one off in Google or RingCentral, unless its row says people here still use it. It leaves this list after the next read.', STILL],
  ['Check by hand', 'The workspace can’t see whether these are off. Check each one in Google, RingCentral or the load board.', HAND],
  ['Records to correct', 'A record is missing, wrong or out of date.', FIX]];
const HEADER = `h(U.PageHeader, { title: 'Accounts register', description: 'Every company email, RingCentral number and load board seat of dispatchers, supports and updaters, with who holds it. Office staff aren’t in it.', actions: h('div', { className: 'row' }, h(U.Button, { variant: 'outline' }, 'Compared with Google'), h(U.Button, { variant: 'outline' }, 'Compared with RingCentral')) })`;
const COMPANY = value => `h(U.Select, { 'aria-label': 'Company', value: '${value}', options: [{ value: 'all', label: 'All companies' }, { value: 'ugem', label: 'UGEM Consulting' }, { value: 'blue', label: 'Bluebird' }, { value: 'lake', label: 'Lakeside Logistics' }, { value: 'none', label: 'Company not known' }] })`;
const BARF = (company = 'all', value = '') => `h('div', { className: 'bar2' }, h(U.Input, { 'aria-label': 'Search email, number, extension, person or load board account', icon: 'search', placeholder: 'Search email, number, extension or person'${value ? `, value: '${value}', onChange: () => {}` : ''} }), ${COMPANY(company)}, h(U.Button, { variant: 'outline' }, 'Export CSV'))`;
const BAR = BARF();
const SHOWLIST = (value, counts) => `h(U.Field, { label: 'Show' }, h(U.Select, { options: [${['Needs attention', 'Company emails', 'RingCentral numbers', 'Load boards', 'People'].map((label, i) => `{ value: '${'nerbp'[i]}', label: '${label} (${counts[i]})' }`).join(', ')}], value: '${value}' }))`;
const TABS = (value, counts) => `h('div', { className: 'tabsw' }, ${TABROW(value, counts)}), h('div', { className: 'showw' }, ${SHOWLIST(value, counts)})`;
const TABROW = (value, counts) => `h(U.Tabs, { value: '${value}', label: 'Accounts register', items: [{ key: 'n', label: 'Needs attention', count: ${counts[0]} }, { key: 'e', label: 'Company emails', count: ${counts[1]} }, { key: 'r', label: 'RingCentral numbers', count: ${counts[2]} }, { key: 'b', label: 'Load boards', count: ${counts[3]} }, { key: 'p', label: 'People', count: ${counts[4]} }] })`;
const ALERT = `h(U.Alert, { tone: 'danger', title: '3 accounts are still on for people who left' }, 'Also: 2 to check by hand and 5 records to correct.')`;
const ALERTALL = ALERT.replace('records to correct.', 'records to correct. In all companies.');
const LINES = (...lines) => `h('div', { className: 'reads' }, ${lines.map(line => `h('p', { style: { margin: 0 } }, ${T(line)})`).join(', ')})`;
const READS = LINES('Last read today: Google 2:05 PM, RingCentral 2:10 PM (the oldest of each). A change made there since then shows after the next read.');
// Today's list of what the register can't check (section 86), kept below the lists and inside the green alert.
const UNCHECKED = `h('div', { className: 'reads' }, 'Not checked by the register:', h('ul', { className: 'plain' }, h('li', null, '1 DAT account has no number of seats: ', h('a', { href: '#' }, 'Cedar DAT')), h('li', null, '2 sign-ins are on ', h('a', { href: '#' }, 'DAT account not recorded'))))`;
// In Google or RingCentral, and on nobody's record here: below the lists, never counted in Needs attention.
const OUTTEXT = 'Google or RingCentral has these accounts, but nobody in the workspace does. Some are fine, such as a shared mailbox. Check any you don’t know.';
const FORMER = SAYS(['w', 'Robin Cole’s sign-in here is turned off, but robin.cole@example.test is still active in Google.']);
const OUTBTN = block => `h('div', { className: '${block ? 'phoneacts' : 'row'}' }, h(U.Button, { ${block ? 'block: true' : "size: 'sm'"}, variant: 'outline' }, 'See 4 in Google'), h(U.Button, { ${block ? 'block: true' : "size: 'sm'"}, variant: 'outline' }, 'See 2 in RingCentral'))`;
const OUTSIDE = `h(U.Card, { title: 'Not in the workspace (6)', description: ${T(OUTTEXT)} }, h('div', { className: 'stack' }, ${FORMER}, ${OUTBTN(false)}))`;
const N = [10, 42, 39, 6, 31];
const ATTENTION = shell(`${HEADER},
  ${ALERT},
  ${BAR},
  ${TABS('n', N)},
  ${READS},
  h('div', { className: 'lists' }, ${LISTS.map(([title, text, rows]) => `h(U.Card, { title: ${T(`${title} (${rows.length})`)}, description: ${T(text)}, flush: true }, ${TABLE(title, rows)})`).join(',\n    ')}, ${OUTSIDE}, ${UNCHECKED})`);

// ── Confirm it's off ───────────────────────────────────────────────────────────────────────────────────────────────────────
const DLG = (title, description, action, body) => `h(U.Dialog, { title: ${T(title)}, description: ${T(description)}, cancelLabel: 'Cancel', actions: [h(U.Button, { key: 'a' }, ${T(action)})] },
    h('div', { className: 'stack' }, ${body}))`;
const P = text => `h('p', { className: 'small', style: { margin: 0 } }, ${T(text)})`;
// Shown for a number or a manager's record; an account held only at another company has none.
const NOTE = `h(U.Input, { label: 'Note', optional: true, width: 'full', hint: 'For example, where you checked. Never a password.' })`;
const WARN = (title, text) => `h(U.Alert, { tone: 'warning', title: ${T(title)} }, ${T(text)})`;
const CONFIRM_DLG = DLG('Confirm drew.park@lakeside.example.test is off?', 'Company email · Drew Park, left Oct 4', 'Confirm it’s off', [
  P('Look in Lakeside Logistics’ Google first: suspended, archived or deleted all count as off.'),
  P('This saves your answer in the workspace and changes nothing in Google. On Drew’s page, the account at Lakeside Logistics then shows as Closed. Only an administrator can undo that, with Open again on that page.'),
  WARN('The workspace can’t check this account', 'Nothing flags it again while that is so.')].join(', '));
const RECORD_DLG = DLG('Close the record of pat.lowe@lakeside.example.test?', 'Pat Lowe, left Oct 30 · Account at Lakeside Logistics', 'Close the record', [
  P('Google says it is suspended. This closes the workspace’s record of the account at Lakeside Logistics. Its email can then be given to someone else.'),
  P('It changes nothing in Google. On Pat’s page the account then shows as Closed. Only an administrator can undo that, with Open again on that page.')].join(', '));
const BACK_DLG = DLG('Take back the answer for (202) 555-0144?', 'Confirmed off by Taylor Brooks, Dec 22, 2026', 'It isn’t off', [P('It stays under Still on. Only the answer and its note are deleted. Nothing changes in RingCentral.')].join(', '));
const over = (body, dialog) => body.replace(/\)\s*$/, `,\n  h('div', { className: 'dlgover' }, ${dialog}))`);

const EMAILROWS = [
  ['alex.kim@example.test', ['Alex Kim', 'IT setup'], USE, null, '', null, null],
  STILL[0],
  ['jordan.vale@example.test', ['Jordan Vale', 'Manager’s record'], USE, null, '', null, null],
  ['kim.lane@cedar.example.test', ['Kim Lane', 'At another company'], USE, null, '', null, null],
  ['noa.birch@bluebird.example.test', ['Noa Birch', 'Left Dec 2 · At another company'], OFF('Off'), null, 'Closed on Noa’s page, Dec 22, 2026. Only an administrator can open it again, there.', null, null],
  ['pat.lowe@lakeside.example.test', ['Pat Lowe', 'Left Oct 30 · At another company'], OFF('Suspended in Google'), null, 'Their account at Lakeside Logistics is still open in the workspace.', 'Close the record', null],
  ['robin.shaw@example.test', ['Robin Shaw', 'Left Sep 3 · IT setup'], OFF('Suspended in Google'), null, 'On IT’s finished removal.', null, null],
  GONE[0]];
const EMAILS = shell(`${HEADER},
  ${ALERT},
  ${BAR},
  ${TABS('e', N)},
  ${READS},
  h('div', { className: 'lists' }, h(U.Card, { title: 'Company emails', description: 'Each with who holds it and where it is recorded. For someone who left, also what Google says.', flush: true },
    ${TABLE('Company emails', EMAILROWS, false)}))`);
const NUMBERROWS = [
  ['(202) 555-0123, ext. 1231', ['Reese Hale', 'At another company'], USE, null, '', null, null],
  ['(202) 555-0157, ext. 231', ['Chris Banks', 'At another company'], USE, null, '', null, null],
  ['(202) 555-0126, ext. 2310', ['Nina Okafor', 'Left Dec 3 · At another company'], OFF('Disabled in RingCentral'), null, 'On IT’s finished removal.', null, null]];
const NUMBERS = shell(`${HEADER},
  ${ALERTALL},
  ${BARF('blue', '231')},
  ${TABS('r', [0, 0, 3, 0, 3])},
  ${READS},
  h('div', { className: 'lists' }, h(U.Card, { title: 'RingCentral numbers at Bluebird', description: 'Each with its extension, who holds it and where it is recorded. For someone who left, also what RingCentral says.', flush: true },
    ${TABLE('RingCentral numbers at Bluebird', NUMBERROWS, false)}))`);

// ── States ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────
const CARD = row => `h('li', null, h('span', null, ${row[2]}), h('span', { className: 'who' }, h('span', { className: 'big' }, ${T(row[0])}), h('span', { className: 'small muted' }, ${T(kindOf(row))})), ${row[3] ? `${SAYS(row[3])}, ` : ''}${HELD(row[1])}, ${row[4] ? `h('span', { className: 'small muted' }, ${T(row[4])})` : 'null'}, ${ACT(row[0], row[5], row[6])})`;
const CARDS = (...rows) => `h('ul', { className: 'regcards' }, ${rows.map(CARD).join(', ')})`;
const STATE = (title, body) => `h('div', null, h('h3', null, ${T(title)}), ${body})`;
const GREEN = (text, more) => `h(U.Alert, { tone: 'success', title: 'Nothing flagged' }, ${T(text)}${more ? `, ${more}` : ''})`;
const BLUE = (title, text) => `h(U.Alert, { tone: 'info', title: ${T(title)} }, ${T(text)})`;
const PERSON_DLG = (title, description, items, extra) => `h(U.Dialog, { title: ${T(title)}, description: ${T(description)}, cancelLabel: 'Close', actions: [${extra}] }, h('ul', { className: 'acc' }, ${items.join(', ')}))`;
const STATES = shell(`h(U.PageHeader, { title: 'Section 99: rarer rows', meta: ['A design page'] }),
  h('div', { className: 'dstates' },
    ${STATE('IT confirmed it off, but it is on: taking the answer back is in the menu', CARDS(['(202) 555-0144, ext. 207', ['Robin Shaw', 'Left Sep 3 · IT setup'], ON, ['d', 'Enabled in RingCentral'], 'Confirmed off by Taylor Brooks, Dec 22, 2026, but it is on.', RINGCENTRAL, [NOTOFF, ...LINE]]))},
    ${STATE('Confirmed off, and nothing can check it', CARDS(['noa.birch@bluebird.example.test', ['Noa Birch', 'Left Dec 2 · Manager’s record'], OFF('Off'), null, 'Confirmed off by Taylor Brooks, Dec 22, 2026.', 'It isn’t off', null]))},
    ${STATE('On a leaver’s RingCentral user, and the workspace has no record of it', CARDS(['(202) 555-0129', ['Morgan Fox', 'Left Dec 5'], ON, ['d', 'Enabled in RingCentral'], 'The workspace has no record of this number.', RINGCENTRAL, null]))},
    ${STATE('Marked as known: last in its list, and not in the red count', CARDS(['lee.ford@example.test', ['Lee Ford', 'Left Dec 1 · IT setup'], ON, ['d', 'Active in Google. Signed in Nov 30'], 'No removal lists it. Marked as known by Taylor Brooks, Dec 29, 2026: Kept until Jan 5 for a vendor.', GOOGLE, MAILBOX]))},
    ${STATE('The leaver’s own account under a new name is still on', CARDS(['kai.moss@example.test', ['Kai Moss', 'Left Dec 10 · IT setup'], ON, ['d', 'Active in Google as kai.lane@example.test. Signed in Dec 9'], 'No removal lists it.', GOOGLE, MAILBOX]))},
    ${STATE('Someone else’s now: not flagged, nothing to press', CARDS(['pat.lowe@example.test', ['Pat Lowe', 'Left Oct 30 · IT setup'], MOVED, null, 'Now another address of Riley Stone’s Google account.', null, null], ['(202) 555-0136', ['Pat Lowe', 'Left Oct 30 · IT setup'], MOVED, null, 'Now on Riley Stone’s RingCentral user.', null, null]))},
    ${STATE('People here still use it, and it is on: under Still on, with other advice', CARDS(['loads.lake@example.test', ['Casey Hart', 'Left Dec 19 · Manager’s record', 'Also used by Riley Stone'], ON, ['d', 'Active in Google. Signed in Dec 27, after their last day'], 'Riley Stone still uses it, so don’t turn it off. Change its password and sign out its other devices, then ask Riley’s manager to record it.', GOOGLE, MAILBOX]))},
    ${STATE('Nothing read for more than 24 hours: still on keeps its date', CARDS(['sam.hill@example.test', ['Sam Hill', 'Left Dec 20 · IT setup'], ON, ['d', 'Active in Google on Dec 27, the last read'], 'No removal lists it.', GOOGLE, MAILBOX]))},
    ${STATE('Nothing read for more than 24 hours: off keeps its date too, and isn’t flagged', CARDS(['robin.shaw@example.test', ['Robin Shaw', 'Left Sep 3 · IT setup'], OFF('Suspended in Google'), null, 'On Dec 27, the last read.', null, null]))},
    ${STATE('Replaced and off; and turned off before the last day', CARDS(['(202) 555-0110, ext. 198', ['Riley Stone', 'IT setup'], REPLACED, null, 'Not Riley’s main number now. Disabled in RingCentral.', null, null], ['kim.lane@example.test', ['Kim Lane', 'IT setup'], OFF('Turned off by IT'), null, 'Their last day is Dec 31.', null, null]))},
    ${STATE('A leaver’s email that is on, and someone here signs in to a load board with it', CARDS(['casey.hart@example.test', ['Casey Hart', 'Left Dec 19 · IT setup'], ON, ['d', 'Active in Google. Signed in Dec 27, after their last day'], 'IT’s finished removal lists it, but it is still on. Alex Kim signs in to Bluebird DAT with it. Move that sign-in first.', GOOGLE, null]))},
    ${STATE('Checks turned off for that MC', CARDS(['noa.birch@bluebird.example.test', ['Noa Birch', 'Left Dec 2 · At another company'], OPEN, ['n', 'Not checked: Bluebird’s Google checks are off'], 'No removal lists it.', CONFIRM, MAILBOX]))},
    ${STATE('The number is off, but their RingCentral user is on', CARDS(['(202) 555-0138, ext. 217', ['Blake Ross', 'Left Dec 1 · IT setup'], ON, ['d', 'The number is off, but Blake’s RingCentral user is still enabled (ext. 217)'], 'IT’s finished removal lists it.', RINGCENTRAL, null]))},
    ${STATE('An email that can’t be checked, while its number is still on: nothing to confirm yet', CARDS(['kai.moss@bluebird.example.test', ['Kai Moss', 'Left Dec 10 · At another company'], OPEN, ['n', 'Not checked: Bluebird’s Google checks are off'], 'Its number is still on in RingCentral. Turn that off first, then confirm the email.', null, null]))},
    ${STATE('IT’s finished removal lists it before their last day, but it is on', CARDS(['kim.lane@example.test', ['Kim Lane', 'IT setup'], ON, ['d', 'Active in Google. Signed in Dec 28'], 'IT’s finished removal lists it, but it is still on. Their last day is Dec 31.', GOOGLE, null]))},
    ${STATE('Close the record: off already, but its record still holds the email', RECORD_DLG)},
    ${STATE('Taking the answer back asks first', BACK_DLG)})`, 'States');
const ALERTS = shell(`h(U.PageHeader, { title: 'Section 99: alerts, reads and searches', meta: ['A design page'] }),
  h('div', { className: 'dstates' },
    ${STATE('Nothing still on: check by hand comes first', WARN('2 accounts of people who left to check by hand', 'Also: 5 records to correct.'))},
    ${STATE('Only records to correct', WARN('5 records to correct', 'A record is missing, wrong or out of date.'))},
    ${STATE('Only marked as known', BLUE('1 account is still on, marked as known', 'Its row says who marked it, and why.'))},
    ${STATE('Nothing flagged, but a read it rests on is old', WARN('Nothing flagged, but not everything was read', 'Bluebird’s Google hasn’t been read since Dec 27.'))},
    ${STATE('Nothing flagged', GREEN('Nothing needs attention at the last read of Google and RingCentral.', UNCHECKED))},
    ${STATE('Nothing flagged, and nothing read', GREEN('Nothing needs attention in the workspace’s records. Google and RingCentral haven’t been read.'))},
    ${STATE('The line above the lists: one MC’s read failed, one MC’s checks are off, one not read yet', LINES('Last read today: Google 2:05 PM, RingCentral 9:05 AM (the oldest of each). A change made there since then shows after the next read.', 'Couldn’t read Bluebird’s RingCentral since 9:05 AM today, showing that read.', 'Bluebird’s Google checks are off.', 'Cedar’s Google hasn’t been read yet.'))},
    ${STATE('Couldn’t load what they say: today’s one list stays', WARN('Couldn’t load what Google and RingCentral say', 'The rows below go by the workspace’s records only. Reload to try again.'))},
    ${STATE('A search with no match in any list', `h(U.Card, null, h('div', { className: 'stack' }, h('p', { style: { margin: 0 } }, 'Nothing matches “harper” here.'), h('div', null, h(U.Button, { size: 'sm', variant: 'outline' }, 'Clear search'))))`)},
    ${STATE('A search for an email that Google has and the workspace doesn’t', `h(U.Card, null, h('div', { className: 'stack' }, h('p', { style: { margin: 0, fontWeight: 600, overflowWrap: 'anywhere' } }, 'sam.old@example.test isn’t in the workspace'), h('p', { style: { margin: 0 } }, 'It is active in Google, but nobody in the workspace has it.'), h('div', null, h(U.Button, { size: 'sm', variant: 'outline' }, 'See in Google'))))`)},
    ${STATE('The same for a number', `h(U.Card, null, h('div', { className: 'stack' }, h('p', { style: { margin: 0, fontWeight: 600, overflowWrap: 'anywhere' } }, '(202) 555-0149 isn’t in the workspace'), h('p', { style: { margin: 0 } }, 'It is enabled in RingCentral, but nobody in the workspace has it.'), h('div', null, h(U.Button, { size: 'sm', variant: 'outline' }, 'See in RingCentral'))))`)},
    ${STATE('A company with nothing flagged', `h(U.Card, null, h('div', { className: 'stack' }, h('p', { style: { margin: 0 } }, 'Nothing needs attention at Bluebird.'), h('div', null, h(U.Button, { size: 'sm', variant: 'outline' }, 'Show all companies'))))`)},
    ${STATE('A search and a company with no match', `h(U.Card, null, h('div', { className: 'stack' }, h('p', { style: { margin: 0 } }, 'Nothing matches “harper” at Bluebird.'), h('div', { className: 'row' }, h(U.Button, { size: 'sm', variant: 'outline' }, 'Clear search'), h(U.Button, { size: 'sm', variant: 'outline' }, 'Show all companies'))))`)},
    ${STATE('People: nobody without an email or number', `h(U.Card, null, h('p', { style: { margin: 0 } }, 'Nobody is missing an email or number.'))`)},
    ${STATE('One person’s accounts, nothing recorded', PERSON_DLG('Taylor Lane’s accounts', 'Dispatcher · Setup open', [`h('li', null, 'Nothing recorded yet.')`], `h(U.Button, { key: 's', variant: 'outline' }, 'Open setup')`))},
    ${STATE('The emergency administrator, only a leaver’s number is open', WARN('1 number still open for someone who left', 'This goes by the workspace’s records only.'))},
    ${STATE('The emergency administrator: Google only, and leavers’ numbers in a list of their own', `h('div', { className: 'stack' }, h(U.Alert, { tone: 'danger', title: '2 accounts are still on for people who left' }, 'Also: 1 number still open, 2 to check by hand and 4 records to correct.'), ${LINES('Last read today: Google 2:05 PM. A change made there since then shows after the next read.')}, h('div', { className: 'lh' }, h('h2', null, 'Numbers still open for people who left (1)'), h('p', null, 'These go by the workspace’s records only. RingCentral isn’t shown to the emergency administrator.')), ${CARDS(['(202) 555-0181', ['Sky Martin', 'Left Nov 30 · Manager’s record'], OPEN, null, 'IT’s finished removal didn’t list it.', null, null])})`)})`, 'States');

// ── People ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────
// [name, lines, email, number, boards, missing line]
const PEOPLE = [
  ['Avery Cole', 'Dispatcher · Bluebird', 'avery.cole@bluebird.example.test', null, 'DAT', 'Ask Avery Cole’s manager to record the number.'],
  ['Harper Dale', 'Support · UGEM Consulting', 'harper.dale@example.test', null, 'None', null, false],
  ['Jamie Fox', 'Updater · UGEM Consulting', null, '(202) 555-0152, ext. 240', 'None', 'Ask Jamie Fox’s manager to record the email.'],
  ['Alex Kim', 'Dispatcher · UGEM Consulting', 'alex.kim@example.test', '(202) 555-0140, ext. 226', 'DAT, Truckstop', null],
  ['Casey Hart', 'Dispatcher · Left Dec 19', 'casey.hart@example.test', '(202) 555-0171, ext. 212', 'DAT', null, true],
  ['Drew Park', 'Support · Left Oct 4', 'drew.park@lakeside.example.test', '(202) 555-0104, ext. 115', 'None', null, true],
  ['Riley Stone', 'Dispatcher · UGEM Consulting', 'riley.stone@example.test', '(202) 555-0192, ext. 204', 'Truckstop', null, false, '2 more'],
  ['Taylor Lane', 'Dispatcher · Setup open', null, null, 'None', null]];
const MISS = `h('span', { className: 'miss' }, 'Not recorded')`;
const VAL = (value, setup, fine) => value ? `h('span', { style: { overflowWrap: 'anywhere' } }, ${T(value)})` : setup ? `h('span', { className: 'muted' }, 'Not yet')` : fine ? `h('span', { className: 'muted' }, 'None')` : MISS;
const PNAME = ([name, line, , , , , flagged]) => `h('span', { className: 'who' }, h('span', { style: { fontWeight: 500 } }, ${T(name)}), h('span', { className: 'small muted' }, ${T(line)})${flagged ? `, h('span', { className: 'small' }, 'In Needs attention')` : ''})`;
const isSetup = row => /Setup open/.test(row[1]);
const PTABLE = `h(U.Table, { caption: 'People', columns: [{ key: 'p', label: 'Person' }, { key: 'e', label: 'Company email' }, { key: 'n', label: 'RingCentral number' }, { key: 'b', label: 'Load boards' }, { key: 'a', label: 'Actions', srOnly: true, align: 'right' }],
      rows: [${PEOPLE.map(row => `{ p: ${PNAME(row)}, e: h('span', { className: 'who' }, ${VAL(row[2], isSetup(row))}${row[5] && !row[2] ? `, h('span', { className: 'small muted' }, ${T(row[5])})` : ''}), n: h('span', { className: 'who' }, ${VAL(row[3], isSetup(row), /^Support/.test(row[1]))}${row[5] && !row[3] ? `, h('span', { className: 'small muted' }, ${T(row[5])})` : ''}${row[7] ? `, h('span', { className: 'small muted' }, ${T(row[7])})` : ''}), b: ${row[4] === 'None' ? `h('span', { className: 'muted' }, 'None')` : T(row[4])}, a: h('div', { className: 'regact' }, ${BTN('Accounts', row[0])}) }`).join(',\n        ')}] })`;
const WHICH = value => `h(U.Field, { label: 'Who' }, h(U.Select, { value: '${value}', options: [{ value: 'all', label: 'Everyone (31)' }, { value: 'missing', label: 'No email or number (2)' }] }))`;
const PEOPLETAB = shell(`${HEADER},
  ${ALERT},
  ${BAR},
  ${TABS('p', N)},
  h('div', { style: { maxWidth: '280px' } }, ${WHICH('all')}),
  h('div', { className: 'lists ptab' }, h(U.Card, { title: 'People', description: 'Everyone working here, and people who left with something in Needs attention. Search to find others who left and still have an account here.', flush: true },
    ${PTABLE}))`);
const ACC = (value, kind, badge, line, flagged) => `h('li', null, h('span', { className: 'who' }, h('span', { style: { overflowWrap: 'anywhere', fontWeight: 500 } }, ${T(value)}), h('span', { className: 'small muted' }, ${T(kind)})${line ? `, h('span', { className: 'small' }, ${T(line)})` : ''}${flagged ? `, h('button', { type: 'button', className: 'linkname small', 'aria-label': ${T(`Show ${value} in Needs attention`)} }, 'Show in Needs attention')` : ''}), h('span', null, ${badge}))`;
const OPENPAGE = `h(U.Button, { key: 'p', variant: 'outline' }, 'Open their page')`;
const RILEY = PERSON_DLG('Riley Stone’s accounts', 'Dispatcher · UGEM Consulting', [
  ACC('riley.stone@example.test', 'Company email · IT setup', USE),
  ACC('(202) 555-0192, ext. 204', 'RingCentral number · IT setup', USE),
  ACC('(202) 555-0118, ext. 204', 'RingCentral number · IT setup', BADGE('warning', 'Replaced, still on'), 'Enabled in RingCentral. Not Riley’s main number now: (202) 555-0192 is. Turn it off if nobody needs it.', true),
  ACC('riley.stone@lakeside.example.test', 'Email at Lakeside Logistics', USE),
  ACC('(202) 555-0163', 'RingCentral number · IT setup', TWO, 'Jordan Vale has it too. Ask Jordan’s manager to remove it from Jordan’s record. If Jordan uses it too, they then add it again as shared.', true),
  ACC('Lakeside Truckstop', 'Load board seat · signs in with riley.stone@lakeside.example.test', USE)], OPENPAGE);
const CASEY = PERSON_DLG('Casey Hart’s accounts', 'Dispatcher · Left Dec 19', [
  ACC('casey.hart@example.test', 'Company email · IT setup', ON, 'Active in Google. Signed in Dec 27, after their last day. IT’s finished removal lists it, but it is still on.', true),
  ACC('(202) 555-0171, ext. 212', 'RingCentral number · IT setup', OFF('Disabled in RingCentral')),
  ACC('Lakeside DAT', 'Load board seat · signs in with casey.hart@example.test', OPEN, 'Not checked: the workspace isn’t connected to DAT.', true)], '');

// ── Phone ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────
const SHOW = SHOWLIST('n', N);
const PHONE = shell(`h(U.PageHeader, { title: 'Accounts register', description: 'Who holds each company email, RingCentral number and load board seat. Office staff aren’t in it.', actions: h('div', { className: 'phoneacts' }, h(U.Button, { variant: 'outline', block: true }, 'Compared with Google'), h(U.Button, { variant: 'outline', block: true }, 'Compared with RingCentral')) }),
  ${ALERT},
  h(U.Input, { 'aria-label': 'Search email, number, person or load board account', icon: 'search', placeholder: 'Search email, number or person' }),
  h(U.Field, { label: 'Company' }, ${COMPANY('all')}),
  h(U.Button, { variant: 'outline', block: true }, 'Export CSV'),
  ${SHOW},
  ${READS},
  ${LISTS.map(([title, text, rows]) => `h('section', { className: 'stack' }, h('div', { className: 'lh' }, h('h2', null, ${T(`${title} (${rows.length})`)}), h('p', null, ${T(text)})), h('ul', { className: 'regcards' }, ${rows.map(CARD).join(', ')}))`).join(',\n  ')},
  h('section', { className: 'stack' }, h('div', { className: 'lh' }, h('h2', null, 'Not in the workspace (6)'), h('p', null, ${T(OUTTEXT)})), ${FORMER}, ${OUTBTN(true)}),
  ${UNCHECKED}`);

const PEOPLEPHONE = shell(`h(U.PageHeader, { title: 'Accounts register' }),
  h(U.Input, { 'aria-label': 'Search email, number, extension, person or load board account', icon: 'search', placeholder: 'Search email, number or person' }),
  h(U.Field, { label: 'Company' }, ${COMPANY('all')}),
  ${SHOW.replace("value: 'n' }))", "value: 'p' }))")},
  ${WHICH('all')},
  h('ul', { className: 'regcards' }, ${PEOPLE.map(row => `h('li', null, ${PNAME(row)}, ${VAL(row[2], isSetup(row)).replace("'Not recorded'", "'Email not recorded'").replace("'Not yet'", "'No email yet'")}, ${VAL(row[3], isSetup(row), /^Support/.test(row[1])).replace("'Not recorded'", "'Number not recorded'").replace("'Not yet'", "'No number yet'").replace("'None'", "'No number'")}, ${row[5] ? `h('span', { className: 'small muted' }, ${T(row[5])}), ` : ''}${row[7] ? `h('span', { className: 'small muted' }, ${T(`${row[7]} emails and numbers`)}), ` : ''}${row[4] === 'None' ? '' : `h('span', { className: 'small muted' }, ${T(`Load boards: ${row[4]}`)}), `}h('div', { className: 'regact' }, ${BTN('Accounts', row[0])}))`).join(', ')})`);

// ── Home ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────
const URG = items => `h('ul', { className: 'urg' }, ${items.map(([tone, icon, title, detail, action]) => `h('li', null, h(U.Icon, { name: '${icon}', className: '${tone}' }), h('div', null, h('b', null, ${T(title)}), h('span', null, ${T(detail)})), h(U.Button, { size: 'sm', variant: 'outline', 'aria-label': ${T(`${action}: ${title}`)} }, ${T(action)}))`).join(', ')})`;
const ROWS = [
  ['d', 'user-minus', 'Removal 1 day overdue: Quinn Reed', 'Was due Dec 28', 'Open'],
  ['d', 'mail', '2 Google accounts still active for people who left', 'They may still be able to sign in and read mail. The register says what to do with each.', 'Open'],
  ['d', 'phone', '1 number still enabled in RingCentral for someone who left', 'They may still be able to call and text. Disable the user in the Admin Portal.', 'Open'],
  ['w', 'calendar-clock', 'Due today: Setup for Jesse Wynn', 'Due by the end of today', 'Open'],
  ['w', 'pause', 'Blocked: Setup for Taylor Lane', 'Due Dec 31', 'Open'],
  ['w', 'key-round', '2 accounts of people who left to check by hand', 'The workspace can’t see whether they are off', 'Open']];
const NEEDS = `h(U.Card, { title: 'Needs you', description: 'Overdue first, then accounts still on for people who left, due today, blocked, accounts to check by hand, messages that didn’t go and security.', flush: true }, ${URG(ROWS)})`;
const TILES = cls => `h('div', { className: '${cls}' }, h(U.StatCard, { label: 'Overdue', value: 1, tone: 'danger', href: '#' }), h(U.StatCard, { label: 'Due today', value: 1, tone: 'warning', href: '#' }), h(U.StatCard, { label: 'Blocked', value: 1, tone: 'warning', href: '#' }), h(U.StatCard, { label: 'Alerts not delivered', value: 0, tone: 'neutral', href: '#' }))`;
const home = body => `h(Shell, { active: 'home', sections: ADM_NAV, user: BEKA, crumbs: [{ label: 'Home' }] }, h(U.PageHeader, { title: 'Good afternoon, Morgan' }), ${body})`;
const HOME = home(`${TILES('tiles4')},
  h('div', { className: 'two' }, ${NEEDS}, h('div', { className: 'stack' }, h(U.Card, { title: 'Onboarding' }, h(U.DescriptionList, { layout: 'rows', items: [{ label: 'Waiting for review', value: '2' }] })), h(U.Card, { title: 'IT tasks' }, h(U.DescriptionList, { layout: 'rows', items: [{ label: 'Open', value: '7' }] }))))`);
const PHONEHOME = home(`${TILES('tiles2')}, ${NEEDS}`);

// ── Turning checks off, or removing a connection ─────────────────────────────────
const NAMES = (...rows) => `h('ul', { className: 'plain', style: { margin: 0, display: 'grid', gap: 6 } }, ${rows.map(([value, ...lines]) => `h('li', null, h('b', { style: { overflowWrap: 'anywhere' } }, ${T(value)})${lines.map((line, at) => `, h('span', { className: '${at ? 'small' : 'small muted'}', style: { display: 'block' } }, ${T(line)})`).join('')})`).join(', ')})`;
const SEE = `h('a', { href: '#' }, 'See them on the Accounts register (opens in a new tab)')`;
const STILLON = (title, text, rows, more) => `h(U.Alert, { tone: 'danger', title: ${T(title)} }, h('div', { className: 'stack' }, h('span', null, ${T(text)}), ${NAMES(...rows)}${more ? `, h('span', null, ${T(more)})` : ''}, ${SEE}))`;
const UNTIL = 'on the Accounts register until IT confirms each one';
const FIRST = 'Turn them off in Google first, unless a line below says someone here still uses it. After this, the workspace can’t see that they are on.';
const BULLETS = (...items) => `h('ul', { style: { margin: 0, paddingLeft: 20, fontSize: 14, lineHeight: '22px' } }, ${items.map(item => `h('li', null, ${T(item)})`).join(', ')})`;
const TYPE = "h(U.Input, { label: 'Type the domain to confirm', width: 'full', hint: 'Remove connection waits until it matches.' })";
const REMOVES = BULLETS('Its staff can’t sign in with Google any more, and one-click actions stop.', 'Deleted now: the key, the sign-in secret, what the workspace read from this Google account, and 1 email marked as known.', 'Kept: who added and removed this connection, in the security history.', 'Nothing changes in the MC’s Google account. Remove the service account’s roles there, and delete its key.');
const REMOVE = (...body) => DLG('Remove Lakeside Logistics’ connection?', 'lakeside.example.test goes back to checked by hand.', 'Remove connection', [...body, REMOVES, TYPE].join(', ')).replace("h(U.Button, { key: 'a' }", "h(U.Button, { key: 'a', disabled: true }");
const OFF_GOOGLE = DLG('Turn off Google checks?', 'UGEM Consulting’s Google account', 'Turn off', [
  STILLON('2 accounts are still on for people who left', FIRST, [['casey.moss@example.test', 'Casey Moss, left Dec 19'], ['robin.cole@example.test', 'Robin Cole, left Nov 28', 'Riley Stone still uses it, so don’t turn it off.']]),
  P('7 more were off at the last read. Without the checks, the workspace can’t be sure they stay off.'),
  P(`All 9 go to Check by hand ${UNTIL}, or until the checks are on again. Nothing changes in Google.`),
  P('One-click actions turn off too.')].join(', '));
const OFF_RC = DLG('Turn off Bluebird Logistics’ checks?', 'RingCentral', 'Turn off and clear', [
  P('1 account of someone who left was off at the last read. Without the checks, the workspace can’t be sure it stays off. It goes to Check by hand on the Accounts register until IT confirms it, or until the checks are on again.'),
  P('This also clears 2 numbers marked as known. Turning the checks on again doesn’t bring them back. Nothing changes in RingCentral.')].join(', '));
const OFF_MC = DLG('Turn off Lakeside Logistics’ checks?', 'Google', 'Turn off', [
  P(`3 accounts of people who left were off at the last read. Without the checks, the workspace can’t be sure they stay off. They go to Check by hand ${UNTIL}, or until the checks are on again. Nothing changes in Google.`),
  P('One-click actions and Sign in with Google for Lakeside Logistics turn off too: its staff then sign in with their password.')].join(', '));
const REMOVE_MC = REMOVE(
  STILLON('1 account was still on for someone who left, at the last read, Dec 10', 'The workspace can’t read this Google account now. Check it there first.', [['drew.park@lakeside.example.test', 'Drew Park, left Oct 4', 'IT’s finished removal lists it, so after this the register shows it as Off.']]).replace('See them', 'See it'),
  P(`3 more were off at that read. They go to Check by hand ${UNTIL}.`));
const WAITING = REMOVE("h('p', { className: 'small muted', style: { margin: 0 } }, 'Checking accounts of people who left…')");
const FAILED = REMOVE(`h(U.Alert, { tone: 'warning', title: 'Couldn’t load the accounts of people who left' }, h('div', { className: 'stack' }, h('span', null, 'Before you go on, look at Still on for people who left on the Accounts register.'), h('a', { href: '#' }, 'Open the Accounts register (opens in a new tab)')))`);
const INLINE = (title, dialog) => STATE(title, `h('div', { className: 'dlgover', style: { position: 'relative', inset: 'auto', minHeight: 0, padding: 24 } }, ${dialog})`);
const settings = body => body.replace(/^h\(Shell, \{ active: 'register', sections: REG_NAV, user: IT, crumbs: \[.*?\]/, "h(Shell, { active: 'settings', sections: ADM_NAV, user: BEKA, crumbs: [{ label: 'Settings' }, { label: 'Google' }]");
const CHECKSOFF = settings(shell(`h(U.PageHeader, { title: 'Section 99: turning checks off', meta: ['A design page'] }),
  h('div', { className: 'dstates' },
    ${INLINE('Settings › Google: Read-only checks off, then Save changes', OFF_GOOGLE)},
    ${INLINE('One MC’s connection: Remove, with its last good read 19 days ago', REMOVE_MC)},
    ${INLINE('One MC’s Google checks off, with nothing still on', OFF_MC)},
    ${INLINE('One MC’s RingCentral checks off, with differences marked as known', OFF_RC)},
    ${INLINE('Remove, while it is still being checked', WAITING)},
    ${INLINE('Remove, when it couldn’t be checked: the button still works', FAILED)})`));
const FIVE = [['casey.moss@lakeside.example.test', 'Casey Moss, left Dec 19'], ['robin.cole@lakeside.example.test', 'Robin Cole, left Nov 28', 'Riley Stone still uses it, so don’t turn it off.'], ['drew.park@lakeside.example.test', 'Drew Park, left Oct 4'], ['alex.kim@lakeside.example.test', 'Alex Kim, left Sep 30', 'Sam Rivera signs in to Bluebird DAT with it. Move that sign-in first.'], ['pat.lowe@lakeside.example.test', 'Pat Lowe, left Sep 12']];
const CHECKSOFFPHONE = settings(shell("h(U.PageHeader, { title: 'Lakeside Logistics' })")).replace(/\)\s*$/, `,\n  h('div', { className: 'dlgover dlgfull' }, ${REMOVE(STILLON('9 accounts are still on for people who left', FIRST, FIVE, 'and 4 more'), P(`2 more were off at the last read. All 11 go to Check by hand ${UNTIL}.`))}))`);

// ── Slice 9 (drawn Dec 30, 2026, for approval): Mark as known for a replaced account still in use ───────────────────────────
const MARK = ['Mark as known', 'check'], KNOWNBY = 'Marked as known by Taylor Brooks, Dec 30, 2026: Drivers still call it.';
const REPLACEDON = OFF('Replaced, still on'), NOTKNOWN = ['Not known any more', 'undo-2'];
const SAVED = text => `h('div', { role: 'status', style: { display: 'flex', gap: '8px', font: '500 14px/20px var(--font-sans)' } }, h('span', { style: { color: 'var(--success)' } }, h(U.Icon, { name: 'circle-check' })), h('span', null, ${T(text)}))`;
const WHY = value => `h(U.Textarea, { label: 'Why', rows: 3, width: 'full', hint: 'Say who still uses it and for what. IT and administrators see it. Never a password.'${value ? `, value: ${T(value)}, onChange: () => {}` : ''} })`;
const KNOWN_DLG = (value, about, where, whose, extra, filled = 'Drivers still call it.') => DLG(`Mark ${value} as known?`, about, 'Mark as known', [
  P(`Use this when someone still needs it, such as ${where === 'Google' ? 'for a load board sign-in' : 'drivers who call it'}. It leaves Needs attention until ${where} or ${whose}’s record changes, and stays on the ${where === 'Google' ? 'Company emails' : 'RingCentral numbers'} tab. Nothing changes in ${where}.`), ...(extra ? [extra] : []), WHY(filled)].join(', '));
const KNOWN_NUMBER = KNOWN_DLG('(202) 555-0118, ext. 204', 'RingCentral number · Riley Stone', 'RingCentral', 'Riley');
const OPENMENU = items => `h('div', { className: 'uo-menu', role: 'menu', style: { position: 'static', maxWidth: '280px' } }, ${items.map(([label, icon]) => `h('button', { type: 'button', role: 'menuitem', className: 'uo-menu__item' }, h(U.Icon, { name: '${icon}' }), h('span', null, ${T(label)}))`).join(', ')})`;
const FIXK = FIX.map((row, i) => i === FIX.length - 1 ? [...row.slice(0, 6), [MARK, ...LINE]] : row);
const KNOWN = over(ATTENTION.replace(TABLE(LISTS[2][0], FIX), () => TABLE(LISTS[2][0], FIXK)), KNOWN_NUMBER);
const MARKED = ['(202) 555-0118, ext. 204', ['Riley Stone', 'IT setup'], REPLACEDON, ['k', 'Enabled in RingCentral'], `Not Riley’s main number now: (202) 555-0192 is. ${KNOWNBY}`, RINGCENTRAL, [NOTKNOWN, ...LINE]];
const KNOWNNUMBERS = shell(`${HEADER},
  ${ALERT.replace('5 records', '4 records')},
  ${BARF('all', 'riley')},
  ${TABS('r', [1, 2, 3, 1, 1])},
  ${READS},
  h('div', { className: 'lists' }, h(U.Card, { title: 'RingCentral numbers', description: 'Each with its extension, who holds it and where it is recorded. For one that should be off, or was replaced, also what RingCentral says.', flush: true },
    ${TABLE('RingCentral numbers', [['(202) 555-0192, ext. 204', ['Riley Stone', 'IT setup'], USE, null, '', null, null], ['(202) 555-0163', ['Riley Stone', 'IT setup', 'Jordan Vale', 'Manager’s record'], TWO, null, 'Ask Jordan Vale’s manager to remove it from Jordan’s record. If Jordan uses it too, they then add it again as shared.', null, null], MARKED], false)}))`);
const ROWNOW = [FIXK[4][0], FIXK[4][1], FIXK[4][2], FIXK[4][3], FIXK[4][4], RINGCENTRAL, FIXK[4][6]];
const KNOWNSTATES = shell(`h(U.PageHeader, { title: 'Section 99: Mark as known, rarer cases', meta: ['A design page'] }),
  h('div', { className: 'dstates' },
    ${STATE('The row’s menu, open: Mark as known is new and comes first', `h('div', { className: 'stack' }, ${CARDS(ROWNOW)}, ${OPENMENU([MARK, ...LINE])})`)},
    ${STATE('The menu of a marked row', `h('div', { className: 'stack' }, ${CARDS(MARKED)}, ${OPENMENU([NOTKNOWN, ...LINE])})`)},
    ${STATE('After Mark as known: the line above the lists, read out too', SAVED('(202) 555-0118, ext. 204 is marked as known. It is under RingCentral numbers.'))},
    ${STATE('After Not known any more', SAVED('(202) 555-0118, ext. 204 isn’t marked as known any more. It is under Needs attention.'))},
    ${STATE('Not known any more couldn’t be saved: above the lists, and the row stays as it was', `h(U.Alert, { tone: 'danger', title: 'Nothing changed for (202) 555-0118, ext. 204' }, 'The workspace couldn’t be reached. Try again.')`)},
    ${STATE('Closed with a reason typed: it asks first', KNOWN_DLG('riley.old@example.test', 'Company email · Riley Stone', 'Google', 'Riley', null, 'Only for DAT.').replace("h('div', { className: 'stack' }, ", () => `h('div', { className: 'stack' }, h(U.Alert, { tone: 'warning', title: 'Discard unsaved changes?' }, h('div', { className: 'stack' }, 'Your changes have not been saved.', h('div', { className: 'row' }, h(U.Button, { size: 'sm', variant: 'outline' }, 'Keep editing'), h(U.Button, { size: 'sm', variant: 'destructive' }, 'Discard changes')))), `))},
    ${STATE('Someone signs in to a load board with it: that stays on the row, marked or not', CARDS(['riley.old@example.test', ['Riley Stone', 'Manager’s record'], REPLACEDON, ['k', 'Active in Google'], 'Not Riley’s main email now: riley.stone@example.test is. Riley Stone signs in to Bluebird DAT with it. Marked as known by Taylor Brooks, Dec 30, 2026: Only for DAT.', GOOGLE, [NOTKNOWN, ...MAILBOX]]))},
    ${STATE('An email', KNOWN_DLG('riley.old@example.test', 'Company email · Riley Stone', 'Google', 'Riley', null, 'Only for DAT.'))},
    ${STATE('No reason typed: the button waits', KNOWN_DLG('riley.old@example.test', 'Company email · Riley Stone', 'Google', 'Riley', null, '').replace("h(U.Button, { key: 'a' }", "h(U.Button, { key: 'a', disabled: true }"))},
    ${STATE('It changed while the window was open: nothing is marked', `h(U.Dialog, { title: 'Mark (202) 555-0118, ext. 204 as known?', description: 'RingCentral number · Riley Stone', cancelLabel: 'Close' }, h(U.Alert, { tone: 'danger', title: 'Nothing was marked' }, 'This account changed meanwhile. Close this and check the row again.'))`)},
    ${STATE('In Riley’s Accounts window: no link to Needs attention', PERSON_DLG('Riley Stone’s accounts', 'Dispatcher · UGEM Consulting', [ACC('(202) 555-0192, ext. 204', 'RingCentral number · IT setup', USE), ACC('(202) 555-0118, ext. 204', 'RingCentral number · IT setup', REPLACEDON, `Enabled in RingCentral. Not Riley’s main number now: (202) 555-0192 is. ${KNOWNBY}`)], OPENPAGE))},
    ${STATE('Riley leaves: the mark ends, and it is flagged like any leaver’s account', CARDS(['(202) 555-0118, ext. 204', ['Riley Stone', 'Left Jan 8 · IT setup'], ON, ['d', 'Enabled in RingCentral'], 'No removal lists it.', RINGCENTRAL, LINE]))},
    ${STATE('On Compared with RingCentral, under Matching: the same words, nothing to press there', `h('ul', { className: 'regcards' }, h('li', null, h('span', null, ${REPLACEDON}), h('span', { className: 'big' }, '(202) 555-0118'), h('span', { className: 'small muted' }, 'Riley Stone · Enabled, ext. 204'), h('span', { className: 'small muted' }, ${T(KNOWNBY)})))`)})`, 'Mark as known');
const PHONEKNOWN = shell(`h(U.PageHeader, { title: 'Accounts register' }),
  h(U.Input, { 'aria-label': 'Search email, number, extension, person or load board account', icon: 'search', placeholder: 'Search email, number or person', value: 'riley', onChange: () => {} }),
  ${SHOWLIST('r', [1, 2, 2, 1, 1])},
  ${CARDS(['(202) 555-0192, ext. 204', ['Riley Stone', 'IT setup'], USE, null, '', null, null], MARKED)}`);
const PHONEDLG = over(shell(`h(U.PageHeader, { title: 'Accounts register' }),
  ${CARDS(ROWNOW)}`), KNOWN_NUMBER).replace("className: 'dlgover'", "className: 'dlgover dlgfull'");

module.exports = [
  page('RegisterSaysAttentionScreen', 1440, 2300, 'Slice 2 · Needs attention in three lists, the most urgent first; each row says what Google or RingCentral said at the last read', ATTENTION),
  page('RegisterSaysConfirmScreen', 1440, 1700, 'Slice 3 · Confirm it’s off (today: Record as closed), only for an account the workspace can’t check', over(ATTENTION, CONFIRM_DLG)),
  page('RegisterSaysChecksOffScreen', 1440, 2620, 'Slice 3 · Before checks go off or a connection is removed: which accounts are still on, and how many go to Check by hand', CHECKSOFF),
  page('RegisterSaysChecksOffPhoneScreen', 390, 1500, 'Phone: removing a connection with 9 accounts still on; the body scrolls and the buttons stay', CHECKSOFFPHONE),
  page('RegisterSaysEmailsScreen', 1440, 1100, 'Slice 2 · Company emails: the state in Google’s own words for people who left; nothing to press when it is off', EMAILS),
  page('RegisterSaysNumbersScreen', 1440, 1000, 'Slice 5 · RingCentral numbers: search by extension, and the filter by company', NUMBERS),
  page('RegisterSaysPeopleScreen', 1440, 1300, 'Slice 7 · People: who has what, and what is not recorded', PEOPLETAB),
  page('RegisterSaysPersonScreen', 1440, 1300, 'Slice 6 · One person’s accounts, as an administrator sees it (IT specialists have no Open their page)', over(PEOPLETAB, RILEY)),
  page('RegisterSaysStatesScreen', 1440, 3300, 'Rarer rows: confirmed off but on, not recorded, marked as known, renamed, someone else’s now, still used here, old reads, checks off, replaced and turned off early', STATES),
  page('RegisterSaysAlertsScreen', 1440, 2150, 'The alert on top when nothing is still on, the reads line, a search with no match, and what the emergency administrator sees', ALERTS),
  page('RegisterSaysHomeScreen', 1440, 800, 'Slice 4 · Home: Google accounts still active for people who left, and accounts to check by hand', HOME, true),
  page('RegisterSaysPhoneScreen', 390, 4000, 'Phone: the three lists as cards, what the read says under each account', PHONE),
  page('RegisterSaysPeoplePhoneScreen', 390, 2100, 'Phone: People as cards', PEOPLEPHONE),
  page('RegisterSaysPersonPhoneScreen', 390, 900, 'Phone: one leaver’s accounts, as an IT specialist sees them', over(PEOPLEPHONE, CASEY)),
  page('RegisterSaysHomePhoneScreen', 390, 1300, 'Phone: the home rows', PHONEHOME, true),
  page('RegisterKnownScreen', 1440, 2300, 'Slice 9 · Mark as known on a replaced number that is still in use; it asks why', KNOWN),
  page('RegisterKnownNumbersScreen', 1440, 1000, 'Slice 9 · After it: the row is only on its own tab, says who marked it and why, and can be taken back', KNOWNNUMBERS),
  page('RegisterKnownStatesScreen', 1440, 3150, 'Slice 9 · The menu, an email, no reason, changed meanwhile, the person’s window, after they leave, and the compare page', KNOWNSTATES),
  page('RegisterKnownPhoneScreen', 390, 900, 'Slice 9 · Phone: the window', PHONEDLG),
  page('RegisterKnownNumbersPhoneScreen', 390, 900, 'Slice 9 · Phone: the marked row', PHONEKNOWN),
];
