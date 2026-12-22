// Section 87 (drawn Dec 22, 2026, for approval; rules sheet docs/workflow/sheets/section-87-register-actions.md): Accounts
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
const MAILBOX = [['Company mailbox', 'mail']], LINE = [['Company line', 'phone']];
// [value, held by lines, state badge, reason, button, menu]
const ROWS = [
  ['casey.hart@example.test', ['Casey Hart', 'Left Dec 19 · IT setup'], LEFT, 'On their open removal.', 'Open removal', MAILBOX],
  ['(202) 555-0181', ['Sky Martin', 'Left Nov 30 · Manager’s record'], LEFT, 'IT’s finished removal didn’t list it.', 'Record as closed', LINE],
  ['drew.park@lakeside.example.test', ['Drew Park', 'Left Oct 4 · At another company'], LEFT, 'IT was never asked to close it.', 'Record as closed', MAILBOX],
  ['loads.blue@example.test', ['Nobody', 'Also used by Riley Stone, Jordan Vale'], OWNER, 'Used by people here, held by nobody.', 'Company mailbox', null],
  ['(202) 555-0163', ['Riley Stone', 'IT setup', 'Jordan Vale', 'Manager’s record'], TWO, 'One of them only uses it, or a record is wrong. Their manager corrects it with Edit on their page.', null, null]];
const kindOf = value => value.startsWith('(') ? 'RingCentral number' : 'Company email';
const HELD = held => `h('span', { className: 'who' }, ${held.map(line => `h('span', { className: ${/^(Left |IT setup|Manager|At another|Also used|Handed)/.test(line) ? "'small muted'" : 'null'} }, ${T(line)})`).join(', ')})`;
const TABLE = (caption, rows, kinds = true) => `h(U.Table, { caption: ${T(caption)}, columns: [{ key: 'v', label: 'Email or number' }, { key: 'h', label: 'Held by' }, { key: 's', label: 'State' }, { key: 'a', label: 'Actions', srOnly: true, align: 'right' }],
      rows: [${rows.map(([value, held, state, why, button, menu]) => `{ v: ${kinds ? LINES(value, kindOf(value)) : T(value)}, h: ${HELD(held)}, s: h('span', { className: 'who' }, ${state}${why ? `, h('span', { className: 'small muted' }, ${T(why)})` : ''}), a: ${ACT(value, button, menu)} }`).join(',\n        ')}] })`;
const HEADER = `h(U.PageHeader, { title: 'Accounts register', description: 'Every company email, RingCentral number and load board seat of dispatchers, supports and updaters, with who holds it. Office staff aren’t in it. Read live from what is recorded.', actions: h('div', { className: 'row' }, h(U.Button, { variant: 'outline' }, 'Compared with Google'), h(U.Button, { variant: 'outline' }, 'Compared with RingCentral')) })`;
const BAR = query => `h('div', { className: 'regbar' }, h(U.Input, { 'aria-label': 'Search email, number, person or load board account', icon: 'search', placeholder: 'Search email, number, person or account'${query ? `, value: ${T(query)}` : ''} }), h(U.Button, { variant: 'outline' }, 'Export CSV'))`;
const TABS = (value, counts) => `h(U.Tabs, { value: '${value}', label: 'Accounts register', items: [{ key: 'n', label: 'Needs attention', count: ${counts[0]} }, { key: 'e', label: 'Company emails', count: ${counts[1]} }, { key: 'r', label: 'RingCentral numbers', count: ${counts[2]} }, { key: 'b', label: 'Load boards', count: ${counts[3]} }] })`;
const ALERT = `h(U.Alert, { tone: 'warning', title: '3 still open for someone who left · 1 with no owner · 1 held by 2 people · 1 load board account uses more sign-ins than it has seats · 1 seat still open for someone who left' }, 'Each row says why, with what to do next.')`;
const SEATS = `h('ul', { className: 'regseats', 'aria-label': 'Load boards' },
      h('li', null, ${LINES('Bluebird DAT · 12 of 11 seats used · Over by 1', 'End a seat nobody needs, or change the number of seats with Edit under Load boards.')}, ${BTN('Open account', 'Bluebird DAT')}),
      h('li', null, ${LINES('Casey Hart left and still holds a seat on Lakeside DAT', 'On their open removal.')}, ${BTN('Open removal', 'Casey Hart’s seat on Lakeside DAT')}))`;
const ATTENTION = shell(`${HEADER},
  ${ALERT},
  ${BAR()},
  ${TABS('n', [7, 42, 39, 6])},
  h(U.Card, { title: 'Needs attention', description: 'Still open for someone who left, used with no owner, held by two people, or more sign-ins than seats.', flush: true },
    ${TABLE('Needs attention', ROWS)},
    ${SEATS})`);

// ── Record as closed, Undo closed, Not a mailbox ───────────────────────────────────────────────────────────────────────────
const DLG = (title, description, action, body, danger) => `h(U.Dialog, { title: ${T(title)}, description: ${T(description)}, actions: [h(U.Button, { key: 'a'${danger ? ", variant: 'outline'" : ''} }, ${T(action)})] },
    h('div', { className: 'stack' }, ${body}))`;
const P = (text, muted) => `h('p', { className: 'small${muted ? ' muted' : ''}', style: { margin: 0 } }, ${T(text)})`;
const ERR = text => `h(U.Alert, { tone: 'danger', title: ${T(text)} })`;
const CLOSE_DLG = error => DLG('Record (202) 555-0181 as closed?', 'RingCentral number · Sky Martin, left Nov 30', 'Record as closed', [error ? ERR(error) : '',
  P('Check in RingCentral first: the user is disabled or deleted, or the number was given to nobody. Nothing changes there from here.'),
  `h(U.DescriptionList, { layout: 'rows', items: [{ label: 'The register', value: 'Shows it as Closed, checked by you, today' }, { label: 'If it is still on', value: 'Compared with RingCentral keeps showing it' }] })`,
  `h(U.Input, { label: 'Note', optional: true, width: 'full', hint: 'For example, where you checked. Never a password.' })`].filter(Boolean).join(', '));
const UNDO_DLG = DLG('Undo closed for (202) 555-0181?', 'Checked by Taylor Brooks, Dec 22, 2026', 'Undo closed', P('The register flags it again as still open for Sky Martin. The note is deleted. Nothing changes in RingCentral.'), true);
const NOTBOX_DLG = error => DLG('Not a company mailbox?', 'dispatch.desk@example.test', 'Not a mailbox', [error ? ERR(error) : '', P('The register treats it like any other email again, and flags it if nobody here holds it. The note “Front desk, shared by the night team” is deleted. Nothing changes in Google.')].filter(Boolean).join(', '), true);
const over = (body, dialog) => body.replace(/\)\s*$/, `,\n  h('div', { className: 'dlgover' }, ${dialog}))`);

const EMAILS = shell(`${HEADER},
  ${BAR()},
  ${TABS('r', [6, 42, 39, 6])},
  h(U.Card, { title: 'RingCentral numbers', description: 'Each with who holds it and where it is recorded.', flush: true },
    ${TABLE('RingCentral numbers', [
      ['(202) 555-0101', ['Riley Stone', 'IT setup'], USE, '', null, null],
      ['(202) 555-0150', ['Nobody', 'Also used by Jordan Vale'], BADGE('info', 'Company line'), 'Front desk', 'Not a company line', null],
      ['(202) 555-0163', ['Riley Stone', 'IT setup', 'Jordan Vale', 'Manager’s record'], TWO, 'One of them only uses it, or a record is wrong. Their manager corrects it with Edit on their page.', null, null],
      ['(202) 555-0177', ['Morgan Fox', 'Left Aug 2 · IT setup'], CLOSED, 'On IT’s finished removal.', null, null],
      ['(202) 555-0181', ['Sky Martin', 'Left Nov 30 · Manager’s record'], CLOSED, 'Checked by Taylor Brooks, Dec 22, 2026 · number given back to RingCentral', null, [['Undo closed', 'undo-2']]]], false)})`);
const SEARCH = shell(`${HEADER},
  ${ALERT},
  ${BAR('lakeside')},
  ${TABS('b', [2, 5, 0, 1])},
  h(U.Card, { title: 'Load board accounts', description: 'People sharing one sign-in count as one seat. A DAT account has a fixed number of seats. Truckstop bills per seat, so it has no fixed number.', flush: true },
    h(U.Table, { caption: 'Load board accounts', columns: [{ key: 'a', label: 'Account' }, { key: 'u', label: 'Seats used' }, { key: 'x', label: 'Edit', srOnly: true }, { key: 'w', label: 'Who', hideBelow: 'md' }],
      rows: [{ a: h('span', { className: 'who' }, h('a', { href: '#', className: 'acclink' }, 'Lakeside DAT'), h('span', { className: 'small muted' }, 'DAT · Lakeside Logistics')), u: h('span', { className: 'row' }, '7 of 7', h(U.Badge, { tone: 'neutral' }, 'Full')), x: ${BTN('Edit', 'the number of seats for Lakeside DAT', 'ghost')},
        w: ${LINES('Casey Hart (left)', 'casey.hart@example.test')} }] }))`);
const CLEAR = shell(`${HEADER},
  h(U.Alert, { tone: 'success', title: 'Nothing flagged' }, h('div', null, 'Not checked by the register:', h('ul', { className: 'plain' }, h('li', null, '1 DAT account has no number of seats recorded: Cedar DAT'), h('li', null, '2 sign-ins are on “DAT account not recorded”')))),
  ${BAR()},
  ${TABS('n', [0, 42, 39, 6])},
  h(U.Card, { title: 'Needs attention', description: 'Still open for someone who left, used with no owner, held by two people, or more sign-ins than seats.', flush: true }, h('p', { className: 'small muted regempty', style: { margin: 0 } }, 'Nothing here.'))`);

const CARD = ([value, held, state, why, button, menu]) => `h('li', null, h('span', null, ${state}), h('span', { className: 'big' }, ${T(value)}), ${HELD(held)}, h('span', { className: 'small muted' }, ${T(why)}), ${ACT(value, button, menu)})`;
const STATE = (title, body) => `h('div', null, h('h3', null, ${T(title)}), ${body})`;
const STATES = shell(`h(U.PageHeader, { title: 'Section 87: other states and refusals', meta: ['A design page'] }),
  h('div', { className: 'dstates' },
    ${STATE('Someone here holds or uses it now', CLOSE_DLG('Riley Stone holds or uses this now, so it can’t be recorded as closed.'))},
    ${STATE('Their removal was opened meanwhile and lists it', CLOSE_DLG('This is on Sky Martin’s open removal. Close it there.'))},
    ${STATE('Undo closed asks first', UNDO_DLG)},
    ${STATE('Not a mailbox asks first, and an error shows here', NOTBOX_DLG('The workspace took too long to answer. Try again.'))},
    ${STATE('Still open, but someone here uses it too: no Record as closed', `h('ul', { className: 'regcards' }, ${CARD(['loads.lake@example.test', ['Casey Hart', 'Left Dec 1 · Manager’s record', 'Also used by Riley Stone'], LEFT, 'Riley Stone still uses it.', 'Company mailbox', null])})`)},
    ${STATE('A search that finds nothing on this tab', `h(U.Card, { flush: true }, h('div', { className: 'regempty' }, h('p', { className: 'small', style: { margin: 0 } }, 'Nothing matches “zzzz” here.'), h(U.Button, { size: 'sm', variant: 'outline' }, 'Clear search')))`)},
    ${STATE('For an administrator, names open the person’s page', `h(U.Card, null, h('span', { className: 'who' }, h('a', { href: '#', className: 'acclink' }, 'Riley Stone'), h('span', { className: 'small muted' }, 'IT setup'), h('a', { href: '#', className: 'acclink' }, 'Jordan Vale'), h('span', { className: 'small muted' }, 'Manager’s record')))`)},
    ${STATE('The emergency administrator: the same rows, no buttons', `h('ul', { className: 'regcards' }, ${CARD(['casey.hart@example.test', ['Casey Hart', 'Left Dec 19 · IT setup'], LEFT, 'On their open removal.', null, null])})`)})`, 'States');

const PHONE = shell(`h(U.PageHeader, { title: 'Accounts register', description: 'Who holds every company email, number and load board seat.', actions: h('div', { className: 'stack-sm' }, h(U.Button, { variant: 'outline', block: true }, 'Compared with Google'), h(U.Button, { variant: 'outline', block: true }, 'Compared with RingCentral')) }),
  h(U.Alert, { tone: 'warning', title: '7 need attention' }, 'Each row says why, with what to do next.'),
  h(U.Input, { 'aria-label': 'Search email, number, person or load board account', icon: 'search', placeholder: 'Search email, number or person' }),
  ${TABS('n', [7, 42, 39, 6])},
  h('ul', { className: 'regcards', 'aria-label': 'Needs attention' },
    ${ROWS.map(CARD).join(',\n    ')},
    h('li', null, h('span', { className: 'big' }, 'Bluebird DAT · Over by 1'), h('span', { className: 'small muted' }, '12 of 11 seats used. End a seat nobody needs, or change the number of seats with Edit under Load boards.'), ${ACT('Bluebird DAT', 'Open account', null)}),
    h('li', null, h('span', { className: 'big' }, 'Casey Hart’s seat on Lakeside DAT'), h('span', { className: 'small muted' }, 'They left. On their open removal.'), ${ACT('Casey Hart’s seat on Lakeside DAT', 'Open removal', null)}))`);

module.exports = [
  page('RegisterAttentionScreen', 1440, 1200, 'Slices 1 and 2 · Needs attention for an IT specialist: each row says why it is flagged and has one button (Open removal, Record as closed or Company mailbox); Held by 2 people is new; names are plain text because IT can’t open people’s pages', ATTENTION),
  page('RegisterCloseScreen', 1440, 1200, 'Slice 2 · Record as closed: IT checked in Google or RingCentral; nothing changes there; the compare pages keep showing an account that is still on', over(ATTENTION, CLOSE_DLG())),
  page('RegisterClosedScreen', 1440, 900, 'Slice 2 · RingCentral numbers: a number IT checked shows Closed with who and when, and Undo closed in its menu; a company line asks before Not a company line', EMAILS),
  page('RegisterSearchScreen', 1440, 800, 'Slice 1 · Search also finds load boards, and every tab counts what it finds', SEARCH),
  page('RegisterClearScreen', 1440, 760, 'Slice 1 · Nothing flagged says what the register can’t check, instead of saying every account has a holder', CLEAR),
  page('RegisterStatesScreen', 1440, 1900, 'Refusals, Undo closed, Not a mailbox, a search with no match, administrators and the emergency administrator', STATES),
  page('RegisterPhoneScreen', 390, 1900, 'Phone: each flagged account as a card with its reason and one button', PHONE),
];
