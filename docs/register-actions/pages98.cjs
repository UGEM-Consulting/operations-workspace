// Section 87 (drawn Dec 22, 2026, revised after its design review the same day, for approval; rules sheet docs/workflow/sheets/section-87-register-actions.md): Accounts
// register, act from the row. Findings 7 to 10 of the register's review, with Record as closed and Held by 2 people.
// Built page kept: the alert, search, tabs and tables. Fictional people, example.test addresses and 555-01xx numbers only.
const base = require('./pages96.cjs').find(x => x.name === 'RcCompareScreen');
const G = 'Accounts register: act from the row';
const EXTRA = '.who{display:grid;gap:2px;justify-items:start}.who>span:not(.uo-badge){display:block}.acclink{color:var(--foreground);text-decoration:underline;text-underline-offset:3px}'
  + '.regbar{display:flex;flex-wrap:wrap;gap:var(--space-3);align-items:center;justify-content:space-between}.regbar>:first-child{flex:0 1 400px;min-width:0}.regbar>:first-child *{max-width:100%}.regbar .uo-input,.regbar .uo-field,.regbar .uo-input-wrap{width:100%}'
  + '.dlgover>*{background:none!important}'
  + '.regact{display:flex;gap:8px;justify-content:flex-end}.regseats{list-style:none;margin:0;padding:0}.regseats li{display:flex;flex-wrap:wrap;gap:var(--space-2) var(--space-4);align-items:center;justify-content:space-between;padding:var(--space-3) var(--space-5);border-top:1px solid var(--border);font:400 14px/20px var(--font-sans)}'
  + '.regcards{list-style:none;margin:0;padding:0;display:grid;gap:var(--space-3)}.regcards>li{display:grid;gap:var(--space-2);padding:var(--space-4);border:1px solid var(--border);border-radius:var(--radius-md);background:var(--card)}.regcards .big{font:600 14px/20px var(--font-sans);overflow-wrap:anywhere}.regcards .regact{justify-content:stretch}.regcards .regact>button{flex:1}'
  + '.regempty{padding:var(--space-5);display:grid;gap:var(--space-3);justify-items:start}.dstates{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:var(--space-5)}.dstates>div{display:grid;gap:var(--space-3);align-content:start}.dstates h3{margin:0;font:600 14px/20px var(--font-sans)}.plain{margin:0;padding-left:18px}'
  + '.saved{display:flex;gap:var(--space-2);align-items:center;font:500 14px/20px var(--font-sans)}.saved .uo-icon{width:16px;height:16px;color:var(--success);flex:none}.uo-dialog__title,.uo-dialog__desc,.big{overflow-wrap:anywhere}.phoneacts{display:grid;gap:var(--space-2);width:100%}'
  + '@media (max-width:1023px){.dstates{grid-template-columns:minmax(0,1fr)}}';
const PRE = `var REG_NAV = [{ items: [{ key: 'dashboard', label: 'Dashboard', icon: 'layout-dashboard' }, { key: 'reports', label: 'Reports', icon: 'files' }] }, { label: 'IT', items: [{ key: 'it', label: 'IT tasks', icon: 'monitor', count: 4 }, { key: 'register', label: 'Accounts register', icon: 'key-round' }] }, { label: 'Admin', items: [{ key: 'lists', label: 'Lists', icon: 'list-filter' }] }];`;
const page = (name, width, height, subtitle, body) => ({ name, group: G, width, height, subtitle, body, style: base.style + EXTRA, pre: (base.pre || '') + '\n' + PRE });
const esc = text => String(text).replace(/'/g, '’');
const T = text => `'${esc(text)}'`;
const shell = (body, ...crumbs) => `h(Shell, { active: 'register', sections: REG_NAV, user: IT, crumbs: [${['IT', 'Accounts register', ...crumbs].map(label => `{ label: ${T(label)} }`).join(', ')}] },
  ${body})`;
const BADGE = (tone, label) => `h(U.Badge, { tone: '${tone}', dot: true }, ${T(label)})`;
const LEFT = BADGE('danger', 'Still open for someone who left'), OWNER = BADGE('warning', 'No owner'), TWO = BADGE('warning', 'Held by 2 people'), USE = BADGE('success', 'In use'), CLOSED = BADGE('neutral', 'Closed'), BOX = BADGE('info', 'Company mailbox');
const BTN = (label, about, variant = 'outline') => `h(U.Button, { size: 'sm', variant: '${variant}', 'aria-label': ${T(`${label}: ${about}`)} }, ${T(label)})`;
const MENU = (about, items) => `h(U.DropdownMenu, { triggerIcon: 'ellipsis', label: ${T(`More for ${about}`)}, align: 'end', items: [${items.map(([label, icon]) => `{ label: ${T(label)}, icon: '${icon}' }`).join(', ')}] })`;
const ACT = (about, button, menu) => button || menu ? `h('div', { className: 'regact' }, ${[button && BTN(button, about), menu && MENU(about, menu)].filter(Boolean).join(', ')})` : 'null';
const LINES = (...lines) => `h('span', { className: 'who' }, ${lines.map((line, i) => line.startsWith('h(') ? line : `h('span'${i ? ", { className: 'small muted' }" : ', null'}, ${T(line)})`).join(', ')})`;
const MAILBOX = [['Record as company mailbox', 'mail']], LINE = [['Record as company line', 'phone']];
// [value, held by lines, state badge, reason, button, menu]
const ROWS = [
  ['casey.hart@example.test', ['Casey Hart', 'Left Dec 19 · IT setup'], LEFT, 'On their open removal.', 'Open removal', null],
  ['(202) 555-0181', ['Sky Martin', 'Left Nov 30 · Manager’s record'], LEFT, 'IT’s finished removal didn’t list it.', 'Record as closed', LINE],
  ['drew.park@lakeside.example.test', ['Drew Park', 'Left Oct 4 · At another company'], LEFT, 'No removal lists it.', 'Record as closed', MAILBOX],
  ['loads.blue@example.test', ['Nobody', 'Used by Riley Stone, Jordan Vale'], OWNER, 'People here use it, but it is on nobody’s record.', 'Record as company mailbox', null],
  ['(202) 555-0163', ['Riley Stone', 'IT setup', 'Jordan Vale', 'Manager’s record'], TWO, 'Ask Jordan Vale’s manager to remove it from Jordan’s record. If Jordan uses it too, they then add it again as shared.', null, null]];
const kindOf = value => value.startsWith('(') ? 'RingCentral number' : 'Company email';
const HELD = held => `h('span', { className: 'who' }, ${held.map(line => `h('span', { className: ${/^(Left |IT setup|Manager|At another|Also used|Used by|Handed)/.test(line) ? "'small muted'" : 'null'} }, ${T(line)})`).join(', ')})`;
const TABLE = (caption, rows, kinds = true) => `h(U.Table, { caption: ${T(caption)}, columns: [{ key: 'v', label: 'Email or number' }, { key: 'h', label: 'Held by' }, { key: 's', label: 'State' }, { key: 'a', label: 'Actions', srOnly: true, align: 'right' }],
      rows: [${rows.map(([value, held, state, why, button, menu]) => `{ v: ${kinds ? LINES(value, kindOf(value)) : `h('span', { style: { whiteSpace: 'nowrap' } }, ${T(value)})`}, h: ${HELD(held)}, s: h('span', { className: 'who' }, ${state}${why ? `, h('span', { className: 'small muted' }, ${T(why)})` : ''}), a: ${ACT(value, button, menu)} }`).join(',\n        ')}] })`;
const HEADER = `h(U.PageHeader, { title: 'Accounts register', description: 'Every company email, RingCentral number and load board seat of dispatchers, supports and updaters, with who holds it. Office staff aren’t in it. Read live from what is recorded.', actions: h('div', { className: 'row' }, h(U.Button, { variant: 'outline' }, 'Compared with Google'), h(U.Button, { variant: 'outline' }, 'Compared with RingCentral')) })`;
const BAR = query => `h('div', { className: 'regbar' }, h(U.Input, { 'aria-label': 'Search email, number, person or load board account', icon: 'search', placeholder: 'Search email, number, person or account'${query ? `, value: ${T(query)}` : ''} }), h(U.Button, { variant: 'outline' }, 'Export CSV'))`;
const TABS = (value, counts) => `h(U.Tabs, { value: '${value}', label: 'Accounts register', items: [{ key: 'n', label: 'Needs attention', count: ${counts[0]} }, { key: 'e', label: 'Company emails', count: ${counts[1]} }, { key: 'r', label: 'RingCentral numbers', count: ${counts[2]} }, { key: 'b', label: 'Load boards', count: ${counts[3]} }] })`;
const ALERT = (left, extra = '') => `h(U.Alert, { tone: 'warning', title: '${left} still open for someone who left · 1 with no owner · 1 held by 2 people · 1 load board account uses more sign-ins than it has seats · 1 seat still open for someone who left' }, 'Each row says why, with what to do next.')`;
const LINK = text => `h('a', { href: '#', className: 'acclink' }, ${T(text)})`;
const UNCHECKED = `h('ul', { className: 'plain' }, h('li', null, '1 DAT account has no number of seats: ', ${LINK('Cedar DAT')}), h('li', null, '2 sign-ins are on ', ${LINK('DAT account not recorded')}))`;
const SEATS = `h('ul', { className: 'regseats', 'aria-label': 'Load boards' },
      h('li', null, ${LINES('Bluebird DAT · 12 of 11 seats used · Over by 1', 'End a seat nobody needs, or change the number of seats.')}, ${ACT('Bluebird DAT', 'Open account', [['Edit number of seats', 'pen-line']])}),
      h('li', null, ${LINES('Casey Hart left and still holds a seat on Lakeside DAT', 'On their open removal.')}, ${BTN('Open removal', 'Casey Hart’s seat on Lakeside DAT')}))`;
const ATTENTION = shell(`${HEADER},
  ${ALERT(3)},
  ${BAR()},
  ${TABS('n', [7, 42, 39, 6])},
  h(U.Card, { title: 'Needs attention', description: 'Still open for someone who left, used with no owner, held by two people, or more sign-ins than seats.', flush: true },
    ${TABLE('Needs attention', ROWS)},
    ${SEATS}),
  h('div', { className: 'small muted' }, 'Not checked by the register:', ${UNCHECKED})`);

// ── Record as closed, Undo closed, Not a mailbox ───────────────────────────────────────────────────────────────────────────
const DLG = (title, description, action, body, plain) => `h(U.Dialog, { title: ${T(title)}, description: ${T(description)}, cancelLabel: '${action ? 'Cancel' : 'Close'}', actions: [${action ? `h(U.Button, { key: 'a'${plain ? ", variant: 'outline'" : ''} }, ${T(action)})` : ''}] },
    h('div', { className: 'stack' }, ${body}))`;
const P = (text, muted) => `h('p', { className: 'small${muted ? ' muted' : ''}', style: { margin: 0 } }, ${T(text)})`;
const ERR = text => `h(U.Alert, { tone: 'danger', title: ${T(text)} })`;
const NOTE = `h(U.Input, { label: 'Note', optional: true, width: 'full', hint: 'For example, where you checked. Never a password.' })`;
const CLOSE_DLG = DLG('Record (202) 555-0181 as closed?', 'RingCentral number · Sky Martin, left Nov 30', 'Record as closed', [
  P('First check in RingCentral that the user is disabled or deleted, or that the number was released. This only changes the register, not RingCentral.'),
  P('If it is still on, Compared with RingCentral keeps showing it.'), NOTE].join(', '));
const CLOSE_EMAIL_DLG = DLG('Record Drew Park’s account at Lakeside Logistics as closed?', 'drew.park@lakeside.example.test · (202) 555-0190 · left Oct 4', 'Record as closed', [
  P('This closes the email and the number together, here and on Drew’s page.'), P('First check that the email is suspended or deleted in Lakeside Logistics’ Google, and that the RingCentral user is disabled or deleted, or the number was released. Nothing changes there from here.'),
  `h(U.Alert, { tone: 'warning', title: 'The workspace can’t check this account' }, 'Once closed here, nothing else will flag it.')`].join(', '));
const REFUSED = (text, action) => DLG('Record (202) 555-0181 as closed?', 'RingCentral number · Sky Martin, left Nov 30', action, ERR(text));
const UNDO_DLG = DLG('(202) 555-0181 isn’t closed?', 'Checked by Taylor Brooks, Dec 22, 2026', 'Not closed', P('The register flags it again as still open for Sky Martin. The note is deleted. Nothing changes in RingCentral.'), true);
const NOTBOX_DLG = error => DLG('Not a company mailbox?', 'dispatch.desk@example.test', 'Not a mailbox', [error ? ERR(error) : '', P('The register treats it like any other email again, and flags it if nobody here holds it. The note “Front desk, shared by the night team” is deleted. Nothing changes in Google.')].filter(Boolean).join(', '), true);
const SAID = `h('div', { className: 'saved', role: 'status' }, h(U.Icon, { name: 'circle-check' }), '(202) 555-0181: recorded as closed. It is under RingCentral numbers.')`;
const over = (body, dialog) => body.replace(/\)\s*$/, `,\n  h('div', { className: 'dlgover' }, ${dialog}))`);

const CLOSEDROWS = [
      ['(202) 555-0101', ['Riley Stone', 'IT setup'], USE, '', null, null],
      ['(202) 555-0150', ['Nobody', 'Used by Jordan Vale'], BADGE('info', 'Company line'), 'Front desk', 'Not a company line', null],
      ROWS[4],
      ['(202) 555-0177', ['Morgan Fox', 'Left Aug 2 · IT setup'], CLOSED, 'On IT’s finished removal.', null, null],
      ['(202) 555-0181', ['Sky Martin', 'Left Nov 30 · Manager’s record'], CLOSED, 'Checked by Taylor Brooks, Dec 22, 2026 · number released', 'Not closed', null]];
const EMAILS = shell(`${HEADER},
  ${ALERT(2)},
  ${BAR()},
  ${SAID},
  ${TABS('r', [6, 42, 39, 6])},
  h(U.Card, { title: 'RingCentral numbers', description: 'Each with who holds it and where it is recorded.', flush: true },
    ${TABLE('RingCentral numbers', CLOSEDROWS, false)})`);
const SEARCH = shell(`${HEADER},
  ${ALERT(3)},
  ${BAR('bluebird')},
  ${TABS('n', [1, 0, 0, 1])},
  h(U.Card, { title: 'Needs attention', description: 'Still open for someone who left, used with no owner, held by two people, or more sign-ins than seats.', flush: true },
    h('ul', { className: 'regseats', 'aria-label': 'Load boards' },
      h('li', null, ${LINES('Bluebird DAT · 12 of 11 seats used · Over by 1', 'End a seat nobody needs, or change the number of seats.')}, ${ACT('Bluebird DAT', 'Open account', [['Edit number of seats', 'pen-line']])})))`);
const CLEAR = shell(`${HEADER},
  h(U.Alert, { tone: 'success', title: 'Nothing flagged' }, h('div', null, 'Not checked by the register:', ${UNCHECKED})),
  ${BAR()},
  ${TABS('n', [0, 42, 39, 6])},
  h(U.Card, { title: 'Needs attention', description: 'Still open for someone who left, used with no owner, held by two people, or more sign-ins than seats.', flush: true }, h('p', { className: 'small muted regempty', style: { margin: 0 } }, 'Nothing here.'))`);

const CARD = ([value, held, state, why, button, menu]) => `h('li', null, h('span', null, ${state}), h('span', { className: 'big' }, ${T(value)}), ${HELD(held)}, h('span', { className: 'small muted' }, ${T(why)}), ${ACT(value, button, menu)})`;
const STATE = (title, body) => `h('div', null, h('h3', null, ${T(title)}), ${body})`;
const CARDS = (...rows) => `h('ul', { className: 'regcards' }, ${rows.map(CARD).join(', ')})`;
const STATES = shell(`h(U.PageHeader, { title: 'Section 87: other states and refusals', meta: ['A design page'] }),
  h('div', { className: 'dstates' },
    ${STATE('Record as closed: an account the workspace can’t check', CLOSE_EMAIL_DLG)},
    ${STATE('Not a mailbox asks first, and an error shows here', NOTBOX_DLG('The service is taking too long to respond. It may be starting up. Please wait a minute and try again.'))},
    ${STATE('Refused: someone here holds or uses it now', REFUSED('Riley Stone holds this now, so it can’t be recorded as closed.', null))},
    ${STATE('Refused: an open removal lists it', REFUSED('This is on Sky Martin’s open removal. Finish it there.', 'Open removal'))},
    ${STATE('Refused: the row changed while the dialog was open', REFUSED('This changed meanwhile. Check the row again.', null))},
    ${STATE('Not closed asks first', UNDO_DLG)},
    ${STATE('Their open removal doesn’t list it', CARDS(['(202) 555-0182', ['Sky Martin', 'Left Dec 20 · Manager’s record'], LEFT, 'Their open removal doesn’t list it.', 'Record as closed', [['Open removal', 'external-link'], ...LINE]]))},
    ${STATE('Someone here uses it too: no Record as closed', CARDS(['loads.lake@example.test', ['Casey Hart', 'Left Dec 1 · Manager’s record', 'Also used by Riley Stone'], LEFT, 'Riley Stone still uses it. If it is Riley’s now, ask their manager to record it.', 'Record as company mailbox', null]))},
    ${STATE('Held by 2 people, one on an open setup', CARDS(['(202) 555-0164', ['Riley Stone', 'IT setup', 'Alex Kim', 'IT setup, open'], TWO, 'Correct it on Alex Kim’s setup.', 'Open setup', null]))},
    ${STATE('Held by 2 people, both on finished setups: on its own tab, not counted in Needs attention', CARDS(['(202) 555-0165', ['Riley Stone', 'IT setup', 'Jordan Vale', 'IT setup'], TWO, 'IT set up both. It can’t be corrected here yet.', null, null]))},
    ${STATE('Held by 2 people, one on an account at another company', CARDS(['(202) 555-0166', ['Riley Stone', 'IT setup', 'Drew Park', 'At another company'], TWO, 'Ask Drew Park’s manager to correct the account at Lakeside Logistics.', null, null]))},
    ${STATE('An account at another company after Record as closed: opened again on their page', CARDS(['drew.park@lakeside.example.test', ['Drew Park', 'Left Oct 4 · At another company'], CLOSED, 'Recorded as closed by Taylor Brooks, Dec 22, 2026', null, null]))},
    ${STATE('A search that finds nothing on this tab', `h(U.Card, { flush: true }, h('div', { className: 'regempty' }, h('p', { className: 'small', style: { margin: 0 } }, 'Nothing matches “zzzz” here.'), h(U.Button, { size: 'sm', variant: 'outline' }, 'Clear search')))`)},
    ${STATE('For an administrator, names open the person’s page', `h(U.Card, null, h('span', { className: 'who' }, ${LINK('Riley Stone')}, h('span', { className: 'small muted' }, 'IT setup'), ${LINK('Jordan Vale')}, h('span', { className: 'small muted' }, 'Manager’s record')))`)},
    ${STATE('The emergency administrator: links stay, nothing that saves', CARDS(['casey.hart@example.test', ['Casey Hart', 'Left Dec 19 · IT setup'], LEFT, 'On their open removal.', 'Open removal', null]))})`, 'States');

const SHOW = (value, counts) => `h(U.Field, { label: 'Show' }, h(U.Select, { options: [{ value: 'n', label: 'Needs attention (${counts[0]})' }, { value: 'e', label: 'Company emails (${counts[1]})' }, { value: 'r', label: 'RingCentral numbers (${counts[2]})' }, { value: 'b', label: 'Load boards (${counts[3]})' }], value: '${value}' }))`;
const PHONEPAGE = (alert, body) => shell(`h(U.PageHeader, { title: 'Accounts register', description: 'Who holds each company email, RingCentral number and load board seat. Office staff aren’t in it.', actions: h('div', { className: 'phoneacts' }, h(U.Button, { variant: 'outline', block: true }, 'Compared with Google'), h(U.Button, { variant: 'outline', block: true }, 'Compared with RingCentral')) }),
  h(U.Alert, { tone: 'warning', title: '${alert} need attention' }, 'Each row says why, with what to do next.'),
  h(U.Input, { 'aria-label': 'Search email, number, person or load board account', icon: 'search', placeholder: 'Search email, number, person or account' }),
  h(U.Button, { variant: 'outline', block: true }, 'Export CSV'),
  ${body}`);
const PHONE = PHONEPAGE(7, `${SHOW('n', [7, 42, 39, 6])},
  h('ul', { className: 'regcards', 'aria-label': 'Needs attention' },
    ${ROWS.map(CARD).join(',\n    ')},
    h('li', null, h('span', { className: 'big' }, 'Bluebird DAT · Over by 1'), h('span', { className: 'small muted' }, '12 of 11 seats used. End a seat nobody needs, or change the number of seats.'), ${ACT('Bluebird DAT', 'Open account', [['Edit number of seats', 'pen-line']])}),
    h('li', null, h('span', { className: 'big' }, 'Casey Hart’s seat on Lakeside DAT'), h('span', { className: 'small muted' }, 'They left. On their open removal.'), ${ACT('Casey Hart’s seat on Lakeside DAT', 'Open removal', null)})),
  h('div', { className: 'small muted' }, 'Not checked by the register:', ${UNCHECKED})`);
const PHONE_CLOSED = PHONEPAGE(6, `${SAID},
  ${SHOW('r', [6, 42, 39, 6])},
  h('ul', { className: 'regcards', 'aria-label': 'RingCentral numbers' },
    ${CLOSEDROWS.map(CARD).join(',\n    ')})`);

module.exports = [
  page('RegisterAttentionScreen', 1440, 1200, 'Slices 1 and 2 · Needs attention for an IT specialist: each row says why it is flagged and has one button (Open removal, Record as closed or Record as company mailbox); Held by 2 people is new; names are plain text because IT can’t open people’s pages', ATTENTION),
  page('RegisterCloseScreen', 1440, 1200, 'Slice 2 · Record as closed: IT checked in Google or RingCentral; nothing changes there; the compare pages keep showing an account that is still on', over(ATTENTION, CLOSE_DLG)),
  page('RegisterClosedScreen', 1440, 900, 'Slice 2 · RingCentral numbers: a number IT checked shows Closed with who and when, and Not closed takes it back; a line above the tabs says what was just recorded', EMAILS),
  page('RegisterSearchScreen', 1440, 800, 'Slice 1 · Search also finds load boards; a load board match on its own shows without an empty table above it', SEARCH),
  page('RegisterClearScreen', 1440, 760, 'Slice 1 · Nothing flagged says what the register can’t check, instead of saying every account has a holder', CLEAR),
  page('RegisterStatesScreen', 1440, 1900, 'Refusals, Not closed, Not a mailbox, the other kinds of row, administrators and the emergency administrator', STATES),
  page('RegisterPhoneScreen', 390, 2100, 'Phone: a Show list instead of tabs; each flagged account as a card with its reason and one button', PHONE),
  page('RegisterPhoneNumbersScreen', 390, 1900, 'Phone: RingCentral numbers with the same cards, just after Record as closed', PHONE_CLOSED),
];
