// Section 98 (drawn Dec 28, 2026, for approval; rules sheet docs/workflow/sheets/section-98-load-recovery.md): load recovery, what a
// recovery manager does when a driver can't deliver the load, and the amounts it works out. It replaces the October RecoveryCaseScreen.
// Fictional people, companies and numbers only. The workspace moves no money.
const base = require('./pages65.cjs').find(page => page.name === 'CwClaimScreen');
const G = 'Load recovery';
const STYLE = base.style
  + '.stack-lg{display:grid;gap:var(--space-6);grid-template-columns:minmax(0,1fr)}.case{display:grid;grid-template-columns:minmax(0,1fr) 340px;gap:var(--space-6);align-items:start;margin-top:var(--space-6)}.sum{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:var(--space-3)}'
  + '.sum>div{display:grid;gap:2px;padding:var(--space-3) var(--space-4);border:1px solid var(--border);border-radius:var(--radius-md)}.sum b{font:600 20px/28px var(--font-sans)}.sum span{font:400 13px/18px var(--font-sans);color:var(--muted-foreground)}.sum .t{color:var(--foreground);font-weight:600}'
  + '.led{list-style:none;margin:0;padding:0}.led li{display:grid;grid-template-columns:minmax(0,1fr) 150px 110px;gap:2px var(--space-3);padding:10px 0;border-top:1px solid var(--border);font:400 14px/20px var(--font-sans)}.led li>:last-child{text-align:right;font-weight:600;white-space:nowrap}.led small{display:block;font:400 13px/18px var(--font-sans);color:var(--muted-foreground)}'
  + '.led .tot{border-top:2px solid var(--border)}.sec{margin:var(--space-5) 0 6px;font:600 14px/20px var(--font-sans)}.ok{display:flex;gap:6px;align-items:center;margin:var(--space-3) 0 0;font:400 13px/20px var(--font-sans);color:var(--success)}.ok .uo-icon{width:16px;height:16px;flex:none}'
  + '.eg{display:grid;gap:var(--space-3)}.eg>div{display:grid;grid-template-columns:minmax(0,1.3fr) minmax(0,1.1fr) minmax(0,.8fr);gap:var(--space-3);align-items:end;padding-bottom:var(--space-3);border-bottom:1px solid var(--border)}.eg .why{grid-column:1/-1}.eg .three{grid-template-columns:repeat(3,minmax(0,1fr))}'
  + '.pl{list-style:none;margin:0;padding:0}.pl li{display:grid;gap:4px;padding:var(--space-4);border-top:1px solid var(--border);font:400 14px/20px var(--font-sans)}.pl li:first-child{border-top:0}.pl .top{display:flex;justify-content:space-between;gap:var(--space-2);align-items:center}.pl .uo-btn{min-height:44px}.st .pl .uo-btn{min-height:0}'
  + '.st{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:var(--space-6);align-items:start;padding:var(--space-6)}.st>section{display:grid;gap:var(--space-3);align-content:start}.st h3{margin:0;font:600 14px/20px var(--font-sans)}.st p,.next p{margin:0}.next{display:grid;gap:var(--space-3)}'
  + '.uo-card .sum+p,.uo-card .eg+p,.uo-card .led+p{margin:var(--space-3) 0 0}.two{display:grid;gap:2px;justify-items:start}.led.nar li{grid-template-columns:minmax(0,1fr) auto}.led.nar li>:nth-child(2){display:none}.eg>div:last-child{border-bottom:0;padding-bottom:0}.eg input,.eg select,.grid2 input,.grid3 input{min-width:0;max-width:100%}.grid2,.grid3{align-items:end}.grid2>*,.grid3>*,.eg>div>*{min-width:0}'
  + '.lk{color:var(--primary);text-decoration:underline;text-underline-offset:2px}.drv{min-width:180px}.acts{flex-wrap:nowrap;justify-content:flex-end}.chk{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:var(--space-6)}.stcol{display:grid;gap:var(--space-6);align-content:start;min-width:0}.stcol>section{display:grid;gap:var(--space-3)}.st .dlgbg{padding:var(--space-4);min-height:0;border-radius:var(--radius-md)}.miss{margin-top:var(--space-4)}.miss ul{margin:0;padding-left:20px}.bar{position:sticky;bottom:0;display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:var(--space-3);margin-top:var(--space-6);padding:var(--space-3) var(--space-4);background:var(--card);border:1px solid var(--border);border-radius:var(--radius-md);font:400 14px/20px var(--font-sans)}'
  + '.row-actions{align-items:center}.dlgbg>*{width:100%}.uo-btn--sm{white-space:nowrap}'
  + '@media (max-width:1279px){.case{grid-template-columns:minmax(0,1fr)}}@media (max-width:900px){.st{grid-template-columns:minmax(0,1fr)}}@media (max-width:640px){.chk,.grid2,.sum,.eg>div,.eg .three{grid-template-columns:minmax(0,1fr)}.led li{grid-template-columns:minmax(0,1fr) auto}.led li>:nth-child(2){grid-row:2;grid-column:1/-1;font-size:13px;color:var(--muted-foreground)}.led li>:last-child{grid-row:1;grid-column:2}.dlgbg{padding:var(--space-3)}}';
const PRE = base.pre + `
var LR_NAV = [{ items: [{ key: 'lr', label: 'Load recovery', icon: 'route', count: 2 }] }];
var LR = { name: 'Riley Stone', role: 'Recovery manager' }, DM = { name: 'Avery Quinn', role: 'Dispatch manager' };
var DM_NAV = [{ items: [{ key: 'dashboard', label: 'Dashboard', icon: 'layout-dashboard' }] }, { label: 'Dispatch', items: [{ key: 'teams', label: 'Teams', icon: 'users' }, { key: 'dispatchers', label: 'Dispatchers', icon: 'user' }, { key: 'ddrivers', label: 'Drivers', icon: 'truck' }, { key: 'lr', label: 'Load recovery', icon: 'route' }] }];`;
const page = (name, width, height, subtitle, body) => ({ name, group: G, width, height, subtitle, body, style: STYLE, pre: PRE });
const T = text => `'${String(text).replace(/'/g, '’')}'`;
const crumbs = (...labels) => `[${labels.map(label => `{ label: ${T(label)} }`).join(', ')}]`;
const B = (tone, text) => `h(U.Badge, { tone: '${tone}', dot: true }, ${T(text)})`;
const BTN = (label, opts = '') => `h(U.Button, { ${opts} }, ${T(label)})`;
const SM = (label, about, icon) => BTN(label, `size: 'sm', variant: 'outline'${icon ? `, icon: '${icon}'` : ''}${about ? `, 'aria-label': ${T(`${label}: ${about}`)}` : ''}`);
const SHELL = (trail, body, nav = 'LR_NAV', user = 'LR') => `h(Shell, { active: 'lr', sections: ${nav}, user: ${user}, crumbs: ${crumbs(...trail)} }, ${body})`;
const TWO = (a, b) => `h('div', { className: 'two' }, h('span', null, ${T(a)}), h('span', { className: 'small muted' }, ${T(b)}))`;
const P = (text, muted) => `h('p', { className: 'small${muted ? ' muted' : ''}' }, ${T(text)})`;
const DL = items => `h(U.DescriptionList, { layout: 'rows', items: [${items.map(([l, v]) => `{ label: ${T(l)}, value: ${v.startsWith('h(') ? v : T(v)} }`).join(', ')}] })`;
const MENU = items => `h(U.DropdownMenu, { key: 'm', triggerIcon: 'ellipsis', label: 'More actions', align: 'end', items: [${items.map(([l, i, d]) => `{ label: ${T(l)}, icon: '${i}'${d ? ', danger: true' : ''} }`).join(', ')}] })`;
const STEPS = "['Reported', 'Find a driver', 'On the way', 'Approve amounts', 'Finished']";

const SUM = cells => `h('div', { className: 'sum' }, ${cells.map(([t, v, s]) => `h('div', null, h('span', { className: 't' }, ${T(t)}), h('b', null, ${T(v)}), h('span', null, ${T(s)}))`).join(', ')})`;

// 1. The list ---------------------------------------------------------------------------------------------------------------
const NEW = B('danger', 'New'), FIND = B('warning', 'Finding a driver'), WAY = B('info', 'On the way'), TOAPP = B('warning', 'Amounts to approve'), DONE = B('success', 'Finished'), NOTN = B('neutral', 'Not needed');
const ROWS = [
  ['LR-0015', 'Truck or trailer problem', 'Kai Lund', 'Truck 61', 'Amarillo, TX', 'to Memphis, TN', 'Dec 29, 4:00 PM', 'Tomorrow', NEW, 'Reported 10 min ago by Avery Quinn'],
  ['LR-0014', 'Truck or trailer problem', 'Sam Rivera', 'Truck 112', 'Lincoln, NE', 'to Chicago, IL', 'Dec 29, 8:00 AM', 'In 17 hours', FIND, '3 drivers asked'],
  ['LR-0013', 'Driver can’t continue', 'Ali Moss', 'Truck 88', 'Tulsa, OK', 'to St. Louis, MO', 'Dec 28, 9:00 PM', 'In 6 hours', WAY, 'Drew Patel · Truck 233'],
  ['LR-0012', 'Accident', 'Lee Marsh', 'Truck 415', 'Joliet, IL', 'to Detroit, MI', 'Dec 26, 2:00 PM', 'Delivered late, Dec 27', TOAPP, 'First driver would owe $700.00'],
];
[ROWS[1], ROWS[2]] = [ROWS[2], ROWS[1]];
const LOADS = { 'LR-0015': ['551907', 'Northwind Freight', 'Harbor Brokerage'], 'LR-0014': ['448812', 'Northwind Freight', 'Fictional Brokerage'], 'LR-0013': ['77310', 'Northwind Freight', 'Harbor Brokerage'], 'LR-0012': ['90455', 'Lakeside Carriers', 'Pinewood Logistics'] };
const LISTPAGE = (rows, amounts = true, nav, user, actions) => SHELL(nav ? ['Dispatch', 'Load recovery'] : ['Load recovery'], `
  h(U.PageHeader, { title: 'Load recovery', description: 'Loads whose driver can’t deliver them: another driver, and who pays for what.', actions: ${actions} }),
  h(U.FilterBar, { statuses: [{ key: 'o', label: 'Open', count: 4 }, { key: 'f', label: 'Finished', count: 11 }, { key: 'n', label: 'Not needed', count: 2 }, { key: 'a', label: 'All', count: 17 }], status: 'o', searchLabel: 'Search driver, load or broker', query: '' }),
  h(U.Card, { flush: true }, h(U.Table, { caption: 'Open load recoveries', clickable: true, columns: [{ key: 'n', label: 'Number and load' }, { key: 'b', label: 'MC and broker' }, { key: 'd', label: 'Driver and truck' }, { key: 'w', label: 'Stopped at' }, { key: 'u', label: 'Delivery due' }, { key: 's', label: 'Status' }],
    rows: [${rows.map(r => `{ n: ${TWO(r[0], LOADS[r[0]][0])}, b: ${TWO(LOADS[r[0]][1], LOADS[r[0]][2])}, d: ${TWO(r[2], r[3])}, w: ${TWO(r[4], r[5])}, u: ${TWO(r[6], r[7])}, s: h('div', { className: 'two' }, ${r[8]}, h('span', { className: 'small muted' }, ${T(!amounts && r[9].includes('$') ? 'Delivered' : r[9])})) }`).join(', ')}] }))`, nav, user);
const LIST = LISTPAGE(ROWS, true, undefined, undefined, BTN('New load recovery', "icon: 'plus'"));
const READERS = LISTPAGE(ROWS, false, 'DM_NAV', 'DM', BTN('Report a stopped load', "icon: 'plus'"));

// 2. Reporting --------------------------------------------------------------------------------------------------------------
const KINDS = `h(U.RadioGroup, { label: 'What happened?', value: 't', options: [{ value: 't', label: 'Truck or trailer problem' }, { value: 'a', label: 'Accident', description: 'If anyone is hurt, call 911 first.' }, { value: 'd', label: 'Driver can’t continue', description: 'Sick, family, out of hours, quit or a document problem. You choose the reason next. No medical details.' }, { value: 'p', label: 'Stopped by police or inspection' }, { value: 'o', label: 'Something else' }] })`;
const REPORT = `h('div', { className: 'dlgbg' }, h(U.Dialog, { title: 'Report a stopped load', size: 'md', description: 'The recovery managers see it at once. In an emergency, call them too.', cancelLabel: 'Cancel', actions: ${BTN('Send report')} },
  h('div', { className: 'stack' },
    h(U.Select, { label: 'Driver', value: 'Kai Lund', width: 'full', options: ['Kai Lund'], hint: 'Truck 61, trailer T-22, Northwind Freight. Taken from their record.' }),
    ${KINDS},
    h('div', { className: 'grid2' }, h(U.Input, { label: 'Stopped at, city and state', value: 'Amarillo, TX', width: 'full', hint: 'The recovery group sees this.' }), h(U.Input, { label: 'Exact place', value: 'Truck stop, I-40 exit 70', width: 'full', optional: true, hint: 'Not sent to the group.' })),
    h('div', { className: 'grid2' }, h(U.Input, { label: 'Load number', value: '551907', width: 'full', optional: true }), h(U.Input, { label: 'Broker', value: 'Harbor Brokerage', width: 'full', optional: true })),
    h('div', { className: 'grid2' }, h(U.Input, { label: 'Origin', value: 'Phoenix, AZ', width: 'full', optional: true }), h(U.Input, { label: 'Delivers to', value: 'Memphis, TN', width: 'full', optional: true })),
    h(U.Input, { label: 'Delivery due', type: 'datetime-local', value: '2026-12-29T16:00', width: 'full', optional: true }),
    h(U.Textarea, { label: 'Note', optional: true, rows: 2, value: 'Lost air pressure. Parked at the truck stop, load is fine.', hint: 'Dispatch, team leads and Safety see this. No medical details, phone numbers or amounts.' }))))`;

// 3. Finding a driver -------------------------------------------------------------------------------------------------------
const TEL = n => `h('a', { className: 'lk', href: 'tel:${n}' }, '${n}')`;
const LK = text => `h('a', { className: 'lk', href: '#' }, ${T(text)})`;
const ROW = (...parts) => `h('div', { className: 'row-actions' }, ${parts.join(', ')})`;
const META = "'Load 448812 · Denver, CO → Chicago, IL', 'Delivery due Dec 29, 8:00 AM', 'Recovery manager: Riley Stone'";
const HEAD = (badge, actions, menu, step, meta = META) => `h(U.PageHeader, { title: 'LR-0014 · Sam Rivera, Truck 112', badge: ${badge}, meta: [${meta}], actions: [${actions ? `${actions}, ` : ''}${menu}] }), h(U.Stepper, { steps: ${STEPS}, current: ${step} })`;
const BECOME = ['Become its recovery manager', 'user-check'];
const HAPPENED = (reader, extra = []) => `h(U.Card, { title: 'What happened'${reader ? '' : `, actions: ${SM('Edit details', '', 'pen-line')}`} }, ${DL([...(reader ? [] : [['First driver', `h('span', null, 'Sam Rivera · ', ${TEL('555-0119')})`]]), ['Problem', 'Truck or trailer problem'], ['Note', 'Trailer axle failed. The load is fine.'], ['Stopped at', 'Lincoln, NE'], ...(reader ? [] : [['Exact place', 'Truck stop, I-80 exit 401']]), ['Truck and trailer', '112 (semi) · T-14'], ['MC', 'Northwind Freight'], ['Broker', 'Fictional Brokerage'], ['Dispatcher', 'Riley Santos'], ...extra])})`;
const ASK = [['Jo Kim', 'Truck 207 (semi) · Lakeside Carriers', '80 mi', 'Omaha, NE', '$3,000.00', B('success', 'Wants to go'), 'Give the load', '555-0127'], ['Drew Patel', 'Truck 233 (semi) · Northwind Freight', '190 mi', 'Des Moines, IA', '—', B('neutral', 'No answer yet'), 'Record answer', '555-0133'], ['Robin Cole', 'Truck 77 (semi) · Northwind Freight', '340 mi', 'Kansas City, MO', '—', B('neutral', 'Said no'), '', '555-0151']];
const ASKMENU = a => `h(U.DropdownMenu, { triggerIcon: 'ellipsis', label: ${T(`More actions: ${a[0]}`)}, align: 'end', items: [{ label: 'Edit answer', icon: 'pen-line' }, { label: 'Remove', icon: 'trash-2', danger: true }] })`;
const ASKED = `h(U.Card, { title: 'Drivers asked', description: 'Closest first, by empty miles. The workspace doesn’t know where drivers are or who is free.', flush: true },
  h(U.Table, { caption: 'Drivers asked', columns: [{ key: 'p', label: 'Driver' }, { key: 'm', label: 'Empty miles' }, { key: 's', label: 'Answer' }, { key: 'x', label: 'Actions', srOnly: true, align: 'right' }], rows: [${ASK.map(a => `{ p: h('div', { className: 'two drv' }, h('span', null, ${T(a[0])}, ' · ', ${TEL(a[7])}), h('span', { className: 'small muted' }, ${T(a[1])})), m: ${TWO(a[2], a[3])}, s: h('div', { className: 'two' }, ${a[5]}${a[4] === '—' ? '' : `, h('span', { className: 'small muted' }, ${T(`${a[4]} for the trip`)})`}), x: h('div', { className: 'row-actions acts' }, ${a[6] ? `${SM(a[6], a[0])}, ` : ''}${ASKMENU(a)}) }`).join(', ')}] }))`;
const ASKEDPH = `h(U.Card, { title: 'Drivers asked', description: 'Closest first, by empty miles.', flush: true }, h('ul', { className: 'pl' }, ${ASK.map(a => `h('li', null, h('div', { className: 'top' }, h('b', null, ${T(a[0])}), ${a[5]}), h('span', null, ${T(a[1])}), h('span', { className: 'muted' }, ${T(`${a[2]} empty, from ${a[3]}${a[4] === '—' ? '' : ` · wants ${a[4]}`}`)}), h('div', { className: 'row-actions' }, h(U.Button, { variant: 'outline', icon: 'phone', 'aria-label': ${T(`Call ${a[0]}`)} }, 'Call')${a[6] ? `, h(U.Button, { variant: 'outline', 'aria-label': ${T(`${a[6]}: ${a[0]}`)} }, ${T(a[6])})` : ''}, ${ASKMENU(a)}))`).join(', ')}))`;
const TIMELINE = (items, reader) => `h(U.Card, { title: 'History'${reader ? '' : `, actions: ${SM('Add note', '', 'plus')}`} }, h(U.Timeline, { items: [${items.map(([t, m, b]) => `{ title: ${T(t)}, meta: ${T(m)}${b ? `, body: ${T(b)}` : ''} }`).join(', ')}] }))`;
const OPENMAP = `h('a', { className: 'lk', href: 'https://www.google.com/maps/dir/?api=1&origin=Denver,CO&waypoints=Lincoln,NE&destination=Chicago,IL', target: '_blank', rel: 'noopener noreferrer' }, 'Open map (new tab)')`;
const CREDIT = P('© openrouteservice by HeiGIT | Data from OpenStreetMap', 1);
const OFFER = `h(U.Card, { title: 'What to offer', description: 'An estimate from the price and miles.', actions: ${SM('Edit', 'price and miles')} }, ${DL([['Load’s price', '$5,000.00'], ['Whole trip', '1,000 miles'], ['Driven by Sam', '500 miles'], ['Miles left', '500 miles'], ['Offer by miles', '$2,500.00 ($5.00 a mile)']])}, ${P('Sam Rivera pays anything over the offer, unless you change it.', 1)}, h('p', { className: 'small' }, 'Miles estimated by map · ', ${OPENMAP}), ${CREDIT})`;
const BROKER = (items, action) => `h(U.Card, { title: 'More money from the broker', actions: ${SM(action)} }, h('div', { className: 'next' }, ${items}))`;
const BASK = BROKER(`h('div', null, ${B('warning', 'Asked, no answer yet')}), ${P('You asked for $800.00 on Dec 28 at 3:20 PM. It isn’t in the estimate until they agree.')}`, 'Record answer');
const RILEY = time => `Riley Stone · Dec 28, ${time}`;
const REPORTED = ['Reported', 'Avery Quinn, Dispatch manager · Dec 28, 2:31 PM'], STARTED = ['Started', RILEY('2:40 PM')], ASKEDB = ['Asked the broker for $800.00 more', RILEY('3:20 PM')], GIVEN = ['Load given to Jo Kim, $3,000.00', RILEY('3:31 PM')];
const ONE = (...cards) => `h('div', { className: 'stack', style: { marginTop: 16 } }, ${cards.join(', ')})`;
const CASE = (left, right) => `h('div', { className: 'case' }, h('div', { className: 'stack-lg' }, ${left.join(', ')}), h('div', { className: 'stack' }, ${right.join(', ')}))`;
const FMENU = MENU([['The broker found a carrier', 'truck'], ['First driver can continue', 'play'], BECOME, ['Mark as not delivered', 'circle-x', 1], ['Mark as not needed', 'ban', 1]]);
const ADDB = BTN('Add a driver you asked', "key: 'a', icon: 'user-plus'");
const FHIST = TIMELINE([ASKEDB, ['Jo Kim wants $3,000.00', RILEY('3:05 PM'), '80 empty miles, from Omaha'], STARTED, REPORTED]);
const LR14 = ['Load recovery', 'LR-0014'];
const FINDP = SHELL(LR14, `${HEAD(FIND, ADDB, FMENU, 1)}, ${CASE([ASKED, HAPPENED(), FHIST], [OFFER, BASK])}`);
const FINDPH = SHELL(LR14, `${HEAD(FIND, ADDB, FMENU, 1).replace("current: 1 }", 'current: 1, compact: true }')}, ${ONE(ASKEDPH, OFFER, BASK, HAPPENED(), FHIST)}`);
const STARTP = SHELL(LR14, `${HEAD(FIND, ADDB, FMENU, 1)}, ${CASE([`h(U.Card, { title: 'Drivers asked' }, h(U.EmptyState, { icon: 'user-plus', title: 'Nobody asked yet', description: 'Call drivers, then add each one with their answer. The closest comes first.' }))`, HAPPENED(), TIMELINE([STARTED, REPORTED])],
  [`h(U.Card, { title: 'What to offer' }, h('div', { className: 'next' }, ${P('Add the price and the whole trip’s miles from the rate confirmation. The map estimates how far Sam drove.')}, h('div', null, ${SM('Add price and miles')})))`, `h(U.Card, { title: 'More money from the broker' }, h('div', { className: 'next' }, ${P('Not asked yet.')}, h('div', null, ${SM('Record what you asked')})))`])}`);

// 4. Giving the load --------------------------------------------------------------------------------------------------------
const DLG = (title, action, body, { size = 'md', description, danger, cancel = 'Cancel' } = {}) => `h('div', { className: 'dlgbg' }, h(U.Dialog, { title: ${T(title)}, size: '${size}'${description ? `, description: ${T(description)}` : ''}, cancelLabel: '${cancel}', actions: ${BTN(action, danger ? "variant: 'danger'" : '')} }, h('div', { className: 'stack' }, ${body.join(', ')})))`;
const IN = (label, value, opts = '') => `h(U.Input, { label: ${T(label)}, value: ${T(value)}, width: 'full'${opts ? `, ${opts}` : ''} })`;
const HINT = text => `hint: ${T(text)}`;
const DT = value => `type: 'datetime-local'`;
const G2 = (...parts) => `h('div', { className: 'grid2' }, ${parts.join(', ')})`;
const WHY = (label = 'Why', value = '', hint) => `h(U.Textarea, { label: ${T(label)}, rows: 2, required: true, value: ${T(value)}${hint ? `, ${HINT(hint)}` : ''} })`;
const AGREE = DLG('Give the load to Jo Kim', 'Give the load', [
  `h(U.RadioGroup, { label: 'How does Jo take the load?', value: 'o', options: [{ value: 'o', label: 'With their own truck', description: 'Truck 207 (semi) picks up the trailer or the load.' }, { value: 't', label: 'By driving Truck 112', description: 'They fly or drive there. Add the ticket under costs.' }] })`,
  G2(IN('Pay agreed for the 500 miles', '$3,000.00', HINT('By miles it is $2,500.00. Sam Rivera pays the other $500.00 unless you change it.')), IN('Expected at the receiver', '2026-12-29T07:00', `${DT()}, ${HINT('Due Dec 29, 8:00 AM.')}`)),
  G2(IN('Empty miles to the load', '80'), IN('Paid for each empty mile', '$5.00', HINT('$400.00 in all.'))),
  IN('Company keeps, %', '', `optional: true, ${HINT('Taken from the pay agreed, not from empty miles. Leave it empty if nothing is kept.')}`),
  `h(U.Checkbox, { label: 'Jo has enough driving hours left', checked: true, required: true, description: 'Ask Jo. The workspace can’t see hours.' })`,
  `h(U.Checkbox, { label: 'The broker agreed to the change', checked: true, required: true, description: 'Jo drives for Lakeside Carriers, not Northwind Freight, and with another truck.' })`,
  `h(U.Alert, { tone: 'info' }, h('p', null, 'The workspace doesn’t message anyone. Call Jo and the dispatcher yourself.'))`], { description: 'LR-0014 · 500 miles left, from Lincoln, NE to Chicago, IL' });

// 4b. A new report, on the way, and what Dispatch sees ------------------------------------------------------------------------
const NHAPP = `h(U.Card, { title: 'What happened', actions: ${SM('Edit details', '', 'pen-line')} }, ${DL([['Problem', 'Truck or trailer problem'], ['Note', 'Lost air pressure. Parked at the truck stop, load is fine.'], ['Stopped at', 'Amarillo, TX'], ['Exact place', 'Truck stop, I-40 exit 70'], ['Truck and trailer', '61 (semi) · T-22'], ['MC', 'Northwind Freight'], ['Broker', 'Harbor Brokerage'], ['Dispatcher', 'Riley Santos']])})`;
const CALL = `h(U.Card, { title: 'Call first' }, h('div', { className: 'next' }, h('p', null, h('b', null, 'Kai Lund'), ', the driver · ', ${TEL('555-0148')}), h('p', null, h('b', null, 'Avery Quinn'), ', who reported it'), ${P('Press Start to work on it. If Kai can go on without help, choose Mark as not needed.', 1)}))`;
const NHIST = TIMELINE([['Reported', 'Avery Quinn, Dispatch manager · Dec 28, 2:50 PM']]);
const NEWH = compact => `h(U.PageHeader, { title: 'LR-0015 · Kai Lund, Truck 61', badge: ${NEW}, meta: ['Load 551907 · Phoenix, AZ → Memphis, TN', 'Delivery due Dec 29, 4:00 PM', 'No recovery manager yet'], actions: [${BTN('Start', "key: 's'")}, ${MENU([['Mark as not needed', 'ban', 1]])}] }), h(U.Stepper, { steps: ${STEPS}, current: 0${compact ? ', compact: true' : ''} })`;
const LR15 = ['Load recovery', 'LR-0015'];
const NEWP = SHELL(LR15, `${NEWH()}, ${CASE([NHAPP, NHIST], [CALL])}`);
const NEWPH = SHELL(LR15, `${NEWH(1)}, ${ONE(CALL, NHAPP, NHIST)}`);
const TRIPNOW = `h(U.Card, { title: 'Recovery driver', actions: ${SM('Edit', 'recovery driver')} }, ${DL([['Driver', 'Jo Kim · Truck 207'], ['Phone', TEL('555-0127')], ['MC', 'Lakeside Carriers'], ['Expected', 'Dec 29, 7:00 AM'], ['Agreed', '$3,000.00, and 80 empty miles at $5.00']])})`;
const EST = `h(U.Card, { title: 'Estimate so far', description: 'Changes with every cost you add. You approve it after delivery.', actions: ${SM('Edit amounts', '', 'pen-line')} }, ${SUM([['Sam Rivera gets', '$1,600.00', 'First driver'], ['Jo Kim gets', '$3,400.00', 'Recovery driver'], ['Bills', '$0.00', 'None yet'], ['Company pays', '$0.00', 'Nothing yet']])})`;
const WHEAD = HEAD(WAY, BTN('Mark as delivered', "key: 'd'"), MENU([['Recovery driver stopped too', 'route'], ['Driver didn’t go', 'undo-2'], BECOME, ['Mark as not delivered', 'circle-x', 1]]), 2);
const WHIST = TIMELINE([GIVEN, ASKEDB, STARTED, REPORTED]);
const WAYP = SHELL(LR14, `${WHEAD}, ${CASE([EST, HAPPENED(), WHIST], [TRIPNOW, BASK])}`);
const WAYPH = SHELL(LR14, `${WHEAD.replace('current: 2 }', 'current: 2, compact: true }')}, ${ONE(TRIPNOW, EST, BASK, HAPPENED(), WHIST)}`);
const READCASE = SHELL(['Dispatch', 'Load recovery', 'LR-0014'], `h(U.PageHeader, { title: 'LR-0014 · Sam Rivera, Truck 112', badge: ${WAY}, meta: [${META}], actions: [${BTN('Add note', "key: 'n', icon: 'plus'")}] }), h(U.Stepper, { steps: ['Reported', 'Find a driver', 'On the way', 'Amounts', 'Finished'], current: 2 }),
  ${CASE([HAPPENED(1), TIMELINE([['Load given to Jo Kim', RILEY('3:31 PM')], STARTED, ['Reported', 'You · Dec 28, 2:31 PM']], 1)], [`h(U.Card, { title: 'Recovery driver' }, ${DL([['Driver', 'Jo Kim · Truck 207'], ['Expected', 'Dec 29, 7:00 AM']])})`])}`, 'DM_NAV', 'DM');
const ANSWER = `h(U.RadioGroup, { label: 'Answer', value: 'y', options: [{ value: 'w', label: 'No answer yet' }, { value: 'y', label: 'Wants to go' }, { value: 'n', label: 'Said no' }] })`;
const ADD = DLG('Add a driver you asked', 'Add driver', [
  `h(U.Select, { label: 'Driver', value: 'Jo Kim', width: 'full', options: ['Jo Kim'], hint: 'Search by name or truck. Drivers on hold or already on another recovery can’t be chosen.' })`, `h('p', { className: 'small muted' }, 'Truck 207 (semi) · Lakeside Carriers · ', ${TEL('555-0127')})`,
  G2(IN('Where are they now?', 'Omaha, NE', 'optional: true'), IN('Empty miles to the load', '80', 'optional: true')), `h('div', { className: 'next' }, ${ROW(SM('Estimate empty miles', '', 'route'))}, h('p', { className: 'small', role: 'status' }, 'The map estimates 80 miles from Omaha, Nebraska. You can change it.'), ${CREDIT})`, ANSWER, IN('Pay they want', '$3,000.00', 'optional: true')], { description: 'LR-0014 · 500 miles left. The offer by miles is $2,500.00.' });

// 5. The amounts ------------------------------------------------------------------------------------------------------------
const LED = (rows, narrow) => `h('ul', { className: 'led${narrow ? ' nar' : ''}' }, ${rows.map(([a, note, who, amount, tot]) => `h('li', { className: ${tot ? "'tot'" : 'undefined'} }, h('span', null, ${tot ? `h('b', null, ${T(a)})` : T(a)}, ${note ? `h('small', null, ${note.startsWith('h(') ? note : T(note)})` : 'null'}), h('span', null, ${T(who)}), h('span', null, ${T(amount)}))`).join(', ')})`;
const SEC = text => `h('h4', { className: 'sec' }, ${T(text)})`;
const OKLINE = text => `h('p', { className: 'ok' }, h(U.Icon, { name: 'circle-check' }), ${T(text)})`;
const SUMS = SUM([['Sam Rivera gets', '$2,040.00', 'First driver'], ['Jo Kim gets', '$3,400.00', 'Recovery driver'], ['Bills', '$660.00', 'Parking and tow'], ['Company pays', '$600.00', 'The tow']]);
const RCPT = (about, n = 1) => `h('a', { className: 'lk', href: '#', 'aria-label': ${T(`${n} receipt: ${about}`)} }, '${n} receipt')`;
const COSTS = [['Extra pay for Jo Kim', 'Agreed $3,000.00, by miles $2,500.00', 'First driver pays', '$500.00'], ['Empty miles, Jo Kim', '80 miles × $5.00', 'First driver pays', '$400.00'], ['Parking', `h('span', null, ${RCPT('Parking')})`, 'First driver pays', '$60.00'], ['Tow', `h('span', null, 'Company trailer’s axle failed · ', ${RCPT('Tow')})`, 'Company pays', '$600.00']];
const SPLIT = `${SEC('Pay by miles')}, ${LED([['Sam Rivera', 'Denver, CO to Lincoln, NE', '500 miles', '$2,500.00'], ['Jo Kim', 'Lincoln, NE to Chicago, IL', '500 miles', '$2,500.00']])}`;
const FIRST = LED([['Pay by miles', '', '', '$2,500.00'], ['Costs Sam Rivera pays', '', '', '−$960.00'], ['Paid by the broker’s added money', '', '', '+$500.00'], ['Sam Rivera gets', '', '', '$2,040.00', 1]], true);
const CHECKS = `${SEC('The check')}, h('div', { className: 'chk' }, ${LED([['Drivers get', '$2,040.00 and $3,400.00', '', '$5,440.00'], ['Bills', '', '', '$660.00'], ['Goes out', '', '', '$6,100.00', 1]], true)}, ${LED([['Load’s price', '', '', '$5,000.00'], ['Broker’s added money', '', '', '$500.00'], ['Company pays', '', '', '$600.00'], ['Comes in', '', '', '$6,100.00', 1]], true)}), ${OKLINE('It adds up.')}`;
const FIRST2 = LED([['Pay by miles', '', '', '$2,500.00'], ['Costs Sam Rivera pays', '', '', '−$1,260.00'], ['Paid by the broker’s added money', '', '', '+$500.00'], ['Sam Rivera gets', '', '', '$1,740.00', 1]], true);
const CHECKS_END = OKLINE('It adds up.');
const AMOUNTS = (badge, edit) => `h(U.Card, { title: h('span', null, 'Amounts ', ${badge}), description: 'The load’s price is $5,000.00 for 1,000 miles. The workspace moves no money.'${edit ? `, actions: ${edit}` : ''} }, ${SUMS}, ${SPLIT}, ${SEC('Costs')}, ${LED(COSTS)},
  ${SEC('More money from the broker')}, ${LED([['Agreed to $500.00 of the $800.00 you asked for', 'Lee Park at Fictional Brokerage, Dec 28, 4:10 PM', 'Pays Sam Rivera’s costs first', '+$500.00']])},
  ${SEC('How Sam Rivera’s amount is worked out')}, ${FIRST}, ${CHECKS})`;
const TRIP = `h(U.Card, { title: 'Recovery driver' }, ${DL([['Driver', 'Jo Kim · Truck 207'], ['Phone', TEL('555-0127')], ['MC', 'Lakeside Carriers'], ['Delivered', 'Dec 29, 7:20 AM, on time'], ['Driving hours', 'Asked by Riley Stone'], ['Change of driver', 'Broker agreed, asked by Riley Stone']])})`;
const TOLD = `h(U.Card, { title: 'Driver told' }, h('div', { className: 'next' }, h('div', null, ${B('warning', 'Not told yet')}), ${P('Tell Sam the amount and what was taken off, then record when, how, and if Sam disputes it.', 1)}, h('div', null, ${SM('Record that Sam was told')})))`;
const AHEAD = HEAD(TOAPP, BTN('Approve amounts', "key: 'a'"), MENU([['Edit amounts', 'pen-line'], ['Put back to On the way', 'undo-2'], BECOME]), 3);
const HDEL = [['Delivered, on time', 'Riley Stone · Dec 29, 7:35 AM'], ['Tow moved to the company, $600.00', RILEY('5:02 PM'), 'Company trailer’s axle failed'], ['Broker agreed to $500.00 more', RILEY('4:10 PM')], GIVEN, ASKEDB, STARTED, REPORTED];
const DRAFT = AMOUNTS(B('warning', 'Draft'), SM('Edit amounts', '', 'pen-line'));
const APPROVE = SHELL(LR14, `${AHEAD}, ${CASE([DRAFT, HAPPENED(), TIMELINE(HDEL)], [TRIP])}`);
const AMTPH = SHELL(LR14, `${AHEAD.replace('current: 3 }', 'current: 3, compact: true }')}, ${ONE(DRAFT, TRIP, HAPPENED(), TIMELINE(HDEL))}`);
const FINHEAD = HEAD(DONE, BTN('Copy amounts', "key: 'c', icon: 'copy'"), MENU([['Reopen the amounts', 'undo-2'], BECOME]), 5);
const FINP = SHELL(LR14, `${FINHEAD}, ${CASE([`h(U.Alert, { tone: 'info', title: 'Approved again on Dec 31, 2026' }, h('p', null, 'A $300.00 hotel bill came late. Sam Rivera had $2,040.00 before and gets $1,740.00 now, $300.00 less. Nothing changed for Jo Kim or the company.'))`,
  AMOUNTS(B('success', 'Approved')).replace(SUMS, SUM([['Sam Rivera gets', '$1,740.00', 'First driver'], ['Jo Kim gets', '$3,400.00', 'Recovery driver'], ['Bills', '$960.00', 'Tow, hotel, parking'], ['Company pays', '$600.00', 'The tow']])).replace(LED(COSTS), LED([...COSTS, ['Hotel', `h('span', null, ${RCPT('Hotel')})`, 'First driver pays', '$300.00']])).replace(FIRST, FIRST2)
    .replace('$2,040.00 and $3,400.00', '$1,740.00 and $3,400.00').replace("'$5,440.00'", "'$5,140.00'").replace("h('span', null, '$660.00')", "h('span', null, '$960.00')")
    .replace('The load’s price is', 'Approved by Riley Stone, Dec 31, 2026, 10:15 AM. The load’s price is')
    .replace(CHECKS_END, `${CHECKS_END}, ${SEC('Earlier approvals')}, ${LED([['1. Dec 29, 2026, 8:02 AM, by Riley Stone', `h('span', null, 'Sam Rivera $2,040.00, Jo Kim $3,400.00, company $600.00 · ', ${LK('Open')})`, '', '']], true)}`),
  TIMELINE([['Amounts approved again', 'Riley Stone · Dec 31, 10:15 AM'], ['Reopened', 'Riley Stone · Dec 31, 10:04 AM', 'Hotel bill came late'], ['Sam Rivera told $2,040.00, by phone', 'Riley Stone · Dec 29, 9:10 AM'], ['Amounts approved', 'Riley Stone · Dec 29, 8:02 AM']])], [TOLD, TRIP])}`);

// 6. Editing the amounts ----------------------------------------------------------------------------------------------------
const PAYERS = "['First driver', 'Company', 'Truck owner']";
const PAYSEL = (label, who) => `h(U.Select, { label: ${T(label)}, value: '${who}', width: 'full', options: ${PAYERS} })`;
const LINE = (kind, who, amount, why, n) => `h('div', { role: 'group', 'aria-label': 'Cost ${n}: ${kind}' }, h('b', { className: 'why' }, 'Cost ${n}: ${kind}'), h(U.Select, { label: 'Kind', value: ${T(kind)}, width: 'full', options: [${T(kind)}] }), ${PAYSEL('Who pays', who)}, ${IN('Amount', amount)}${why ? `, h('div', { className: 'why' }, ${IN('Why not the first driver?', why)})` : ''}, h('div', { className: 'why row-actions' }, ${SM('Receipts (1)', kind, 'file-text')}, ${BTN('Remove', `size: 'sm', variant: 'ghost', icon: 'trash-2', 'aria-label': 'Remove: ${kind}'`)}))`;
const FIXED = (label, hint, n, value, who) => `h('div', null, ${IN(label, value, HINT(hint))}, ${PAYSEL(who, 'First driver')}, h('div', { className: 'two' }, h('span', { className: 'small muted' }, 'Sam Rivera pays'), h('b', null, '${n}')))`;
const EDIT = SHELL(['Load recovery', 'LR-0014', 'Edit amounts'], `h(U.PageHeader, { title: 'Edit amounts', description: 'LR-0014 · Sam Rivera, Truck 112. Nothing is final until you approve.' }),
  h('div', { className: 'case' }, h('div', { className: 'stack-lg' },
    h(U.Card, { title: 'Price and miles' }, h('div', { className: 'grid2' }, ${IN('Load’s price', '$5,000.00')}, ${IN('Whole trip, miles', '1000')}, ${IN('Miles Sam Rivera drove', '500')}, ${IN('Miles Jo Kim drove', '500', HINT('500 + 500 is the whole trip.'))}), h('div', { className: 'next', style: { marginTop: 16 } }, ${ROW(SM('Estimate miles', '', 'route'), OPENMAP)}, ${P('Estimated by map, Riley Stone, Dec 28, 2:44 PM. Estimate miles shows the places first; nothing here changes until you press Use these miles.', 1)}, ${CREDIT})),
    h(U.Card, { title: 'Pay for Jo Kim' }, h('div', { className: 'eg' }, ${FIXED('Pay agreed', 'By miles it is $2,500.00.', '$500.00', '$3,000.00', 'Who pays the extra pay')}, ${FIXED('Empty miles, paid', '80 miles × $5.00.', '$400.00', '$400.00', 'Who pays the empty miles')}, h('div', null, ${IN('Company keeps, %', '', `optional: true, ${HINT('Of the pay agreed.')}`)}))),
    h(U.Card, { title: 'Costs', description: 'The first driver pays every cost unless you choose someone else. For two payers, add two lines.', actions: ${SM('Add a cost', '', 'plus')} }, h('div', { className: 'eg' }, ${LINE('Parking', 'First driver', '$60.00', '', 1)}, ${LINE('Tow', 'Company', '$600.00', 'Company trailer’s axle failed', 2)}), ${P('Receipts: a PDF or photos, up to 5 for each cost. Cover card numbers first.', 1)}),
    h(U.Card, { title: 'More money from the broker' }, h('div', { className: 'stack' }, h(U.RadioGroup, { label: 'What did the broker say?', value: 'y', options: [{ value: 'n', label: 'Not asked' }, { value: 'w', label: 'Asked, no answer yet', description: 'Not counted in the amounts.' }, { value: 'y', label: 'Agreed' }, { value: 'r', label: 'Refused' }] }),
      ${G2(IN('You asked for', '$800.00'), IN('They agreed to', '$500.00'), IN('Who agreed', 'Lee Park'), IN('When', '2026-12-28T16:10', DT()))},
      h(U.Select, { label: 'Who gets it', value: 'Pays the first driver’s costs first', width: 'full', options: ['Pays the first driver’s costs first', 'Jo Kim', 'Company'], hint: 'Pays $500.00 of Sam Rivera’s $960.00 costs. Nothing is left. Any other choice asks why.' })))),
    h('div', { className: 'stack' }, h(U.Card, { title: 'With these changes' }, ${FIRST}, ${LED([['Jo Kim gets', '', '', '$3,400.00', 1], ['Company pays', '', '', '$600.00', 1]], true)}, ${OKLINE('It adds up.')}))),
  h('div', { className: 'bar' }, h('span', { role: 'status' }, 'Sam Rivera gets ', h('b', null, '$2,040.00')), h('div', { className: 'row-actions' }, ${BTN('Cancel', "variant: 'outline'")}, ${BTN('Save draft')}))`);

const MILES = (mid, foot, whole = '1000') => DLG('Price and miles', 'Save', [
  G2(IN('Load’s price', '$5,000.00'), IN('Whole trip, miles', whole, HINT('From the rate confirmation.'))),
  G2(IN('Origin', 'Denver, CO'), IN('Delivers to', 'Chicago, IL')), IN('Stopped at', mid, HINT('City and state, or ZIP.')), ROW(SM('Estimate miles', '', 'route'), OPENMAP), ...foot], { description: 'LR-0014 · Sam Rivera, Truck 112' });
const LEFTM = n => `h('div', { className: 'two', role: 'status' }, h('span', { className: 'small' }, 'Miles left'), h('b', null, '${n}'), h('span', { className: 'small muted' }, 'The whole trip less the miles driven.'))`;
const ESTD = `h('div', { role: 'status' }, h(U.Alert, { tone: 'info', title: 'The map estimates 505 miles driven and 505 left' }, h('p', null, 'Of the 1,000 miles on the rate confirmation, that is 500 and 500. Places found: Denver, Colorado; Lincoln, Nebraska; Chicago, Illinois.')))`;
const MILESP = MILES('Lincoln, NE', [ESTD,
  G2(IN('Miles Sam Rivera drove', '500', HINT('Estimated by map. You can change it.')), LEFTM('500')),
  P('Offer by miles: $2,500.00 ($5.00 a mile).'), P('The map uses the usual truck route, which may not be the road Sam took.', 1), CREDIT]);
const MILES0 = MILES('Lincoln, NE', [G2(IN('Miles Sam Rivera drove', '', HINT('Press Estimate miles, or type them.')), LEFTM('—'))]);

// 7. Every step's dialog ----------------------------------------------------------------------------------------------------
const S = (title, ...body) => `h('section', null, h('h3', null, ${T(title)}), ${body.join(', ')})`;
const AL = (tone, title, text, act) => `h(U.Alert, { tone: '${tone}', title: ${T(title)}${act ? `, actions: ${act.startsWith('h(') ? act : SM(act)}` : ''} }, h('p', null, ${T(text)}))`;
const COLS = items => { const half = [[], []]; items.forEach((x, i) => half[i % 2].push(x)); return `h('div', { className: 'st' }, ${half.map(col => `h('div', { className: 'stcol' }, ${col.join(', ')})`).join(', ')})`; };
const HOW = `h(U.Select, { label: 'How', value: 'By phone', width: 'full', options: ['In person', 'By phone', 'In writing'] })`;
const STRETCH = [ROW(SM('Estimate miles', '', 'route')), `h('p', { className: 'small', role: 'status' }, 'The map splits the 500 miles left at Des Moines, Iowa: 200 driven and 300 left.')`, CREDIT];
const STEPSS = COLS([
  S('The broker found a carrier', DLG('The broker found a carrier', 'Give the load', [IN('Carrier', 'Granite Haul'), G2(IN('Its price', '$1,600.00', HINT('Comes out of the load’s pay.')), IN('Phone', '555-0166', 'optional: true')), IN('Expected at the receiver', '2026-12-29T07:00', DT()), `h(U.Checkbox, { label: 'This isn’t one of our drivers or MCs', checked: true, required: true })`, P('The broker pays the carrier from the load’s pay. Don’t add it as a rate cut too.'), P('By miles it is $2,500.00. The $900.00 saved goes to Sam Rivera unless you change it.', 1)], { size: 'sm' })),
  S('Record what you asked the broker', DLG('Record what you asked', 'Save', [IN('You asked for', '$800.00'), IN('When', '2026-12-28T15:20', DT()), P('The workspace doesn’t write to the broker. Call or email them yourself.', 1)], { size: 'sm' })),
  S('Record the broker’s answer', DLG('What did the broker say?', 'Save answer', [`h(U.RadioGroup, { label: 'Answer', value: 'y', options: [{ value: 'y', label: 'Agreed' }, { value: 'r', label: 'Refused' }] })`, G2(IN('They agreed to', '$500.00', HINT('You asked for $800.00.')), IN('Who agreed', 'Lee Park')), IN('When', '2026-12-28T16:10', DT())], { size: 'sm' })),
  S('Mark as delivered', DLG('Mark as delivered?', 'Mark as delivered', [IN('When it was delivered', '2026-12-29T07:20', `${DT()}, ${HINT('Due Dec 29, 8:00 AM, so it is on time.')}`), P('The recovery group gets a message. Next, you check and approve the amounts.', 1)], { size: 'sm' })),
  S('Recovery driver stopped too', DLG('Jo Kim stopped too', 'Find another driver', [`h(U.Select, { label: 'What happened?', value: 'Truck or trailer problem', width: 'full', options: ['Truck or trailer problem'] })`, G2(IN('City and state', 'Des Moines, IA'), IN('Miles Jo drove', '200')), ...STRETCH, IN('Jo’s pay for those miles', '$1,200.00', HINT('200 of the 500 miles they agreed to. You can change it.'))], { size: 'sm' })),
  S('Driver didn’t go', DLG('Jo Kim didn’t go?', 'Find another driver', [P('Use this only if Jo never drove with the load. Jo gets no miles and no pay here, and the recovery goes back to Finding a driver.'), WHY('Why', 'Changed their mind before leaving')], { size: 'sm' })),
  S('First driver can continue', DLG('Sam Rivera can continue?', 'Sam continues', [IN('Expected at the receiver', '2026-12-29T07:30', DT()), IN('Truck', '112'), `h(U.Checkbox, { label: 'Sam has enough driving hours left', required: true, error: 'Ask Sam about driving hours, then tick this.' })`], { size: 'sm' })),
  S('Mark as not delivered', DLG('Mark as not delivered?', 'Mark as not delivered', [WHY('What happened to the load?', 'The receiver refused it'), P('The recovery group gets a message. Next, you add what the broker won’t pay and approve the amounts.', 1)], { size: 'sm', danger: 1 })),
  S('Mark as not needed', DLG('Mark LR-0015 as not needed?', 'Mark as not needed', [P('This is final and can’t be undone. If the driver stops again, report it again.'), WHY('Why', 'Air line fixed. Kai is driving again')], { size: 'sm', danger: 1 })),
  S('Put back to On the way', DLG('Put it back to On the way?', 'Put it back', [P('For a load marked as delivered or not delivered by mistake. The message already sent to the group stays.'), WHY('Why', 'Marked the wrong recovery')], { size: 'sm' })),
  S('First driver stopped again', DLG('Sam Rivera stopped again', 'Find another driver', [`h(U.Select, { label: 'What happened?', value: 'Truck or trailer problem', width: 'full', options: ['Truck or trailer problem'] })`, G2(IN('City and state', 'Des Moines, IA'), IN('Miles Sam drove in all', '700')), ...STRETCH], { size: 'sm' })),
  S('Clear a note', DLG('Clear this note?', 'Clear note', [P('The text is removed for good. The history says you cleared it.'), WHY('Why', 'Medical details')], { size: 'sm', danger: 1 })),
  S('Reopen the amounts', DLG('Reopen the amounts?', 'Reopen', [P('The approved amounts are kept. You approve again when the new ones are right, and tell the driver again.'), WHY('Why', 'Hotel bill came late')], { size: 'sm' })),
  S('Record that Sam was told', DLG('Sam Rivera was told', 'Save', [P('Sam gets $2,040.00. Costs taken off: $960.00, of which the broker pays $500.00.'), IN('When', '2026-12-29T09:10', DT()), HOW, `h(U.Checkbox, { label: 'Sam disputes it', checked: true })`, `h(U.Textarea, { label: 'What Sam said', rows: 2, value: 'Says the parking was not theirs.', hint: 'No medical details.' })`], { size: 'sm' })),
  S('Add note', DLG('Add note', 'Add note', [`h(U.Textarea, { label: 'Note', rows: 2, value: 'Receiver opens at 6 AM.', hint: 'No medical details, card numbers or amounts.' })`, `h(U.Checkbox, { label: 'Dispatch, team leads and Safety can see this', description: 'Not ticked, only recovery managers, the GM and administrators see it.' })`], { size: 'sm' })),
  S('Receipts', DLG('Receipts: Tow, $600.00', 'Add receipt', [`h('ul', { className: 'pl' }, h('li', null, h('div', { className: 'top' }, ${LK('Tow receipt 1.pdf')}, ${SM('Clear', 'Tow receipt 1')}), h('span', { className: 'muted' }, 'Riley Stone · Dec 28, 5:00 PM')))`, P('A PDF or photos, up to 5. Clear asks why and can’t be undone.', 1)], { size: 'sm', cancel: 'Close' })),
  S('New load recovery, without a report', DLG('New load recovery', 'Start load recovery', [`h(U.Select, { label: 'Driver', value: 'Kai Lund', width: 'full', options: ['Kai Lund'], hint: 'The same questions as Report a stopped load come next.' })`, G2(IN('Load’s price', '', 'optional: true'), IN('Whole trip, miles', '', 'optional: true')), P('You become its recovery manager. The recovery group gets a message.', 1)], { size: 'sm' })),
  S('A tick is missing', DLG('Give the load to Jo Kim', 'Give the load', [`h(U.Checkbox, { label: 'Jo has enough driving hours left', required: true, error: 'Ask Jo about driving hours, then tick this.' })`, `h(U.Checkbox, { label: 'The broker agreed to the change', required: true, error: 'Ask the broker, then tick this.' })`, `h(U.Checkbox, { label: 'The truck’s owner agreed', required: true, error: 'Ask the owner, then tick this.', description: 'Only when Jo drives a truck owner’s truck.' })`], { size: 'sm' })),
]);

// 8. States -----------------------------------------------------------------------------------------------------------------
const STATES = COLS([
  S('The first driver owes', `h(U.Card, { title: 'LR-0012 · Lee Marsh' }, ${LED([['Pay by miles', '', '', '$2,500.00'], ['Costs Lee Marsh pays', '', '', '−$3,200.00'], ['Lee Marsh owes', '', '', '$700.00', 1]], true)}, ${P('The workspace doesn’t collect it. Whoever pays the drivers does.', 1)})`),
  S('A second recovery driver', `h(U.Card, { title: 'Who gets what' }, ${LED([['Sam Rivera', 'First driver, 500 miles. Pays Jo’s extra $200.00', '', '$2,300.00'], ['Jo Kim', 'Stopped after 200 of 500 miles. $1,200.00 of the $3,000.00 agreed, less a $300.00 repair they pay', '', '$900.00'], ['Drew Patel', 'Took over at Des Moines, IA. 300 miles', '', '$1,500.00']], true)}, ${P('Jo Kim (stopped) can now be chosen under Who pays.', 1)})`),
  S('The load was not delivered', `h(U.Card, { title: 'Not delivered, 500 miles nobody drove' }, ${LED([['The broker’s rate cut', '', '', '$5,000.00'], ['Miles nobody drove', 'Half the trip. Nobody was going to be paid for it', '', '−$2,500.00'], ['Left to pay, by the first driver', '', '', '$2,500.00', 1], ['Sam Rivera gets', '$2,500.00 by miles, less $2,500.00', '', '$0.00', 1]], true)})`),
  S('Some of the broker’s money is left', `h(U.Card, { title: 'More money from the broker, $1,200.00' }, h('div', { className: 'stack' }, ${LED([['Pays Sam Rivera’s costs', '', '', '$960.00'], ['Left', '', '', '$240.00', 1]], true)}, ${G2(`h(U.Select, { label: 'Left: $240.00, goes to', value: 'Company', width: 'full', options: ['Company', 'Sam Rivera', 'Jo Kim'] })`, IN('Why', 'Covers part of the tow'))}))`),
  S('Before approving, something is missing', `h(U.Card, { title: h('span', null, 'Amounts ', ${B('warning', 'Draft')}) }, ${SUM([['Sam Rivera gets', '—', 'First driver'], ['Jo Kim gets', '$3,400.00', 'Recovery driver']])}, h('div', { className: 'next miss' }, h('b', null, 'Add these before you approve'), h('ul', null, h('li', null, ${LK('The load’s price')}), h('li', null, ${LK('Miles: 500 + 400 is 100 less than the whole trip')}), h('li', null, ${LK('Why the company pays the tow')}))))`),
  S('Less than pay by miles', `h(U.Card, { title: 'Costs' }, ${LED([['Saved on Jo Kim’s pay', 'Agreed $2,200.00, by miles $2,500.00', '', '−$300.00']], true)}, ${P('Sam Rivera gets the $300.00 unless you choose someone else.', 1)})`),
  S('The driver can’t continue', AL('warning', 'Check before taking money from this driver', 'Charging a driver who was sick, out of hours or felt unsafe may break US rules. Ask the company’s lawyer if you aren’t sure.')),
  S('Approve', `h('div', { className: 'dlgbg' }, h(U.Dialog, { title: 'Approve the amounts?', size: 'sm', cancelLabel: 'Cancel', actions: ${BTN('Approve amounts')} }, h('div', { className: 'next' }, ${P('Sam Rivera gets $2,040.00, Jo Kim gets $3,400.00 and the company pays $600.00.')}, ${P('This finishes the recovery. No money moves. You can still add a late bill with Reopen the amounts.')})))`),
  S('Approve, while the broker hasn’t answered', `h('div', { className: 'dlgbg' }, h(U.Dialog, { title: 'Approve without the broker’s answer?', size: 'sm', cancelLabel: 'Wait', actions: ${BTN('Approve amounts')} }, ${P('You asked for $800.00 on Dec 28. If they agree later, reopen the amounts and add it.')}))`),
  S('After Copy amounts', AL('success', 'Copied', 'Send it to whoever pays the drivers.')),
  S('Reopened for a late bill', AL('warning', 'Reopened Dec 31, 2026: hotel bill came late', 'The amounts approved Dec 29 are kept. Approve again when the new ones are right.')),
  S('A note, and one cleared', `h(U.Card, { title: 'History' }, h('ul', { className: 'pl' }, h('li', null, h('div', { className: 'top' }, h('b', null, 'Note'), ${SM('Clear note', 'Dec 28, 4:52 PM')}), h('span', null, 'Receiver opens at 6 AM.'), h('span', { className: 'muted' }, 'Riley Stone · Dec 28, 4:52 PM')), h('li', null, h('b', null, 'Note cleared by Riley Stone'), h('span', null, 'Why: medical details'), h('span', { className: 'muted' }, 'Dec 28, 4:40 PM'))))`),
  S('Someone can’t be chosen', AL('danger', 'Jo Kim is on hold', 'Ask Safety, or choose another driver.'), AL('danger', 'Pat Vale can’t drive Truck 112', 'It is a semi, and Pat has no CDL. Choose another driver.'), AL('danger', 'Drew Patel is already on LR-0013', 'Choose another driver.'), AL('danger', 'Truck 112 is out of service', 'Ask Safety, or have the driver bring their own truck.')),
  S('Can’t be put back', AL('danger', 'Jo Kim is now on LR-0020', 'So this can’t go back to On the way.')),
  S('Only part of the miles is cut', `h(U.Card, { title: 'Not delivered, 500 miles nobody drove' }, h('div', { className: 'stack' }, ${LED([['Miles nobody drove', '', '', '$2,500.00'], ['The broker’s rate cut', '', '', '−$1,000.00'], ['Left', '', '', '$1,500.00', 1]], true)}, ${G2(`h(U.Select, { label: 'Left: $1,500.00, goes to', value: 'Company', width: 'full', options: ['Company', 'Sam Rivera'] })`, IN('Why', 'Sam is paid for 500 miles'))}))`),
  S('Already reported, or changed meanwhile', AL('info', 'This load is already reported: LR-0014', 'Open it and add what you know as a note.', 'Open LR-0014'), AL('danger', 'This changed since you opened it', 'Reload the page and try again.')),
  S('No file storage', AL('warning', 'Receipts can’t be added yet', 'File storage isn’t set up. Everything else works.')),
  S('An accident with a claim', `h(U.Card, { title: 'Insurance claim' }, h('div', { className: 'next' }, ${P('Claim C-0021. Claim status: Open')}, ${P('The claim has a $1,000.00 rate cut and charges this driver. Add only what isn’t there, so Lee doesn’t pay twice for one thing.')}))`),
  S('Price and miles, before the estimate', MILES0),
  S('While the map answers, and when places change', `h('p', { className: 'small', role: 'status' }, 'Estimating miles…')`, AL('warning', 'The places changed', 'Estimate again, or type the miles.')),
  S('The map and the rate confirmation differ', AL('warning', 'The map’s route is 1,600 miles, but you typed 1,000', 'Check the places and the miles.')),
  S('No whole trip typed yet', AL('info', 'The map’s whole trip is 1,010 miles', 'Use the miles on the rate confirmation if you have them.', 'Use 1,010 miles')),
  S('A place the map can’t use', AL('warning', 'We couldn’t find Lincon, NE', 'Check the spelling, or type the miles.'), AL('danger', 'Type a city and state, or a ZIP', 'Like Lincoln, NE. Leave out streets and names of places.')),
  S('The map doesn’t answer', AL('warning', 'Miles can’t be estimated right now', 'Type them, or use Open map.')),
  S('The company keeps a percent', G2(IN('Pay agreed for the 500 miles', '$4,000.00'), IN('Company keeps, %', '35', 'optional: true')), `h('p', { className: 'small', role: 'status' }, 'Company keeps $1,400.00. Jo Kim gets $2,600.00, plus empty miles.')`, `h(U.Card, { title: 'How Jo Kim’s amount is worked out' }, ${LED([['Pay agreed', '', '', '$4,000.00'], ['Company keeps 35%', '', '', '−$1,400.00'], ['Jo Kim gets', '', '', '$2,600.00', 1]], true)}, ${P('By miles it is $2,500.00, so Sam Rivera pays the other $1,500.00 and gets $1,000.00.', 1)})`),
  S('A carrier found by the broker', `h(U.Card, { title: 'Recovery driver', actions: ${SM('Edit', 'carrier')} }, ${DL([['Carrier', 'Granite Haul, found by the broker'], ['Phone', TEL('555-0166')], ['Expected', 'Dec 29, 7:00 AM'], ['Price', '$1,600.00, paid by the broker from the load’s pay']])})`, AL('danger', 'Jo Kim is one of our drivers', 'Choose Add a driver you asked.')),
  S('Nothing open', `h(U.EmptyState, { icon: 'route', title: 'No open load recoveries', description: 'Reports from Dispatch, team leads and Safety show here.' })`),
]);

// 9. Where else it shows ----------------------------------------------------------------------------------------------------
const ELSE = COLS([
  S('The recovery group in Telegram', `h(U.TelegramPreview, { chat: 'Load recovery', group: true, messages: [{ title: 'New load recovery LR-0014', text: 'Truck 112, Lincoln, NE. Delivery due Dec 29, 8:00 AM.', time: '2:31 PM', button: 'Open LR-0014' }, { title: 'LR-0014: the load was delivered', text: 'Truck 112', time: '7:36 AM', button: 'Open LR-0014' }, { title: 'LR-0011: the load was not delivered', text: 'Truck 77', time: '4:12 PM', button: 'Open LR-0011' }] })`, P('Never a name, why the driver stopped, the exact place, amounts or phone numbers.', 1)),
  S('Claims, for the claims manager (later)', AL('info', '1 accident has no claim yet', 'LR-0012 · Lee Marsh, Truck 415, Dec 26, 2026.', ROW(SM('Start claim', 'LR-0012'), `h(U.DropdownMenu, { triggerIcon: 'ellipsis', label: 'More actions: LR-0012', align: 'end', items: [{ label: 'Link an open claim', icon: 'link' }, { label: 'No claim needed', icon: 'ban' }] })`)), DLG('Link an open claim', 'Link claim', [`h(U.Select, { label: 'Open claims of Lee Marsh', value: 'C-0021 · Dec 26, 2026 · Joliet, IL', width: 'full', options: ['C-0021 · Dec 26, 2026 · Joliet, IL'] })`], { size: 'sm' })),
  S('The driver’s page in Safety (later)', `h(U.Card, { title: 'Load recoveries', flush: true }, h('ul', { className: 'pl' }, h('li', null, h('div', { className: 'top' }, h('b', null, 'LR-0014'), ${DONE}), h('span', null, 'Dec 28, 2026 · Truck or trailer problem'), h('span', { className: 'muted' }, 'Couldn’t deliver. Jo Kim took the load.')), h('li', null, h('div', { className: 'top' }, h('b', null, 'LR-0006'), ${DONE}), h('span', null, 'Nov 12, 2026 · Accident'), h('span', { className: 'muted' }, 'Took the load from Robin Cole.'))))`, P('No amounts.', 1)),
  S('Dispatch › Drivers, a driver’s menu', `h(U.DropdownMenu, { label: 'More actions: Kai Lund', triggerLabel: 'More actions', defaultOpen: true, items: [{ label: 'Change dispatcher', icon: 'users' }, { label: 'Report a stopped load', icon: 'route' }] })`, `h('div', { style: { height: 90 } })`),
]);

// 10. Phones ----------------------------------------------------------------------------------------------------------------
const LISTPH = SHELL(['Load recovery'], `h(U.PageHeader, { title: 'Load recovery', actions: ${BTN('New load recovery', "icon: 'plus'")} }),
  h(U.Select, { label: 'Show', value: 'Open (4)', width: 'full', options: ['Open (4)'] }),
  h(U.Input, { label: 'Search', value: '', placeholder: 'Driver, load or broker', width: 'full' }),
  h(U.Card, { flush: true }, h('ul', { className: 'pl' }, ${ROWS.map(r => `h('li', null, h('div', { className: 'top' }, h('b', null, ${T(`${r[0]} · ${r[2]}`)}), ${r[8]}), h('span', null, ${T(`${r[3]} · ${r[4]} ${r[5]}`)}), h('span', { className: 'muted' }, ${T(`Load ${LOADS[r[0]][0]} · ${LOADS[r[0]][2]}`)}), h('span', { className: 'muted' }, ${T(r[7].startsWith('Delivered') ? r[7] : `Due ${r[6]}`)}), h('span', { className: 'muted' }, ${T(r[9])}))`).join(', ')}))`);

module.exports = [
  page('LoadRecoveryListScreen', 1366, 760, 'Every open recovery, new reports first, then by when the load is due', LIST),
  page('LoadRecoveryReportScreen', 1024, 1140, 'Dispatch, a team lead or Safety reports a stopped load', REPORT),
  page('LoadRecoveryNewScreen', 1366, 800, 'A new report, before a recovery manager starts it', NEWP),
  page('LoadRecoveryStartedScreen', 1366, 1060, 'Just started: nobody asked, no price and miles yet', STARTP),
  page('LoadRecoveryMilesScreen', 1024, 1000, 'Price and miles: three places, and the map estimates the miles driven and left', MILESP),
  page('LoadRecoveryFindScreen', 1366, 1480, 'Finding a driver: who was asked, what to offer, and more money asked from the broker', FINDP),
  page('LoadRecoveryAddDriverScreen', 1024, 900, 'Writing down a driver you called, and what they said', ADD),
  page('LoadRecoveryAgreeScreen', 1024, 1000, 'Giving the load to a driver: pay, empty miles, hours and the broker', AGREE),
  page('LoadRecoveryOnTheWayScreen', 1366, 1240, 'Another driver has the load, and the estimate so far', WAYP),
  page('LoadRecoveryAmountsScreen', 1366, 2250, 'Delivered: the draft of who gets and pays what, to approve', APPROVE),
  page('LoadRecoveryEditScreen', 1366, 2160, 'Editing the amounts: miles, pay, costs, who pays and the broker’s money, with the result beside them', EDIT),
  page('LoadRecoveryFinishedScreen', 1366, 2150, 'Finished, after a late bill: approved again, with the earlier approval kept', FINP),
  page('LoadRecoveryStepsScreen', 1366, 5060, 'The question each step asks', STEPSS),
  page('LoadRecoveryStatesScreen', 1366, 4160, 'Every other case: the driver owes, a second recovery driver, not delivered, what is missing, refusals', STATES),
  page('LoadRecoveryReadersScreen', 1366, 760, 'What Dispatch sees: the same list with no amounts', READERS),
  page('LoadRecoveryReaderCaseScreen', 1366, 900, 'A recovery as Dispatch, a team lead or Safety sees it', READCASE),
  page('LoadRecoveryElsewhereScreen', 1366, 970, 'The Telegram group, Claims, the driver’s Safety page and Dispatch', ELSE),
  page('LoadRecoveryListPhoneScreen', 390, 1200, 'The list on a phone', LISTPH),
  page('LoadRecoveryReportPhoneScreen', 390, 1300, 'Reporting on a phone', REPORT),
  page('LoadRecoveryNewPhoneScreen', 390, 1200, 'A new report on a phone', NEWPH),
  page('LoadRecoveryFindPhoneScreen', 390, 2500, 'Finding a driver on a phone', FINDPH),
  page('LoadRecoveryOnTheWayPhoneScreen', 390, 2350, 'On the way, on a phone', WAYPH),
  page('LoadRecoveryAmountsPhoneScreen', 390, 3300, 'The amounts on a phone', AMTPH),
  page('LoadRecoveryMilesPhoneScreen', 390, 1380, 'Estimating the miles on a phone', MILESP),
  page('LoadRecoveryEditPhoneScreen', 390, 844, 'Editing the amounts on a phone: the result and Save stay in view', EDIT),
];
