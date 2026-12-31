// Section 103 (drawn Dec 31, 2026, for approval; rules sheet docs/workflow/sheets/section-103-rows-open.md): pressing anywhere on a
// table row opens its record. Built pages otherwise. Fictional people, example.test and 555-01xx only.
const from = (file, name) => require(file).find(p => p.name === name);
const GLANCE = from('./pages43.cjs', 'GlanceTableScreen'), PHONE = from('./pages67.cjs', 'DispatchersPhoneShowScreen'), WINDOW = from('./pages106.cjs', 'TaskWindowBoardScreen'), GM = from('./pages60.cjs', 'GmRoleScreen');
const G = 'Rows open their record';
const T = text => `'${String(text).replace(/'/g, '’')}'`;
// The hand is drawn, so a still picture shows where the mouse is.
const HAND = 'url("data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 viewBox=%270 0 24 24%27%3E%3Cpath d=%27M8 11V4.5a1.5 1.5 0 0 1 3 0V10m0-.5V8.6a1.5 1.5 0 0 1 3 0V10m0-.4a1.5 1.5 0 0 1 3 0V11m0-.4a1.5 1.5 0 0 1 3 0V15a7 7 0 0 1-7 7h-1.2a7 7 0 0 1-5.5-2.7L3.6 15a1.6 1.6 0 0 1 2.4-2.1L8 14.6%27 fill=%27white%27 stroke=%27black%27 stroke-width=%271.4%27 stroke-linejoin=%27round%27/%3E%3C/svg%3E")';
const CSS = `
.uo-table tbody tr:hover{background:transparent}.uo-table tbody tr.is-clickable:hover,.uo-table tbody tr.is-hov{background:var(--accent)}
.uo-table tbody tr.is-off{cursor:default}
.rn{display:inline-block;color:var(--foreground);font-weight:500;text-decoration:none}.is-hov .rn:not(:has(.uo-person)):not(:has(.pair)),.is-hov .rn .pair>span:first-child,.is-hov .rn .uo-person__name,.is-hov .nm__name{text-decoration:underline;text-underline-offset:4px}
.is-foc .rn,.is-foc .nm__name{outline:2px solid var(--ring);outline-offset:3px;border-radius:4px}.uo-table tbody tr.is-foc{background:var(--accent)}
.hand{position:relative;display:inline-block}.hand::after{content:'';position:absolute;right:-6px;bottom:-16px;width:26px;height:26px;background:${HAND} center/contain no-repeat;pointer-events:none;z-index:2}
.sel{background:var(--primary);color:var(--primary-foreground)}
.bts{display:flex;gap:var(--space-2);justify-content:flex-end}
.pair{display:grid;gap:2px}
.parts{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:var(--space-6);align-items:start}.parts>section{display:grid;gap:var(--space-2);align-content:start;min-width:0}.parts h3{margin:0;font:600 15px/22px var(--font-sans)}.parts>section>p{margin:0;font:400 14px/20px var(--font-sans);color:var(--muted-foreground);min-height:40px}
.which{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:var(--space-6);align-items:start}
.chv{display:inline-block;width:8px;height:8px;border:solid var(--muted-foreground);border-width:1.75px 1.75px 0 0;transform:rotate(45deg);margin-right:4px}.uo-table td.is-chev{width:32px}
.quiet{display:flex;gap:var(--space-2);align-items:center;border:1px dashed var(--border);border-radius:6px;padding:4px 8px}
.note{margin:0;font:400 13px/20px var(--font-sans);color:var(--muted-foreground)}
@media (max-width:640px){.parts,.which{grid-template-columns:minmax(0,1fr)}
.uo-table--stack tbody tr.is-clickable{grid-template-columns:minmax(0,1fr) auto 20px;position:relative;min-height:56px}
.uo-table--stack tbody tr.is-clickable::after{content:'';grid-column:3;grid-row:1;align-self:start;margin-top:12px;justify-self:end;width:8px;height:8px;border:solid var(--muted-foreground);border-width:1.75px 1.75px 0 0;transform:rotate(45deg);margin-right:4px}
.uo-table--stack td.is-action{grid-column:1/-1;grid-row:auto;justify-content:flex-start;padding-top:var(--space-2)}.uo-table--stack td.is-action .bts{justify-content:flex-start;width:100%}.uo-table--stack td.is-action .uo-btn{min-height:40px;flex:1}
.uo-table--stack td.is-empty,.uo-table--stack td.is-chev{display:none}.uo-table--stack td.is-top{grid-column:1/-1;padding-top:var(--space-1)}.uo-table--stack td.is-top::before{display:none}
.pc2{position:relative}.pc2__top{padding-right:28px}.pc2::before{content:'';position:absolute;right:20px;top:26px;width:8px;height:8px;border:solid var(--muted-foreground);border-width:1.75px 1.75px 0 0;transform:rotate(45deg)}.pc2.is-hov{background:var(--accent)}.phbar{display:grid;gap:var(--space-3);padding:var(--space-4)}}`;
const page = (name, width, height, subtitle, body, base = GM, more = '') => ({ name, group: G, width, height, subtitle, body, style: base.style + CSS + more, pre: base.pre });
const shell = (active, user, crumbs, body, nav = 'WS_NAV') => `h(Shell, { active: '${active}', sections: ${nav}, user: ${user}, crumbs: [${crumbs.map(c => `{ label: ${T(c)} }`).join(', ')}] },
  ${body})`;
// One table drawn here, because each row has its own state: off (nothing to open), hov, foc.
const TABLE = (caption, cols, rows, foot) => `h('div', { className: 'uo-table-wrap' }, h('table', { className: 'uo-table uo-table--stack' }, h('caption', { className: 'uo-sr-only' }, ${T(caption)}),
  h('thead', null, h('tr', null, ${cols.map(c => `h('th', { scope: 'col', className: '${c.right ? 'is-right ' : ''}${c.hide ? `uo-hide-${c.hide}` : ''}' }, ${c.sr ? `h('span', { className: 'uo-sr-only' }, ${T(c.label)})` : T(c.label)})`).join(', ')})),
  h('tbody', null, ${rows.map(row => `h('tr', { className: '${row.state === 'off' ? 'is-off' : 'is-clickable'}${row.state === 'hov' ? ' is-hov' : row.state === 'foc' ? ' is-foc' : ''}' }, ${cols.map((c, i) => `h('td', { ${c.sr || !i ? '' : `'data-label': ${T(c.label)}, `}className: '${i ? '' : 'is-primary '}${c.right ? 'is-right ' : ''}${c.arrow ? 'is-chev ' : c.sr ? 'is-action ' : ''}${c.top ? 'is-top ' : ''}${c.hide ? `uo-hide-${c.hide} ` : ''}${row.cells[i] === 'null' ? 'is-empty' : ''}' }, ${row.cells[i]})`).join(', ')})`).join(',\n    ')}))${foot ? `, h('div', { className: 'uo-table__foot' }, ${foot})` : ''})`;
const LINK = (name, second) => `h('a', { href: '#', className: 'rn' }, h(U.Person, { name: ${T(name)}${second ? `, secondary: ${T(second)}` : ''} }))`;
const PLAIN = (name, second) => `h(U.Person, { name: ${T(name)}${second ? `, secondary: ${T(second)}` : ''} })`;
const A = text => `h('a', { href: '#', className: 'rn' }, ${T(text)})`;
const TWO = (a, b) => `h('div', { className: 'pair' }, h('span', null, ${T(a)}), h('span', { className: 'small muted' }, ${T(b)}))`;
const TXT = (text, cls = '') => `h('span', { className: '${cls}' }, ${T(text)})`;
const BADGE = (tone, label) => `h(U.Badge, { tone: '${tone}', dot: true }, ${T(label)})`;
const BTN = (label, about, variant = 'outline') => `h(U.Button, { size: 'sm', variant: '${variant}', 'aria-label': ${T(`${label} ${about}`)} }, ${T(label)})`;
const BTNS = (...list) => `h('div', { className: 'bts' }, ${list.join(', ')})`;
const CARD = body => `h(U.Card, { flush: true }, ${body})`;
const HEAD = (title, description, action) => `h(U.PageHeader, { title: ${T(title)}${description ? `, description: ${T(description)}` : ''}${action ? `, actions: h(U.Button, { icon: 'plus' }, ${T(action)})` : ''} })`;
const PHBAR = (tabs, on, search) => `h('div', { className: 'phbar' }, h(U.Field, { label: 'Show' }, h(U.Select, { value: '${on}', options: [${tabs.map(([label, count], i) => `{ value: '${i}', label: ${T(count === undefined ? label : `${label} (${count})`)} }`).join(', ')}] })), h(U.Input, { 'aria-label': ${T(search)}, icon: 'search', size: 'sm', placeholder: ${T(search)} }))`;
const ARROW = "h('span', { className: 'chv', 'aria-hidden': true })", ARROWCOL = { label: 'Opens the record', sr: true, right: true, arrow: true };
const BAR = (tabs, on, search, phone) => phone ? PHBAR(tabs, on, search) : `h(U.FilterBar, { statuses: [${tabs.map(([label, count], i) => `{ key: '${i}', label: ${T(label)}${count === undefined ? '' : `, count: ${count}`} }`).join(', ')}], status: '${on}', searchLabel: ${T(search)}, query: '' })`;

// 1. The rule on a real list: Dispatchers, the mouse over the second row's MC. ---------------------------------------------------
const LIST = GLANCE.body;
const listCss = '.uo-table tbody tr:nth-child(2){background:var(--accent)}.uo-table tbody tr:nth-child(2) .nm__name{text-decoration:underline;text-underline-offset:4px}.uo-table tbody tr:nth-child(2) td:nth-child(2){position:relative}.uo-table tbody tr:nth-child(2) td:nth-child(2)::after{content:"";position:absolute;right:8px;bottom:8px;width:26px;height:26px;background:' + HAND + ' center/contain no-repeat}';

// 2. What each press does. --------------------------------------------------------------------------------------------------------
const PCOLS = [{ label: 'Account' }, { label: 'Company' }, { label: 'Actions', sr: true, right: true }];
const mini = (state, cells) => CARD(TABLE('Example', PCOLS, [{ state, cells }]));
const EA = BTNS(BTN('Edit', 'Northwind DAT'), BTN('Archive', 'Northwind DAT', 'ghost'));
const PART = (title, text, body) => `h('section', null, h('h3', null, ${T(title)}), h('p', null, ${T(text)}), ${body})`;
const N = A('Northwind DAT'), CO = TXT('Northwind Freight');
const PARTS = shell('lists', 'ADMIN', ['Rows open their record', 'What each press does'], `${HEAD('What each press does', 'The same on every list whose rows open.')}, h('div', { className: 'parts' },
  ${PART('Nothing pressed yet', 'The name is the link, as today.', mini('', [N, CO, EA]))},
  ${PART('The mouse is on the row', 'The row is highlighted, the name underlined, and a press opens it. With Ctrl, or the middle button, it opens in a new tab.', mini('hov', [N, `h('span', { className: 'hand' }, 'Northwind Freight')`, EA]))},
  ${PART('With the keyboard', 'Tab goes to the name, then to the buttons. Enter opens it. The row is highlighted too, so it is easy to find.', mini('foc', [N, CO, EA]))},
  ${PART('Selecting text to copy', 'Dragging over text selects it and never opens the record.', mini('', [N, `h('span', null, 'Northwind ', h('span', { className: 'sel' }, 'Freight'))`, EA]))},
  ${PART('On a button', 'Edit opens Edit. A press just beside the buttons does nothing, so a near miss never opens the record.', mini('', [N, CO, BTNS(`h('span', { className: 'hand' }, ${BTN('Edit', 'Northwind DAT')})`, BTN('Archive', 'Northwind DAT', 'ghost'))]))},
  ${PART('Phone, email and Copy', 'They keep their own job. The space around them, shown dashed here, does nothing either.', CARD(TABLE('Example', [{ label: 'Name' }, { label: 'Contact' }, { label: 'Status' }], [{ state: '', cells: [A('Casey Hart'), `h('span', { className: 'quiet' }, h('a', { href: '#' }, '(202) 555-0142'), h('span', { role: 'img', 'aria-label': 'Copy the number' }, h(U.Icon, { name: 'copy', size: 'sm' })))`, BADGE('success', 'Active')] }])))},
  ${PART('A Status badge', 'It is part of the row, so a press on it opens the record.', CARD(TABLE('Example', [{ label: 'Claim' }, { label: 'Driver' }, { label: 'Status' }], [{ state: 'hov', cells: [A('C-0042 · Cargo'), TXT('Kai Lund'), `h('span', { className: 'hand' }, ${BADGE('warning', 'Filed with insurer')})`] }])))},
  ${PART('A row that doesn’t open', 'No link, no highlight, no hand and no arrow. Today every row is highlighted, even these.', CARD(TABLE('Example', [{ label: 'Applicant' }, { label: 'Submitted' }, { label: 'Status' }], [{ state: 'off', cells: [PLAIN('lee.park@example.test', 'Awaiting submission'), TXT('Not submitted', 'muted'), BADGE('neutral', 'Draft')] }])))})`);

// 3. Applications: the row replaces Review. ----------------------------------------------------------------------------------------
const APPS = [['Sam Rivera', 'Northwind Freight', 'Dec 21, 2026', 'SUBMITTED', 'Taylor Brooks', '4f1c09ab'], ['Casey Morgan', 'Independent', 'Dec 22, 2026', 'RESUBMITTED', 'Not provided', '90be27d1'], ['Morgan Ellis', 'Northwind Freight', 'Dec 24, 2026', 'SUBMITTED', 'Taylor Brooks', 'c27a55e0'], ['Riley Chen', 'Lakeside Carriers', 'Dec 28, 2026', 'APPROVED', 'Jordan Lee', '1d83f6b4']];
const mail = name => name.toLowerCase().replace(' ', '.') + '@example.test';
const APPLICATIONS = phone => shell('applications', 'MGR', ['Onboarding', 'Applications'], `${HEAD('Applications', 'Applications from dispatchers you invited. Correction drafts stay private until resubmitted.', 'Create invitation')}, ${CARD(`${BAR([['Awaiting review', 3], ['Changes requested', 1], ['Approved', 98], ['Rejected', 14], ['All']], 4, 'Search name, email, MC or reference', phone)},
  ${TABLE('Dispatcher applications', [{ label: 'Applicant' }, { label: 'Employment' }, { label: 'Reference' }, { label: 'Submitted' }, { label: 'Status' }, { label: 'Last updated' }, ARROWCOL], [...APPS.map(([name, mc, day, status, lead, ref], i) => ({ state: i === 1 && !phone ? 'hov' : '', cells: [LINK(name, mail(name)), i === 1 && !phone ? `h('span', { className: 'hand' }, ${TWO(mc, `Team lead: ${lead}`)})` : TWO(mc, `Team lead: ${lead}`), TXT(ref, 'mono'), TXT(day, 'muted'), `h(U.StatusBadge, { status: '${status}' })`, TXT(day, 'muted'), ARROW] })),
    { state: 'off', cells: [PLAIN('lee.park@example.test', 'Awaiting submission'), TWO('Not provided', 'Team lead: Not provided'), TXT('b6e0713c', 'mono'), TXT('Not submitted', 'muted'), BADGE('neutral', 'Draft'), TXT('Dec 29, 2026', 'muted'), 'null'] }], 'h(U.Pagination, { page: 1, pageCount: 1, pageSize: 25, total: 5 })')}`)}`);

// 4. Existing drivers with missing details: a button that only opened the page becomes plain words. ------------------------------------
const SAFETY = "[{ items: [{ key: 'home', label: 'Home', icon: 'layout-dashboard' }] }, { label: 'Safety', items: [{ key: 'sdrivers', label: 'Drivers', icon: 'truck', count: 2 }, { key: 'units', label: 'Units', icon: 'route' }, { key: 'expiring', label: 'Expiring documents', icon: 'calendar-clock' }, { key: 'consents', label: 'Forms and letters', icon: 'file-pen-line' }] }]";
const MISSING = shell('sdrivers', 'SMGR', ['Safety', 'Drivers'], `${HEAD('Drivers', 'Drivers Safety is onboarding or has onboarded. A driver starts as a lead; only cleared drivers can be assigned to a dispatcher.', 'Add driver lead')}, ${CARD(`${BAR([['Waiting for you', 2], ['Open', 12], ['Leads', 3], ['Screening', 4], ['Awaiting decision', 2], ['Getting ready', 3], ['Missing details', 5], ['More']], 6, 'Search name, phone, email or Safety person')},
  ${TABLE('Existing drivers with missing details', [{ label: 'Driver' }, { label: 'Missing' }, { label: 'Next step' }, { label: 'Catch-up link' }, { label: 'Safety Manager' }, ARROWCOL], [
    ['Kai Lund', 'Company driver', 'Paper file 6 of 9 · no scans', 'Send catch-up link', TXT('Not sent', 'muted')],
    ['Ali Moss', 'Owner-operator', 'Last yearly review not recorded', 'Record review', BADGE('success', 'Done')],
    ['Sam Rivera', 'Company driver', 'Scans sent, waiting for a check', 'Check scans', BADGE('info', 'Sent')],
    ['Noor Hale', 'Company driver', 'Paper file 7 of 9', 'Finish the paper file', BADGE('success', 'Done')],
    ['Remy Voss', 'Owner-operator', 'No scans', 'Check the catch-up link', BADGE('info', 'Sent')]].map(([name, type, text, next, link], i) => ({ state: i === 1 ? 'hov' : '', cells: [LINK(name, type), TXT(text), i === 1 ? `h('span', { className: 'hand' }, ${T(next)})` : TXT(next), link, TXT('Drew Patel'), ARROW] })))}`)}`, SAFETY);

// 4b. A status on its own line on a phone: Claims.
const CLAIM = (no, kind, who, when) => `h('a', { href: '#', className: 'rn' }, h('span', { className: 'pair' }, h('span', null, ${T(`${no} · ${kind}`)}), h('span', { className: 'small muted' }, ${T(who)}), h('span', { className: 'small muted' }, ${T(when)})))`;
const CLAIMS = shell('claims', 'ADMIN', ['Insurance', 'Claims'], `${HEAD('Claims', 'Cargo, auto liability and our own trucks and trailers: what happened, what it needs, who paid and whether the driver is charged.', 'New claim')}, ${CARD(`${BAR([['Open and filed', 3]], 0, 'Search claims', true)},
  ${TABLE('Claims', [{ label: 'Claim' }, { label: 'Status', top: true }], [
    { state: 'hov', cells: [CLAIM('C-0042', 'Cargo', 'Kai Lund, truck 118 · Northwind Freight', 'Happened Dec 18, 2026 · Not decided'), BADGE('warning', 'Filed with insurer')] },
    { state: '', cells: [CLAIM('C-0041', 'Auto liability', 'Ali Moss, truck 204 · Lakeside Carriers', 'Happened Dec 9, 2026 · Not charged'), `h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: 6 } }, ${BADGE('info', 'Open')}, ${BADGE('warning', 'No change in 30 days')})`] },
    { state: '', cells: [CLAIM('C-0039', 'Our truck or trailer', 'Sam Rivera, truck 131 · Northwind Freight', 'Date not recorded · Not decided'), BADGE('info', 'Open')] }])}`)}`);

// 5. Rows with buttons: promotions. ----------------------------------------------------------------------------------------------------
const PROMOS = phone => shell('promotions', 'MGR', ['Dispatch', 'Promotions'], `${HEAD('Promotions', 'Supports and updaters becoming dispatchers: team leads’ requests, and promotions managers make from a person’s page (More actions › Promote). Approving starts their IT setup.')}, ${CARD(`${BAR([['Waiting', 2], ['Approved', 5], ['Declined', 1], ['All', 8]], 3, 'Search name, dispatcher or team', phone)},
  ${TABLE('Promotion requests', [{ label: 'Person' }, { label: 'Team' }, { label: 'Why' }, { label: 'Status' }, { label: 'Actions', sr: true, right: true }], [
    { state: phone ? '' : 'hov', cells: [LINK('Morgan Pike', 'Support for Casey Hart'), TWO('Falcon', 'Northwind Freight'), phone ? TWO('Books loads alone since October.', 'by Taylor Brooks · Dec 28') : `h('div', { className: 'pair' }, h('span', { className: 'hand' }, 'Books loads alone since October.'), h('span', { className: 'small muted' }, 'by Taylor Brooks · Dec 28'))`, BADGE('warning', 'Waiting'), BTNS(BTN('Approve', 'Morgan Pike', 'primary'), BTN('Decline', 'Morgan Pike', 'ghost'))] },
    { state: '', cells: [LINK('Lee Park', 'Updater for Riley Santos'), TWO('Osprey', 'Lakeside Carriers'), TWO('Covered two dispatchers in November.', 'by Jordan Lee · Dec 29'), BADGE('warning', 'Waiting'), BTNS(BTN('Approve', 'Lee Park', 'primary'), BTN('Decline', 'Lee Park', 'ghost'))] },
    { state: '', cells: [LINK('Sky Martin', 'Support for Jamie Fox'), TWO('Falcon', 'Northwind Freight'), TWO('Ready for their own drivers.', 'by Taylor Brooks · Dec 12'), BADGE('success', 'Approved'), TXT('IT setup started', 'small muted')] }])}`)}`);

// 6 and 7. IT tasks: the row opens the window, and closing it comes back to the row. ---------------------------------------------------
const TASKS = (state, hand) => shell('it', 'ADMIN', ['IT', 'IT tasks'], `${HEAD('IT tasks', 'Accounts to set up, suspend, restore and remove. Each task has a due date; overdue ones come first.')}, ${CARD(`${BAR([['Overdue', 1], ['Due today', 2], ['Open', 5], ['Finished', 11], ['All', 16]], 2, 'Search name, email or MC')},
  ${TABLE('IT tasks', [{ label: 'Person' }, { label: 'Task' }, { label: 'MC' }, { label: 'Progress' }, { label: 'Status' }, { label: 'Due or updated' }], [
    { state: '', cells: [LINK('Casey Hart', 'casey.hart@example.test'), BADGE('danger', 'Removal'), TXT('Northwind Freight'), TXT('4 of 6'), BADGE('info', 'In progress'), BADGE('danger', 'Overdue 1 day')] },
    { state, cells: [LINK('Riley Stone', 'Lakeside Carriers'), BADGE('warning', 'Close account'), hand ? `h('span', { className: 'hand' }, 'Lakeside Carriers')` : TXT('Lakeside Carriers'), TXT('1 of 3'), BADGE('info', 'In progress'), BADGE('warning', 'Due today')] },
    { state: '', cells: [LINK('Taylor Brooks', 'taylor.brooks@example.test'), BADGE('info', 'Setup'), TXT('Northwind Freight'), TXT('2 of 7'), BADGE('info', 'In progress'), TXT('Due Jan 4', 'muted')] },
    { state: 'off', cells: [PLAIN('Jordan Lee', 'New team lead, Osprey'), BADGE('info', 'Sign-in'), TXT('Lakeside Carriers'), `h(U.Button, { size: 'sm', variant: 'outline' }, 'Create sign-in')`, BADGE('neutral', 'Not started'), TXT('Due Jan 4', 'muted')] }])}`)}`);
const FRONT = WINDOW.body.slice(WINDOW.body.indexOf("h('div', { className: 'over' }"));
const WITH_WINDOW = TASKS('', false).replace(/\)\s*$/, `,\n  ${FRONT}`);

// 9. Every list, yes or no. ------------------------------------------------------------------------------------------------------------
const LISTS = (title, description, head, rows) => `h(U.Card, { title: ${T(title)}, description: ${T(description)}, flush: true }, ${TABLE(title, head.map(label => ({ label })), rows.map(cells => ({ state: 'off', cells: cells.map((c, i) => TXT(c, i ? 'muted' : 'strong')) })))})`;
const WHICH = shell('dashboard', 'ADMIN', ['Rows open their record', 'Which lists'], `${HEAD('Which lists', 'Every table in the workspace whose rows could open something.')}, h('div', { className: 'which' },
  ${LISTS('The row opens', 'The name is a link: the row opens the same place.', ['List', 'Opens'], [
    ['Dispatch: Dispatchers, Promotions', 'The person'], ['Supports and updaters on a dispatcher’s page', 'The person'], ['Dispatch: Teams', 'The team, as today'], ['Announcements', 'The announcement'], ['Onboarding: Applications', 'The application'],
    ['IT tasks, shown as a list', 'The task, in its window'], ['Load board accounts; who uses one', 'The account; the person'], ['Settings: Google and RingCentral connections', 'The connection'],
    ['Safety: Drivers, Units (Trucks, Trailers, Owners)', 'The driver, unit or owner'], ['Safety: Expiring documents, Safety home', 'The driver or unit named'],
    ['Insurance: Claims, Driver charges', 'The claim'], ['Reports › Insurance: Loss run', 'The claim'], ['Insurance: Company documents', 'The MC’s documents'], ['Load recovery', 'The recovery'], ['View only: Dispatchers, Teams, Safety drivers, Expiring documents', 'The view-only page']])},
  ${LISTS('The row doesn’t open', 'Its links and buttons work as today. It no longer lights up under the mouse.', ['List', 'Why'], [
    ['Staff accounts, Accounts register › People, IT guides', 'To decide: their button opens a window'], ['Dispatchers › Paperwork', 'Its rows mix ticking, Review and links to send'], ['Expiring documents › year-end permits', 'Rows are for ticking'],
    ['Accounts register › Needs attention, Company emails, RingCentral numbers', 'Buttons record changes, and a row can name several people'], ['Compared with Google and RingCentral', 'The same'],
    ['Invitations', 'No page of its own; the reference opens the application'], ['Policies, MCs and job titles', 'Only Edit and Archive'], ['Dispatch: Drivers, My team', 'No page for these people; buttons assign or ask'],
    ['Security, Locks, Trusted devices', 'A menu of actions'], ['Telegram groups, alert routes', 'Settings, not records'], ['Keeping records, System health', 'Nothing to open'], ['Needs you, the morning plan', 'The button says what to do'],
    ['Possible matches on an application', 'A press would leave the review'], ['Claims Claude missed', 'The row is a message; its Open button stays'], ['View only: Units', 'No links'], ['Documents, dates and history on a record', 'Buttons open the file']])})`);

const phoneBody = PHONE.body.replace(/,\s*h\('div', \{ className: 'stack-sm' \}, h\('h3', null, 'On a phone'\)[\s\S]*$/, ')').replace("h('div', { className: 'pc2' }", "h('div', { className: 'pc2 is-hov' }");
module.exports = [
  page('RowsOpenListScreen', 1440, 1020, 'Dispatchers: press anywhere on the row and the person opens. Phone, email and Copy still do their own job', LIST, GLANCE, listCss),
  page('RowsOpenPartsScreen', 1366, 1080, 'What each press does: on the row, on or beside a button, on Phone and Copy, on a Status, with the keyboard, and while selecting text', PARTS),
  page('RowsOpenApplicationsScreen', 1366, 700, 'Applications: an arrow in place of the Review button. One not submitted yet has nothing to open, so it has no arrow', APPLICATIONS(false)),
  page('RowsOpenNextStepScreen', 1366, 680, 'Drivers with missing details: the buttons only opened the driver’s page, so they become a plain Next step and an arrow', MISSING),
  page('RowsOpenButtonsScreen', 1366, 560, 'Promotions: Approve and Decline stay, and the rest of the row opens the person', PROMOS(false)),
  page('RowsOpenTasksScreen', 1366, 600, 'IT tasks: the row opens the task. A sign-in task has only its button, so its row doesn’t open', TASKS('hov', true)),
  page('RowsOpenWindowScreen', 1440, 1000, 'The task opens in its window, as the name’s link does today', WITH_WINDOW, WINDOW),
  page('RowsOpenBackScreen', 1366, 600, 'After closing the window: the same place in the list, with the row it came from highlighted', TASKS('foc', false)),
  page('RowsOpenWhichScreen', 1440, 1300, 'Every list: which rows open, and which don’t and why', WHICH),
  page('RowsOpenPhoneScreen', 390, 1080, 'Dispatchers on a phone: an arrow says the card opens. Call, Email and Telegram keep their own buttons', phoneBody, PHONE),
  page('RowsOpenApplicationsPhoneScreen', 390, 1460, 'Applications on a phone: the whole row is the target, and one with nothing to open has no arrow', APPLICATIONS(true)),
  page('RowsOpenButtonsPhoneScreen', 390, 1200, 'Rows with buttons on a phone: the buttons stand on their own line, 40px high, away from the arrow', PROMOS(true)),
  page('RowsOpenClaimsPhoneScreen', 390, 800, 'Claims on a phone: the Status moves under the text, so the arrow doesn’t squeeze it, and a press on it opens the claim', CLAIMS),
];
