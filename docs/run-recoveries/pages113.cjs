// Section 102 (slice 1 approved Dec 31, 2026; slice 2, View Load recovery, for approval; rules sheet docs/workflow/sheets/section-102-run-recoveries.md): a tick on a staff
// account, so a team lead can also run load recoveries. Load recovery's own pages are the built ones. Fictional people and numbers only.
const LR = require('./pages109.cjs'), AT = name => LR.find(p => p.name === name), GM = require('./pages60.cjs').find(p => p.name === 'GmRoleScreen');
const G = 'Can also run load recoveries', LEAD = 'Taylor Brooks';
const T = text => `'${String(text).replace(/'/g, '’')}'`;
const SUBS = '.rolef{margin:-68px 0 36px 312px;max-width:220px}.rolef select{width:100%;min-height:32px;padding:0 var(--space-2);border:1px solid var(--border);border-radius:var(--radius-md);background:var(--card);color:var(--foreground);font:400 14px/20px var(--font-sans)}@media (max-width:640px){.rolef{margin:0 var(--space-3) var(--space-4);max-width:none}.rolef select{min-height:44px}}.uo-dialog ul.bl{margin:4px 0 0;padding-left:18px;display:grid;gap:2px}.also{display:grid;gap:var(--space-2)}.also>p{margin:0 0 0 30px}.pw{display:flex;flex-wrap:wrap;gap:var(--space-3);align-items:center;justify-content:space-between;padding:var(--space-3);border:1px solid var(--border);border-radius:var(--radius-md)}.pw p{margin:0}.two2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:var(--space-4)}.two2>*{min-width:0}.own{margin-top:var(--space-4)}.also>p:empty{display:none}.sts{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:var(--space-5);align-items:start;padding:var(--space-6)}.sts ul.bl{margin:4px 0 0;padding-left:18px;display:grid;gap:2px}.inc{margin:4px 0 0 30px}.vws{display:flex;flex-wrap:wrap;gap:4px}@media (max-width:640px){.sts{grid-template-columns:minmax(0,1fr);padding:var(--space-4)}.two2{grid-template-columns:minmax(0,1fr)}}';
const PRE = LR[0].pre + `
var TLR = { name: '${LEAD}', role: 'Team lead' };
var TLR_NAV = [{ items: [{ key: 'team', label: 'My team', icon: 'users' }, { key: 'tdrivers', label: 'Drivers', icon: 'truck' }, { key: 'ann', label: 'Announcements', icon: 'megaphone' }, { key: 'lr', label: 'Load recovery', icon: 'route', count: 2 }, { key: 'reports', label: 'Reports', icon: 'trending-up' }] }];`;
const page = (name, width, height, subtitle, body, from = LR[0]) => ({ name, group: G, width, height, subtitle, body, style: from.style + SUBS, pre: from === GM ? GM.pre : PRE });

// 1. Staff accounts ---------------------------------------------------------------------------------------------------------
const IN = (label, value) => `h(U.Input, { label: ${T(label)}, value: ${T(value)}, width: 'full' })`, SEL = (label, value, hint) => `h(U.Select, { label: ${T(label)}, value: ${T(value)}, width: 'full', options: [${T(value)}]${hint ? `, hint: ${T(hint)}` : ''} })`;
const TWO = (a, b) => `h('div', { className: 'two2' }, ${a}, ${b})`, P = (text, cls = 'small muted') => `h('p', { className: '${cls}' }, ${T(text)})`;
const PRICE = 'See the price, what each driver is paid, phones, the exact place and receipts.', RUN = 'Run recoveries and approve the amounts, as a recovery manager does.', EVERY = 'See every team’s recoveries, not only their own team’s.', WHY = 'See why a driver can’t continue, which can be about their health.';
const TICK = (on, after, gives = [EVERY, PRICE, WHY, RUN]) => `h('div', { className: 'also' }, h(U.Checkbox, { label: 'Can also run load recoveries', checked: ${on}, 'aria-describedby': 'run-after', description: h('span', null, 'They keep their role. In Load recovery they can also:', h('ul', { className: 'bl' }, ${gives.map(line => `h('li', null, ${T(line)})`).join(', ')})) }), h('p', { className: 'small muted', id: 'run-after', role: 'status' }, ${T(after || '')}))`;
const NEEDS = 'Two-step verification is required for this. ', SET = NEEDS + 'After you save, Taylor is asked to sign in again and set it up.', NAMED = 'Taylor is still named on 2 open recoveries. Another recovery manager, the GM or an administrator can press Become its recovery manager on each.';
const VIEWS = `h('fieldset', { className: 'uo-fieldset' }, h('legend', { className: 'uo-label' }, 'Also view, read only'), h('p', { className: 'uo-hint' }, 'They can open these pages but change nothing there.'), h('div', { className: 'stack' }, h(U.Checkbox, { label: 'Dispatch', description: 'Teams, dispatchers and the drivers they work with.' }), h(U.Checkbox, { label: 'Safety', description: 'Drivers, units and expiring documents.' }), h(U.Checkbox, { label: 'Company documents', description: 'Each MC’s MC certificate, W-9, COI and NOA, for carrier setup with brokers.' })))`;
const PASSWORD = `h('div', { className: 'pw' }, h('div', null, h('p', { className: 'strong' }, 'Password'), ${P('Forgotten, or the first one was lost? Create a new one to send them.')}), h(U.Button, { size: 'sm', variant: 'outline', icon: 'key-round' }, 'Reset password'))`;
const EDIT = (on, after) => `h(U.Dialog, { title: 'Edit ${LEAD}', actions: h(U.Button, null, 'Save changes') }, h('div', { className: 'stack' },
  ${TWO(IN('First name', 'Taylor'), IN('Last name', 'Brooks'))}, ${IN('Email', 'taylor.brooks@example.test')}, ${TWO(SEL('Role', 'Team lead'), SEL('Status', 'Active'))},
  ${SEL('Team lead’s dispatcher record', `${LEAD} · leads Falcon`, 'They see and act only for the team this dispatcher leads. Changing it ends their sessions.')},
  ${TICK(on, after)}, ${VIEWS}, ${PASSWORD},
  h(U.Alert, { tone: 'warning' }, 'Changing the email, role or status ends this user’s existing sessions; name changes do not.')))`;
const PEOPLE = [['Alex Morgan', 'System administrator', ''], ['Reese Taylor', 'General manager', ''], [LEAD, 'Team lead', 'Falcon', 1], ['Jordan Lee', 'Team lead', 'Osprey'], ['Riley Stone', 'Recovery manager', ''], ['Avery Quinn', 'Dispatch manager', '']];
const ACCOUNTS = (people, role, dialog) => `h(Shell, { active: 'users', sections: WS_NAV, user: ADMIN, crumbs: [{ label: 'Admin' }, { label: 'Staff accounts' }] },
  h(U.PageHeader, { title: 'Staff accounts', description: 'People who can sign in to the workspace. Applicants don’t need accounts.', actions: h(U.Button, { icon: 'plus' }, 'Add staff member') }),
  h(U.FilterBar, { statuses: [{ key: 'a', label: 'Active', count: 6 }, { key: 'i', label: 'Inactive', count: 1 }, { key: 'l', label: 'All', count: 7 }], status: 'a', searchLabel: 'Search name or email', query: '' }), h('div', { className: 'rolef' }, h('select', { className: 'uo-select', 'aria-label': 'Role', defaultValue: ${T(role)} }, h('option', null, ${T(role)}))),
  h(U.Card, { flush: true }, h(U.Table, { caption: 'Internal staff accounts', columns: [{ key: 'n', label: 'Name' }, { key: 'r', label: 'Role' }, { key: 'v', label: 'Also views' }, { key: 's', label: 'Status' }, { key: 'x', label: 'Actions', srOnly: true, align: 'right' }],
    rows: [${people.map(([name, what, team, runs]) => `{ n: h(U.Person, { name: ${T(name)}, secondary: ${T(`${name.toLowerCase().replace(' ', '.')}@example.test`)} }), r: h('div', null, h('div', null, ${T(what)}), ${team ? `h('div', { className: 'small muted' }, ${T(team)})` : 'null'}, ${runs ? "h('div', { className: 'small muted' }, 'Also runs load recoveries')" : 'null'}), v: h('span', { className: 'muted' }, '—'), s: h(U.StatusBadge, { status: 'ACTIVE' }), x: h(U.Button, { size: 'sm', variant: 'outline', 'aria-label': ${T(`Edit ${name}`)} }, 'Edit') }`).join(', ')}] }))${dialog ? `, ${dialog}` : ''})`;

// 2. What the team lead sees: the recovery manager's own pages, in their menu ---------------------------------------------------
const MINE = (name) => AT(name).body.split('LR_NAV').join('TLR_NAV').replace('user: LR,', 'user: TLR,').split('Riley Stone').join(LEAD);

// 3. The tick's other states ---------------------------------------------------------------------------------------------------
const ST = (title, role, body) => `h(U.Card, { title: ${T(title)} }, h('div', { className: 'stack' }, ${SEL('Role', role)}, ${body}))`, GONE = (...lines) => `h('div', { role: 'status' }, h(U.Alert, { tone: 'info' }, ${T(lines.join(' '))}))`;
const STATES = `h('div', { className: 'sts' }, ${[
  ST('Never ticked: only what it adds', 'Team lead', TICK(false)),
  ST('Ticked, and they already use two-step', 'Team lead', TICK(true, NEEDS + 'Taylor already uses it.')),
  ST('Dispatch manager: they see every team already', 'Dispatch manager', TICK(false, '', [PRICE, WHY, RUN])),
  ST('Safety: they see the reason already', 'Safety Manager', TICK(false, '', [PRICE, RUN])),
  ST('Add staff member', 'Team lead', TICK(true, NEEDS + 'They set it up when they first sign in.')),
  ST('Changed to a role that can’t have it', 'IT specialist', GONE('Taylor will no longer run load recoveries.', NAMED)),
  ST('Changed to a role that includes it', 'Recovery manager', GONE('Load recovery is included in this role.')),
].join(', ')})`;

// 4. Slice 2: Load recovery as one more tick of Also view, read only -------------------------------------------------------------
const LR_LINES = ['Each load whose driver stopped: what went wrong, which can be an accident or a police stop, where, the driver and truck, who has it now, when it is due and its status.', 'The recovery manager, who reported it, and the history.'];
const NEVER = `h(U.Alert, { tone: 'info', title: 'Never part of view-only access' }, h('ul', { className: 'bl' }, ${['Personal email and phone, legal names, SSNs and application answers.', 'ID photos, signed documents and scans, unless Also photos or Also document scans is ticked.', 'MVRs, PSP reports and return-to-duty papers, whatever is ticked.', 'Drug and alcohol test results, which stay with the Safety Director and the driver’s Safety Manager.', 'A load recovery’s price, pay and every other amount, phones, exact place, offers, broker’s answer and receipts, and why a driver can’t continue.', 'Reasons and notes staff wrote, applications, IT tasks, exports and every change.'].map(line => `h('li', null, ${T(line)})`).join(', ')}))`;
const OTHERS = `h(U.Checkbox, { label: 'Dispatch', description: 'Teams, dispatchers and the drivers they work with.' }), h(U.Checkbox, { label: 'Safety', description: 'Drivers, units and expiring documents.' }), h(U.Checkbox, { label: 'Company documents', description: 'Each MC’s MC certificate, W-9, COI and NOA, for carrier setup with brokers.' })`;
const VIEW_LR = `h(U.Checkbox, { label: 'Load recovery', checked: true, description: h('span', null, 'Loads whose driver can’t deliver them.', h('ul', { className: 'bl' }, ${LR_LINES.map(line => `h('li', null, ${T(line)})`).join(', ')})) })`;
const CASEY = `h(U.Dialog, { title: 'Edit Casey Nguyen', actions: h(U.Button, null, 'Save changes') }, h('div', { className: 'stack' },
  ${TWO(IN('First name', 'Casey'), IN('Last name', 'Nguyen'))}, ${IN('Email', 'casey.nguyen@example.test')}, ${TWO(SEL('Role', 'IT specialist'), SEL('Status', 'Active'))},
  h('fieldset', { className: 'uo-fieldset' }, h('legend', { className: 'uo-label' }, 'Also view, read only'), h('p', { className: 'uo-hint' }, 'They can open these pages but change nothing there.'), h('div', { className: 'stack' }, ${OTHERS}, ${VIEW_LR})),
  ${NEVER},
  ${P('Two-step verification is required for anyone who can view another department. Casey already uses it.')}, ${PASSWORD},
  h(U.Alert, { tone: 'warning' }, 'Changing the email, role or status ends this user’s existing sessions; name changes do not.')))`;
const VPRE = PRE + `
var LR_VIEWER = { name: 'Casey Nguyen', role: 'IT specialist' };
var LR_VIEWER_NAV = [{ items: [{ key: 'it', label: 'IT tasks', icon: 'monitor', count: 3 }] }, { label: 'Load recovery · view only', items: [{ key: 'lr', label: 'Load recovery', icon: 'route' }] }];`;
const VO = "h(U.Badge, { tone: 'neutral', icon: 'eye' }, 'View only')";
const must = (text, from, to) => { if (text.split(from).length !== 2) throw new Error(`The readers’ screen changed: ${String(from).slice(0, 60)}`); return text.replace(from, () => to); };
const VIEWED = name => AT(name).body.split('DM_NAV').join('LR_VIEWER_NAV').replace('user: DM,', 'user: LR_VIEWER,').replace("{ label: 'Dispatch' }, ", '');
const VLIST = must(must(VIEWED('LoadRecoveryReadersScreen'), 'Loads whose driver can’t deliver them: another driver, and who pays for what.', 'Loads whose driver can’t deliver them, and who has them now.'), ", actions: h(U.Button, { icon: 'plus' }, 'Report a stopped load')", `, badge: ${VO}`).replace("'3 drivers asked'", "''");
const LOOK = `h(U.Alert, { tone: 'info', title: 'You can look, not change' }, 'Amounts, phones, receipts, notes and reasons stay with the people who run load recoveries. To report a stopped load, tell Dispatch or a recovery manager.'), h('p', { className: 'own' }, h('a', { className: 'uo-link', href: '#' }, 'Back to Load recovery'))`;
const VCASE = name => must(must(must(VIEWED(name), ", actions: [h(U.Button, { key: 'n', icon: 'plus' }, 'Add note')]", ''), "badge: h(U.Badge, { tone: 'info', dot: true }, 'On the way')", `badge: h('div', { className: 'row' }, h(U.Badge, { tone: 'info', dot: true }, 'On the way'), ${VO})`), "{ label: 'Note', value: 'Trailer axle failed. The load is fine.' }, ", '').replace("'You · Dec 28, 2:31 PM'", "'Avery Quinn · Dec 28, 2:31 PM'").replace(/\)\s*$/, `, h('div', { className: 'own' }, ${LOOK}))`);
const viewed = (...args) => ({ ...page(...args), pre: VPRE });
// The other states: a team lead with and without slice 1's tick, View only with this tick alone, all four departments in the list, and nothing open.
const INCL = text => `h('div', null, h(U.Checkbox, { label: 'Load recovery', checked: true, disabled: true, description: 'Included in their role.' }), ${text ? P(text, 'small muted inc') : 'null'})`;
const ALSO = body => `h('fieldset', { className: 'uo-fieldset' }, h('legend', { className: 'uo-label' }, 'Also view, read only'), h('div', { className: 'stack' }, ${body}))`;
const FOUR = `h('div', { className: 'vws' }, ${['Dispatch', 'Safety', 'Company documents', 'Load recovery'].map(name => `h(U.Badge, { tone: 'neutral' }, ${T(name)})`).join(', ')})`;
const VSTATES = `h('div', { className: 'sts' }, ${[
  ST('Team lead without the tick above', 'Team lead', ALSO(INCL('For the loads of their own team only. To see every team’s, tick Can also run load recoveries.'))),
  ST('Team lead who can also run load recoveries', 'Team lead', ALSO(INCL('Every team’s, because they can also run load recoveries.'))),
  ST('View only, with this tick alone', 'View only', `h('fieldset', { className: 'uo-fieldset' }, h('legend', { className: 'uo-label' }, 'Departments they can view'), h('p', { className: 'uo-hint' }, 'Choose at least one. They change nothing anywhere.'), h('div', { className: 'stack' }, ${['Dispatch', 'Safety', 'Company documents'].map(name => `h(U.Checkbox, { label: ${T(name)} })`).join(', ')}, ${VIEW_LR}))`),
  `h(U.Card, { title: 'Staff accounts: Also views, all four' }, h('div', { className: 'stack' }, h(U.Person, { name: 'Casey Nguyen', secondary: 'IT specialist' }), ${FOUR}))`,
  `h(U.Card, { title: 'Nothing open' }, h(U.EmptyState, { icon: 'route', title: 'No open load recoveries', description: 'Loads show here when a driver can’t deliver them.' }))`,
  `h(U.Card, { title: 'A page outside what they can view' }, h(U.EmptyState, { icon: 'eye', title: 'This page isn’t part of what you can view', description: 'You can read load recoveries, without amounts. Applications, IT tasks and personal details stay with the people who work on them. An administrator can tell you more.', action: h(U.Button, { variant: 'outline', icon: 'arrow-left' }, 'Back to Load recovery') }))`,
].join(', ')})`;

module.exports = [
  page('RunRecoveriesTickScreen', 1366, 1500, 'Staff accounts: Taylor stays a Team lead and is given the tick', ACCOUNTS(PEOPLE, 'Every role', EDIT(true, SET)), GM),
  page('RunRecoveriesOffScreen', 1366, 1500, 'The tick is taken away: what happens to the recoveries they run', ACCOUNTS(PEOPLE, 'Every role', EDIT(false, `When you save, Load recovery shows Taylor only what a team lead sees. ${NAMED}`)), GM),
  page('RunRecoveriesStatesScreen', 1366, 1100, 'What the window says in every other case: never ticked, two-step already on, other roles, a new account, a changed role', STATES, GM),
  page('RunRecoveriesAccountsScreen', 1366, 560, 'The list says who also runs load recoveries, and the Recovery manager filter finds them', ACCOUNTS([PEOPLE[2], PEOPLE[4]], 'Recovery manager'), GM),
  page('RunRecoveriesListScreen', 1366, 760, 'What Taylor sees then: My team stays, and Load recovery has every recovery, the amounts, its number and New load recovery', MINE('LoadRecoveryListScreen')),
  page('RunRecoveriesApproveScreen', 1366, 2630, 'Taylor approves the amounts, as every recovery manager does', MINE('LoadRecoveryAmountsScreen')),
  page('RunRecoveriesTickPhoneScreen', 390, 1900, 'The tick on a phone', ACCOUNTS(PEOPLE, 'Every role', EDIT(true, SET)), GM),
  page('RunRecoveriesListPhoneScreen', 390, 1100, 'Load recovery on the team lead’s phone', MINE('LoadRecoveryListPhoneScreen')),
  page('RunRecoveriesViewTickScreen', 1366, 1560, 'Slice 2, for approval: Load recovery is one more tick of Also view, read only', ACCOUNTS([...PEOPLE.slice(0, 5), ['Casey Nguyen', 'IT specialist', '']], 'Every role', CASEY), GM),
  page('RunRecoveriesViewStatesScreen', 1366, 1400, 'Slice 2: team leads, a View only account, every department ticked, nothing open, and a page outside it', VSTATES, GM),
  viewed('RunRecoveriesViewListScreen', 1366, 760, 'Slice 2: what someone with the view-only tick sees, every recovery without amounts and with nothing to press', VLIST),
  viewed('RunRecoveriesViewCaseScreen', 1366, 1000, 'Slice 2: a recovery, view only', VCASE('LoadRecoveryReaderCaseScreen')),
  page('RunRecoveriesViewTickPhoneScreen', 390, 1960, 'Slice 2: the view-only tick on a phone', ACCOUNTS([...PEOPLE.slice(0, 5), ['Casey Nguyen', 'IT specialist', '']], 'Every role', CASEY), GM),
  viewed('RunRecoveriesViewCasePhoneScreen', 390, 1540, 'Slice 2: a recovery on a phone, view only', VCASE('LoadRecoveryReaderCasePhoneScreen')),
];
