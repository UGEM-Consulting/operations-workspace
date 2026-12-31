// Section 102 (drawn Dec 31, 2026, for approval; rules sheet docs/workflow/sheets/section-102-run-recoveries.md): a tick on a staff
// account, so a team lead can also run load recoveries. Load recovery's own pages are the built ones. Fictional people and numbers only.
const LR = require('./pages109.cjs'), AT = name => LR.find(p => p.name === name), GM = require('./pages60.cjs').find(p => p.name === 'GmRoleScreen');
const G = 'Can also run load recoveries', LEAD = 'Taylor Brooks';
const T = text => `'${String(text).replace(/'/g, '’')}'`;
const SUBS = '.rolef{margin:-40px 0 var(--space-6) 312px;max-width:220px}.rolef select{width:100%;min-height:32px;padding:0 var(--space-2);border:1px solid var(--border);border-radius:var(--radius-md);background:var(--card);color:var(--foreground);font:400 14px/20px var(--font-sans)}@media (max-width:640px){.rolef{margin:0 var(--space-3) var(--space-4);max-width:none}.rolef select{min-height:44px}}.uo-dialog ul.bl{margin:4px 0 0;padding-left:18px;display:grid;gap:2px}.also{display:grid;gap:var(--space-2)}.also>p{margin:0 0 0 30px}.pw{display:flex;flex-wrap:wrap;gap:var(--space-3);align-items:center;justify-content:space-between;padding:var(--space-3);border:1px solid var(--border);border-radius:var(--radius-md)}.pw p{margin:0}.two2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:var(--space-4)}.two2>*{min-width:0}.own{margin-top:var(--space-4)}@media (max-width:640px){.two2{grid-template-columns:minmax(0,1fr)}}';
const PRE = LR[0].pre + `
var TLR = { name: '${LEAD}', role: 'Team lead' };
var TLR_NAV = [{ items: [{ key: 'team', label: 'My team', icon: 'users' }, { key: 'tdrivers', label: 'Drivers', icon: 'truck' }, { key: 'ann', label: 'Announcements', icon: 'megaphone' }, { key: 'lr', label: 'Load recovery', icon: 'route', count: 2 }, { key: 'reports', label: 'Reports', icon: 'trending-up' }] }];`;
const page = (name, width, height, subtitle, body, from = LR[0]) => ({ name, group: G, width, height, subtitle, body, style: from.style + SUBS, pre: from === GM ? GM.pre : PRE });

// 1. Staff accounts ---------------------------------------------------------------------------------------------------------
const IN = (label, value) => `h(U.Input, { label: ${T(label)}, value: ${T(value)}, width: 'full' })`, SEL = (label, value, hint) => `h(U.Select, { label: ${T(label)}, value: ${T(value)}, width: 'full', options: [${T(value)}]${hint ? `, hint: ${T(hint)}` : ''} })`;
const TWO = (a, b) => `h('div', { className: 'two2' }, ${a}, ${b})`, P = (text, cls = 'small muted') => `h('p', { className: '${cls}' }, ${T(text)})`;
const GIVES = ['Every team’s recoveries, not only theirs, with the price and what each driver is paid.', 'Why a driver can’t continue, which can be about their health.', 'They run recoveries and approve the amounts, as a recovery manager does.'];
const TICK = (on, after) => `h('div', { className: 'also' }, h(U.Checkbox, { label: 'Can also run load recoveries', checked: ${on}, description: h('span', null, 'They keep their role. This adds:', h('ul', { className: 'bl' }, ${GIVES.map(line => `h('li', null, ${T(line)})`).join(', ')})) }), ${P(after)})`;
const SET = 'Two-step verification is required for this. Taylor signs in again and sets it up.';
const VIEWS = `h('fieldset', { className: 'uo-fieldset' }, h('legend', { className: 'uo-label' }, 'Also view, read only'), h('p', { className: 'uo-hint' }, 'They can open these pages but change nothing there.'), h('div', { className: 'stack' }, h(U.Checkbox, { label: 'Dispatch', description: 'Teams, dispatchers and the drivers they work with.' }), h(U.Checkbox, { label: 'Safety', description: 'Drivers, units and expiring documents.' }), h(U.Checkbox, { label: 'Company documents', description: 'Each MC’s MC certificate, W-9, COI and NOA, for carrier setup with brokers.' })))`;
const PASSWORD = `h('div', { className: 'pw' }, h('div', null, h('p', { className: 'strong' }, 'Password'), ${P('Forgotten, or the first one was lost? Create a new one to send them.')}), h(U.Button, { size: 'sm', variant: 'outline', icon: 'key-round' }, 'Reset password'))`;
const EDIT = (on, after) => `h(U.Dialog, { title: 'Edit ${LEAD}', actions: h(U.Button, null, 'Save changes') }, h('div', { className: 'stack' },
  ${TWO(IN('First name', 'Taylor'), IN('Last name', 'Brooks'))}, ${IN('Email', 'taylor.brooks@example.test')}, ${TWO(SEL('Role', 'Team lead'), SEL('Status', 'Active'))},
  ${SEL('Team lead’s dispatcher record', `${LEAD} · leads Falcon`, 'They see and act only for the team this dispatcher leads, except in Load recovery with the tick below. Changing it ends their sessions.')},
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
const APPROVE = "h(U.Button, { key: 'a' }, 'Approve amounts'), ";
const NOT_MINE = name => {
  const body = MINE(name);
  if (!body.includes(APPROVE) || !/h\(U\.Stepper, [^)]*\)/.test(body)) throw new Error('The amounts screen changed: its button or steps were not found.');
  return body.replace(APPROVE, '').replace(/h\(U\.Stepper, [^)]*\)/, step => `${step}, h('div', { className: 'own' }, h(U.Alert, { tone: 'info', title: 'Someone else approves these amounts' }, 'This load is from your team, Falcon. Another recovery manager, the GM or an administrator approves it. You can still edit the amounts until then.'))`);
};

module.exports = [
  page('RunRecoveriesTickScreen', 1366, 1500, 'Staff accounts: Taylor stays a Team lead and is given the tick', ACCOUNTS(PEOPLE, 'Every role', EDIT(true, SET)), GM),
  page('RunRecoveriesOffScreen', 1366, 1500, 'The tick is taken away: what happens to the recoveries they run', ACCOUNTS(PEOPLE, 'Every role', EDIT(false, 'When you save, Load recovery shows Taylor only what a team lead sees. Open recoveries keep Taylor’s name until someone presses Become its recovery manager.')), GM),
  page('RunRecoveriesAccountsScreen', 1366, 560, 'The list says who also runs load recoveries, and the Recovery manager filter finds them', ACCOUNTS([PEOPLE[2], PEOPLE[4]], 'Recovery manager'), GM),
  page('RunRecoveriesListScreen', 1366, 760, 'What Taylor sees then: My team stays, and Load recovery has every recovery, the amounts, its number and New load recovery', MINE('LoadRecoveryListScreen')),
  page('RunRecoveriesApproveScreen', 1366, 2630, 'Choice A, recommended: Taylor approves the amounts, as every recovery manager does', MINE('LoadRecoveryAmountsScreen')),
  page('RunRecoveriesOwnTeamScreen', 1366, 2760, 'Choice B: for a load of their own team, someone else approves', NOT_MINE('LoadRecoveryAmountsScreen')),
  page('RunRecoveriesTickPhoneScreen', 390, 1900, 'The tick on a phone', ACCOUNTS(PEOPLE, 'Every role', EDIT(true, SET)), GM),
  page('RunRecoveriesListPhoneScreen', 390, 1100, 'Load recovery on the team lead’s phone', MINE('LoadRecoveryListPhoneScreen')),
  page('RunRecoveriesOwnTeamPhoneScreen', 390, 4560, 'Choice B on a phone', NOT_MINE('LoadRecoveryAmountsPhoneScreen')),
];
