// Section 86 (drawn Dec 21, 2026, revised after its design review and the user’s word the same day, for approval; rules sheet
// docs/workflow/sheets/section-86-paid-seats.md): Paid seats follow the seats. DAT is a fixed pool of paid seats: ending a seat
// frees one and adding uses one, and only adding with none free asks whether IT bought one. Truckstop bills per seat through a
// request each time: a reminder only. Built pages keep their words; only the paid block is added. Fictional people only.
const p95 = require('./pages95.cjs');
const find = (list, name) => { const p = list.find(x => x.name === name); if (!p) throw new Error('No screen ' + name); return p; };
const base = find(p95, 'SeatsRemovalStepScreen');
const G = 'Paid seats follow the seats';
const EXTRA = '.paidq{display:grid;gap:var(--space-3);padding:var(--space-4);border:1px solid var(--border);border-radius:var(--radius-md);background:var(--muted)}'
  + '.paidq__h{display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:var(--space-2)}.paidq__h b{font:600 14px/20px var(--font-sans)}'
  + '.paidq__n{font:400 13px/20px var(--font-sans);color:var(--muted-foreground)}.paidq__line{margin:0;font:400 13px/20px var(--font-sans);color:var(--foreground)}'
  + '.paidq--error{border-color:var(--destructive)}.nums{display:flex;flex-wrap:wrap;align-items:center;gap:var(--space-2)}'
  + '.who{display:grid;gap:2px}.who span{display:block}.acclink{color:var(--foreground);text-decoration:underline;text-underline-offset:3px}'
  + '.paidlist{list-style:none;margin:0;padding:0}.paidlist li{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:var(--space-1) var(--space-4);padding:var(--space-3) 0;border-top:1px solid var(--border)}.paidlist li:first-child{border-top:0}'
  + '.paidlist b{font:600 14px/20px var(--font-sans)}.paidlist .when{font:400 13px/20px var(--font-sans);color:var(--muted-foreground);white-space:nowrap}';
const page = (name, width, height, subtitle, body) => ({ name, group: G, width, height, subtitle, body, style: base.style + EXTRA, pre: base.pre });
const esc = text => text.replace(/'/g, '’');
const T = text => `'${esc(text)}'`;
const crumbs = (...labels) => `[${labels.map(label => `{ label: '${label}' }`).join(', ')}]`;
const shell = (active, crumb, body) => `h(Shell, { active: '${active}', sections: ADM_NAV, user: BEKA, crumbs: ${crumb} },
  ${body})`;
const BADGE = (tone, label, dot = true) => `h(U.Badge, { tone: '${tone}'${dot ? ', dot: true' : ''} }, '${esc(label)}')`;
const withDialog = (body, dialog) => { if (!/\)\s*$/.test(body)) throw new Error('No closing'); return body.replace(/\)\s*$/, `,
  h('div', { className: 'dlgover' }, ${dialog}))`); };

// One way to write the numbers everywhere: "7 of 7 paid seats used · Full" (· 2 free · Over by 1).
const NUMS = (used, paid) => `${used} of ${paid} paid seats used · ${used > paid ? `Over by ${used - paid}` : used === paid ? 'Full' : `${paid - used} free`}`;
// The paid block: the account and its numbers, then a question (two cards, neither chosen) or one line.
let qid = 0;
const PAIDQ = q => { const id = `pq-${++qid}`; return `h('div', { className: 'paidq${q.error ? ' paidq--error' : ''}', role: 'group', 'aria-labelledby': '${id}' },
      h('div', { className: 'paidq__h' }, h('b', { id: '${id}' }, 'Paid seats · ${esc(q.account)}'), h('span', { className: 'paidq__n' }, '${esc(q.nums)}')),
      ${q.ask ? `h(U.RadioGroup, { label: '${esc(q.ask)}', cards: true, options: [
        { value: 'yes', label: '${esc(q.yes[0])}', description: '${esc(q.yes[1])}' },
        { value: 'no', label: '${esc(q.no[0])}', description: '${esc(q.no[1])}' }] })${q.error ? `,
      h('p', { className: 'uo-error', id: '${id}-error' }, h(U.Icon, { name: 'circle-alert', size: 'sm' }), '${esc(q.error)}')` : ''}` : `h('p', { className: 'paidq__line' }, ${q.line})`})`; };
// DAT is a fixed pool of seats (the user, Dec 21): ending a seat frees one, adding uses one; only adding with none free asks.
const FREES_LINE = (account, used, paid) => PAIDQ({ account, nums: NUMS(used, paid), line: T(`Frees a seat: ${account} will have ${paid - used + 1} free.`) });
const FREE_LINE = (account, used, paid) => PAIDQ({ account, nums: NUMS(used, paid), line: T(`Uses 1 of the ${paid - used} free seats. Nothing to buy.`) });
const OVER_LINE = (account, used, paid) => PAIDQ({ account, nums: NUMS(used, paid), line: T(used - 1 > paid ? `Frees a seat: ${account} will still be Over by ${used - 1 - paid}.` : `Frees a seat: ${account} will be Full.`) });
const BUY_Q = (account, used, paid, who, extra = {}) => PAIDQ({ account, nums: NUMS(used, paid), ask: `${account} has no free seat. In DAT, did you buy another seat for ${who}?`, ...extra,
  yes: ['Yes, bought one', `Paid seats go from ${paid} to ${paid + 1}.`], no: ['No, not bought', `Paid stays ${paid}. The register shows Over by 1 until a seat is freed or paid seats are changed there with Edit.`] });
// Truckstop bills per user, through a request to Truckstop each time (the user, Dec 21): no paid number, a reminder only.
const TS = (account, used, add) => PAIDQ({ account, nums: `${used} used · billed per seat`, line: T(add ? `Truckstop bills per seat: ask Truckstop to add this user.` : `Truckstop bills per seat: ask Truckstop to remove this user.`) });

// ── Slice 1: the register and the account's paid seat changes ─────────────────────────────────────────────────────────────────
const WHO = people => `h('span', { className: 'who' }, ${people.map(([name, email, note]) => (email ? `h('span', null, '${esc(name)}', h('span', { className: 'small muted' }, ' · ${esc(email)}${note ? ` · ${esc(note)}` : ''}'))` : `h('span', { className: 'small muted' }, '${esc(name)}')`)).join(', ')})`;
const ROW = (name, meta, used, paid, people, kind) => `{ a: h('span', { className: 'who' }, h('a', { href: '#', className: 'acclink' }, '${esc(name)}'), h('span', { className: 'small muted' }, '${esc(meta)}')),
          u: ${kind === 'placeholder' ? `h('span', { className: 'small muted' }, '${used} used · Not a real account')` : kind === 'perSeat' ? `h('span', { className: 'nums' }, '${used} used', ${BADGE('neutral', 'Billed per seat', false)})` : paid === null ? `h('span', { className: 'nums' }, '${used} used', ${BADGE('neutral', 'Paid not recorded', false)})` : `h('span', { className: 'nums' }, '${used} of ${paid}', ${used > paid ? BADGE('danger', `Over by ${used - paid}`) : used === paid ? BADGE('neutral', 'Full', false) : BADGE('info', `${paid - used} free`, false)})`},
          x: ${kind ? 'null' : `h(U.Button, { size: 'sm', variant: 'ghost', 'aria-label': 'Edit paid seats for ${esc(name)}' }, 'Edit')`}, w: ${WHO(people)} }`;
const REGISTER = shell('register', crumbs('IT', 'Accounts register'), `h(U.PageHeader, { title: 'Accounts register', description: 'Every company email, RingCentral number and load board seat, with who holds it. Read live from what is recorded.', actions: h(U.Button, { variant: 'outline' }, 'Compared with Google') }),
  h(U.Alert, { tone: 'warning', title: '1 load board account uses more sign-ins than paid' }, 'Close what nobody needs from the person’s page, or record a shared desk address as a company mailbox.'),
  h(U.Tabs, { value: 'b', label: 'Accounts register', items: [{ key: 'n', label: 'Needs attention', count: 1 }, { key: 'e', label: 'Company emails', count: 41 }, { key: 'r', label: 'RingCentral numbers', count: 38 }, { key: 'b', label: 'Load boards', count: 6 }] }),
  h(U.Card, { title: 'Load board accounts', description: 'Used is counted by sign-in: people sharing one sign-in count once. DAT accounts have a fixed number of paid seats, from the invoice; change it with Edit when you buy or cancel seats. Truckstop bills per seat. Never prices.', flush: true },
    h(U.Table, { caption: 'Load board accounts', columns: [{ key: 'a', label: 'Account' }, { key: 'u', label: 'Used of paid' }, { key: 'x', label: 'Paid seats', srOnly: true }, { key: 'w', label: 'Who', hideBelow: 'md' }],
      rows: [
        ${ROW('Bluebird DAT', 'DAT · Bluebird Logistics', 12, 11, [['Quinn Foster', 'quinn.foster@example.test'], ['…and 11 more', '']])},
        ${ROW('Northwind DAT', 'DAT · Northwind Freight', 9, 11, [['Dana Reed', 'dana.reed@example.test'], ['…and 8 more', '']])},
        ${ROW('Lakeside DAT', 'DAT · Lakeside Logistics', 7, 7, [['Casey Hart (left)', 'casey.hart@example.test'], ['Riley Stone', 'riley.stone@example.test'], ['…and 5 more', '']])},
        ${ROW('Cedar DAT', 'DAT · Cedar Line Carriers', 3, null, [['Avery Fox', 'avery.fox@example.test'], ['…and 2 more', '']])},
        ${ROW('Northwind Truckstop', 'Truckstop · Northwind Freight', 11, null, [['Jordan Vale', 'loads.blue@example.test'], ['Sam Ortiz', 'loads.blue@example.test'], ['Pat Lowe', 'pat.lowe@example.test', 'suspended'], ['…and 9 more', '']], 'perSeat')},
        ${ROW('DAT account not recorded', 'DAT · older sign-ins', 2, null, [['Sky Martin', 'sky.dat@example.test'], ['Lee Park', 'lee.dat@example.test']], 'placeholder')}] }))`);
const HISTORY = shell('lists', crumbs('Admin', 'Lists', 'Load board accounts', 'Lakeside DAT'), `h(U.PageHeader, { title: 'Lakeside DAT', description: 'DAT · Under Lakeside Logistics · 6 people', actions: h(U.Button, { icon: 'plus' }, 'Add seat') }),
  h(U.Card, { flush: true },
    h(U.Tabs, { value: 'h', label: 'Seats', items: [{ key: 'u', label: 'Using it', count: 6 }, { key: 'h', label: 'History', count: 2 }] }),
    h(U.Table, { caption: 'Earlier seats on Lakeside DAT', columns: [{ key: 'p', label: 'Person' }, { key: 'e', label: 'Sign-in email' }, { key: 'd', label: 'Dates', hideBelow: 'lg' }, { key: 's', label: 'Status' }],
      rows: [{ p: h(U.Person, { name: 'Casey Hart', secondary: 'Dispatcher' }), e: 'casey.hart@example.test', d: 'Mar 2 – Dec 21, 2026', s: h('span', { className: 'who' }, ${BADGE('neutral', 'Ended')}, h('span', { className: 'small muted' }, 'Ended when they left')) },
        { p: h(U.Person, { name: 'Morgan Ellis', secondary: 'Support' }), e: 'morgan.ellis@example.test', d: 'Jan 5 – Jun 30, 2026', s: h('span', { className: 'who' }, ${BADGE('neutral', 'Ended')}, h('span', { className: 'small muted' }, 'Moved to another account')) }] })),
  h(U.Card, { title: 'Paid seats', description: 'Now 7 paid. Each change, newest first.' },
    h('ul', { className: 'paidlist' },
      h('li', null, h('span', { className: 'who' }, h('b', null, 'Paid seats 6 → 7'), h('span', { className: 'small muted' }, 'Morgan Ellis · bought in DAT when recording Jordan Vale’s seat as added')), h('span', { className: 'when' }, 'Dec 21, 2026, 5:10 PM')),
      h('li', null, h('span', { className: 'who' }, h('b', null, 'Paid seats 7 → 6'), h('span', { className: 'small muted' }, 'Bekten Orunbaev · edited in the Accounts register')), h('span', { className: 'when' }, 'Oct 6, 2026, 9:14 AM')),
      h('li', null, h('span', { className: 'who' }, h('b', null, 'Paid seats set to 7'), h('span', { className: 'small muted' }, 'Bekten Orunbaev · edited in the Accounts register')), h('span', { className: 'when' }, 'Sep 30, 2026, 11:02 AM'))))`);

// ── Slice 2: IT's daily places: a removal's Record ended in DAT, and IT tasks › Load board seat ───────────────────────────────
const REMOVAL_OPEN = base.body;
const END_DLG = q => `h(U.Dialog, { title: 'Record Casey Hart’s seat as ended in DAT?', description: 'Lakeside DAT · casey.hart@example.test', actions: [h(U.Button, { key: 'a' }, 'Record ended in DAT')] },
    h('div', { className: 'stack' },
      h('p', { className: 'small', style: { margin: 0 } }, 'Do this in DAT first: remove the user, or the sign-in, from Lakeside DAT. Nobody staying uses this sign-in.'),
      h(U.DescriptionList, { layout: 'rows', items: [{ label: 'The seat', value: 'Ends now. Their page shows it as Ended when they left.' }, { label: 'Recorded', value: 'Ended in DAT, by you, now' }, { label: 'In DAT', value: 'Nothing changes from here' }] }),
      ${q},
      h('p', { className: 'small muted', style: { margin: 0 } }, 'This can’t be undone here.')))`;
// The built request page (section 48 as built: Can’t do it, Nobody else.), with one Paid seats row added to its list.
const REQUEST = r => shell('it', crumbs('IT tasks', r.person), `h(U.PageHeader, { title: '${r.person}', badge: ${BADGE('info', 'Waiting')}, meta: ['Asked Dec 21, 2026 by Avery Quinn', '${r.meta}'] }),
  h('div', { className: 'two' },
    h(U.Card, { title: '${r.card}' }, h('div', { className: 'stack' },
      h(U.DescriptionList, { layout: 'rows', items: [${r.items.map(([label, value]) => `{ label: '${esc(label)}', value: ${value.startsWith('h(') ? value : `'${esc(value)}'`} }`).join(', ')}] }),
      h('div', { className: 'row' }, h(U.Button, null, '${r.verb}'), h(U.Button, { variant: 'outline' }, 'Can’t do it')),
      h('p', { className: 'small muted', style: { margin: 0 } }, '${r.verb} records it on their Load boards card and tells whoever asked. Never store a password.'))),
    h(U.Card, { title: 'Who else uses this sign-in' }, h('p', { className: 'small' }, 'Nobody else.')))`);
const PAIDROW = (used, paid, note) => `h('span', { className: 'who' }, h('span', null, '${esc(NUMS(used, paid))}'), h('span', { className: 'small muted' }, '${esc(note)}'))`;
const PROFILE = shell('dispatchers', crumbs('Dispatch', 'Dispatchers', 'Riley Stone'), `h(U.PageHeader, { title: 'Riley Stone', avatar: h(U.Avatar, { name: 'Riley Stone', size: 'lg' }), badge: ${BADGE('success', 'Active')}, meta: ['Lakeside Logistics since Oct 6, 2026', 'Blue team', 'Dispatcher'] }),
  h(U.Card, { title: 'Load boards', description: 'Which DAT and Truckstop accounts they use.', flush: true, actions: h(U.Button, { size: 'sm', variant: 'outline', icon: 'plus' }, 'Add seat') },
    h(U.Table, { caption: 'Load board seats', columns: [{ key: 'a', label: 'Account and sign-in' }, { key: 's', label: 'Status' }, { key: 'd', label: 'Since', nowrap: true }, { key: 'x', label: 'Actions', srOnly: true, align: 'right' }],
      rows: [{ a: h('span', { className: 'who' }, h('b', null, 'Lakeside DAT'), h('span', { className: 'small muted' }, 'DAT · Lakeside Logistics · riley.stone@example.test')), s: ${BADGE('success', 'Active')}, d: 'Oct 6, 2026',
        x: h(U.DropdownMenu, { triggerIcon: 'ellipsis', label: 'Seat actions for Lakeside DAT', align: 'end', items: [{ label: 'Change the sign-in email', icon: 'pen-line' }, { label: 'Suspend', icon: 'pause' }, { label: 'Move to another account', icon: 'route' }, { separator: true }, { label: 'End seat', icon: 'ban' }] }) }] }))`);
const REQ_ADD_FULL = REQUEST({ person: 'Jordan Vale', meta: 'Dispatcher · Lakeside Logistics', card: 'Add this seat', verb: 'Seat added',
  items: [['Account', 'Lakeside DAT'], ['Provider', 'DAT'], ['MC', 'Lakeside Logistics'], ['Sign-in email', 'jordan.vale@example.test'], ['Paid seats', PAIDROW(7, 7, 'No free seat. Seat added asks whether you bought one.')]] });
const REQ_ADD_FREE = REQUEST({ person: 'Dana Reed', meta: 'Dispatcher · Northwind Freight', card: 'Add this seat', verb: 'Seat added',
  items: [['Account', 'Northwind DAT'], ['Provider', 'DAT'], ['MC', 'Northwind Freight'], ['Sign-in email', 'dana.reed@example.test'], ['Paid seats', PAIDROW(9, 11, 'Uses 1 of the 2 free seats.')]] });
const TSROW = add => `h('span', { className: 'who' }, h('span', null, 'Billed per seat'), h('span', { className: 'small muted' }, '${add ? 'Ask Truckstop to add this user.' : 'Ask Truckstop to remove this user.'}'))`;
const REQ_END_TS = REQUEST({ person: 'Pat Lowe', meta: 'Support · Northwind Freight', card: 'End this seat', verb: 'Seat ended',
  items: [['Seat now', 'Northwind Truckstop · Truckstop'], ['Sign-in email', 'pat.lowe@example.test'], ['Paid seats', TSROW(false)]] });
const REQ_MOVE = REQUEST({ person: 'Riley Stone', meta: 'Dispatcher · Lakeside Logistics', card: 'Move this seat', verb: 'Seat moved',
  items: [['Seat now', 'Lakeside DAT · DAT'], ['Move to', 'Northwind DAT'], ['Provider', 'DAT'], ['MC', 'Northwind Freight'], ['Sign-in email', 'riley.stone@example.test'],
    ['Paid seats', `h('span', { className: 'who' }, h('span', null, 'Frees a seat: Lakeside DAT will have 1 free.'), h('span', null, 'Uses 1 of the 2 free seats on Northwind DAT. Nothing to buy.'))`]] });
const CONFIRM = (title, description, verb, blocks) => `h(U.Dialog, { title: '${esc(title)}', description: '${esc(description)}', actions: [h(U.Button, { key: 'a' }, '${verb}')] },
    h('div', { className: 'stack' }, ${blocks.join(', ')}))`;
const ADD_DLG = (extra) => CONFIRM('Seat added: Jordan Vale’s Lakeside DAT?', 'Sign-in jordan.vale@example.test.', 'Seat added', [`h('p', { className: 'small', style: { margin: 0 } }, 'Add the user in DAT first.')`, BUY_Q('Lakeside DAT', 7, 7, 'Jordan Vale', extra)]);

// ── Slice 3: the administrator's Add, Move and End seat, and setup's Update ─────────────────────────────────────────────────
const MOVE_DLG = `h(U.Dialog, { title: 'Move to another account: Riley Stone’s Lakeside DAT', description: 'Sign-in riley.stone@example.test.', actions: [h(U.Button, { key: 'a' }, 'Move seat')] },
    h('div', { className: 'stack' },
      h(U.Select, { label: 'New account', value: 'nw', width: 'full', options: [{ value: 'nw', label: 'Northwind DAT · DAT · Northwind Freight' }] }),
      h(U.Select, { label: 'Sign-in email on the new account', value: 'r', width: 'full', options: [{ value: 'r', label: 'riley.stone@example.test' }] }),
      h(U.Input, { label: 'From', type: 'date', value: '2026-12-21', width: 'sm' }),
      ${FREES_LINE('Lakeside DAT', 7, 7)},
      ${FREE_LINE('Northwind DAT', 9, 11)}))`;
const END_SEAT_DLG = `h(U.Dialog, { tone: 'danger', title: 'End the seat: Riley Stone’s Northwind Truckstop', description: 'Sign-in riley.stone@example.test.', actions: [h(U.Button, { key: 'a', variant: 'destructive' }, 'End seat')] },
    h('div', { className: 'stack' },
      h('p', { className: 'small', style: { margin: 0 } }, 'They no longer use this account. The seat stays in its history.'),
      h(U.Input, { label: 'From', type: 'date', value: '2026-12-21', width: 'sm' }),
      ${TS('Northwind Truckstop', 11, false)}))`;
const ADD_SEAT_DLG = `h(U.Dialog, { title: 'Add a load board seat', description: 'Riley Stone. Nobody is messaged.', actions: [h(U.Button, { key: 'a' }, 'Add seat')] },
    h('div', { className: 'stack' },
      h(U.Select, { label: 'Load board account', value: 'lk', width: 'full', options: [{ value: 'lk', label: 'Lakeside DAT · DAT · Lakeside Logistics' }] }),
      h(U.RadioGroup, { label: 'Sign-in email', value: 'c', options: [{ value: 'c', label: 'riley.stone@example.test', description: 'Company email' }, { value: 'o', label: 'Another email' }] }),
      h('p', { className: 'small muted', style: { margin: 0 } }, 'The email only. Never a password, here or in notes. Sharing a sign-in is allowed and shown.'),
      h(U.Input, { label: 'Started on', type: 'date', value: '2026-12-21', width: 'sm' }),
      ${BUY_Q('Lakeside DAT', 7, 7, 'Riley Stone')}))`;
const SETUP_DLG = `h(U.Dialog, { title: 'Approved business software', description: 'Alex Kim · setup', actions: [h(U.Button, { key: 'a' }, 'Save')] },
    h('div', { className: 'stack' },
      h(U.Select, { label: 'Status', value: 'i', width: 'full', options: [{ value: 'i', label: 'In progress' }] }),
      h('fieldset', { className: 'uo-fieldset', style: { border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', padding: 'var(--space-4)' } }, h('legend', { className: 'uo-label' }, 'Load board seats'),
        h('div', { className: 'stack' },
          h(U.Select, { label: 'Account', value: 'lk', width: 'full', options: [{ value: 'lk', label: 'Lakeside DAT · DAT · Lakeside Logistics' }] }),
          h(U.Input, { label: 'Sign-in email', value: 'alex.kim@example.test', width: 'full' }),
          ${BUY_Q('Lakeside DAT', 7, 7, 'Alex Kim')},
          h(U.Select, { label: 'Account', value: 'nt', width: 'full', options: [{ value: 'nt', label: 'Northwind Truckstop · Truckstop · Northwind Freight' }] }),
          h(U.Input, { label: 'Sign-in email', value: 'alex.kim@example.test', width: 'full' }),
          ${TS('Northwind Truckstop', 11, true)})),
      h(U.Textarea, { label: 'Notes', value: 'TMS and Samsara.', rows: 2, hint: 'List the apps. Never a password or other credential.' })))`;

// ── States, refusals and the phone ──────────────────────────────────────────────────────────────────────────────────────────
const STATE = (title, body) => `h('div', null, h('h3', null, '${esc(title)}'), ${body})`;
const NOTHING = text => `h('p', { className: 'small muted', style: { margin: 0 } }, '${esc(text)}')`;
const STATES = shell('it', crumbs('IT'), `h(U.PageHeader, { title: 'Paid seats: what each save shows', meta: ['Section 86 states'] }),
  h('div', { className: 'states' },
    ${STATE('DAT, adding when none is free: the only question', BUY_Q('Lakeside DAT', 7, 7, 'Jordan Vale'))},
    ${STATE('DAT, adding when a seat is free: one line', FREE_LINE('Northwind DAT', 9, 11))},
    ${STATE('DAT, ending a seat: one line, the seat goes back to the pool', FREES_LINE('Lakeside DAT', 7, 7))},
    ${STATE('DAT, ending a seat on an account that is over: one line', OVER_LINE('Bluebird DAT', 12, 11))},
    ${STATE('DAT, paid seats not recorded: one line', PAIDQ({ account: 'Cedar DAT', nums: 'Paid not recorded', line: T('Record paid seats from the invoice in the Accounts register to see free seats here.') }))},
    ${STATE('Truckstop, adding or ending: a reminder, nothing recorded', TS('Northwind Truckstop', 11, true))},
    ${STATE('A sign-in already in use on the account (added, or ended for one of the people sharing it): one line', PAIDQ({ account: 'Lakeside DAT', nums: NUMS(7, 7), line: T('loads.lake@example.test is still in use on Lakeside DAT. No seat changes.') }))},
    ${STATE('No block at all', NOTHING('“DAT account not recorded” and “Truckstop account not recorded”; suspending or resuming (a suspended seat still counts, default, confirm); recording a seat on a removal that had already ended with this leaving; seats ended when a removal finishes.'))},
    ${STATE('Unanswered: the dialog checks before sending, and focus moves to the first answer', BUY_Q('Lakeside DAT', 7, 7, 'Jordan Vale', { error: 'Choose whether you bought a seat in DAT.' }))})`);
const REFUSED_DLG = `h(U.Dialog, { title: 'Seat added: Dana Reed’s Northwind DAT?', description: 'Sign-in dana.reed@example.test.', actions: [h(U.Button, { key: 'a' }, 'Seat added')] },
    h('div', { className: 'stack' },
      h('div', { role: 'alert' }, h(U.Alert, { tone: 'danger', title: 'Nothing was saved' }, 'Northwind DAT changed while this was open: its last free seat was taken, so it now has 11 of 11 paid seats used.')),
      ${BUY_Q('Northwind DAT', 11, 11, 'Dana Reed')}))`;
const REFUSALS = shell('it', crumbs('IT tasks', 'Dana Reed'), `h(U.PageHeader, { title: 'Paid seats: refused', meta: ['Seat added was pressed on a card that said a seat was free'] }),
  h(U.Card, { title: 'Refused, and what it says' }, h(U.DescriptionList, { layout: 'rows', items: [
    ${[['The buy question applies now and the save had no answer (409 PAID_SEAT_CHANGED)', 'Northwind DAT changed while this was open: its last free seat was taken, so it now has 11 of 11 paid seats used. The confirmation opens with the question, focus on its first answer. Nothing was saved.'],
      ['Any other out-of-date number', 'Not refused: the seat is saved and the page shows the fresh numbers. A one-click Seat ended or Seat moved is never refused for this.'],
      ['No answer while the question shows (400, backstop)', 'Choose whether you bought a seat in DAT. The dialog checks first, so this is rare.'],
      ['Paid would go above 1,000 (400)', 'Paid seats must be between 0 and 1,000. Correct them in the Accounts register.'],
      ['Edit on a Truckstop account (400)', 'Truckstop bills per seat: there are no paid seats to record.'],
      ['Anything the seat change refuses today', 'The same words as now (sections 33, 48 and 84). An answer never lets a refused change through.'],
      ['An older page sends no answer', 'Not refused: the seat is saved as today and paid stays as it is.']].map(([a, b]) => `{ label: '${esc(a)}', value: '${esc(b)}' }`).join(',\n    ')}] }))`);
const PHONE = `h('div', { className: 'dlgbg' }, ${ADD_DLG()})`;

module.exports = [
  page('PaidSeatsRegisterScreen', 1440, 1150, 'Slice 1 · Accounts register › Load boards: DAT shows used of paid with Full, free or Over by 1 (Needs attention); Truckstop shows Billed per seat; the account name opens it in Lists; Who as built', REGISTER),
  page('PaidSeatsHistoryScreen', 1440, 980, 'Slice 1 · Lists › a DAT account: History stays the table of earlier seats; a Paid seats card below it, for IT and administrators only, lists each change with before and after, who and why (default, confirm)', HISTORY),
  page('PaidSeatsRemovalEndScreen', 1440, 1250, 'Slice 2 · Removal › Record ended in DAT: one line, the seat goes back to Lakeside DAT’s pool; nothing asked', withDialog(REMOVAL_OPEN, END_DLG(FREES_LINE('Lakeside DAT', 7, 7)))),
  page('PaidSeatsRequestAddScreen', 1440, 900, 'Slice 2 · IT tasks › Add this seat on a full DAT account: Seat added asks whether you bought one (the only question)', withDialog(REQ_ADD_FULL, ADD_DLG())),
  page('PaidSeatsRequestFreeScreen', 1440, 760, 'Slice 2 · IT tasks › Add this seat with a free DAT seat: the Paid seats row says so and Seat added saves in one click', REQ_ADD_FREE),
  page('PaidSeatsRequestMoveScreen', 1440, 800, 'Slice 2 · IT tasks › Move this seat between DAT accounts: the row says what it frees and uses; Seat moved saves in one click', REQ_MOVE),
  page('PaidSeatsRequestEndScreen', 1440, 760, 'Slice 2 · IT tasks › End this seat on Truckstop: the row reminds IT to ask Truckstop; Seat ended saves in one click', REQ_END_TS),
  page('PaidSeatsMoveScreen', 1440, 1150, 'Slice 3 · An administrator’s Move to another account (the built dialog) with the two lines', withDialog(PROFILE, MOVE_DLG)),
  page('PaidSeatsEndSeatScreen', 1440, 850, 'Slice 3 · An administrator’s End the seat on Truckstop (the built dialog) with the reminder', withDialog(PROFILE, END_SEAT_DLG)),
  page('PaidSeatsAddSeatScreen', 1440, 1100, 'Slice 3 · An administrator’s Add a load board seat on a full DAT account (the built dialog) with the question', withDialog(PROFILE, ADD_SEAT_DLG)),
  page('PaidSeatsSetupScreen', 900, 1300, 'Slice 3 · Setup › Approved business software: each new seat row shows its block once its account is chosen', `h('div', { className: 'dlgbg' }, ${SETUP_DLG})`),
  page('PaidSeatsStatesScreen', 1440, 2300, 'States: the one question (DAT, none free), the lines (free, ends, over, not recorded, Truckstop, sign-in in use), no block, and unanswered', STATES),
  page('PaidSeatsRefusedScreen', 1440, 1000, 'Refused: Seat added on a card that showed a free seat, after the last one was taken (409 PAID_SEAT_CHANGED); the confirmation opens with the question', withDialog(REFUSALS, REFUSED_DLG)),
  page('PaidSeatsPhoneScreen', 390, 1150, 'Phone: Seat added on a full DAT account with the question, the two answers as full-width cards', PHONE),
];
