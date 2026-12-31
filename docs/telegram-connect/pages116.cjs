// Section 105 (drawn Dec 31, 2026; rules sheet docs/workflow/sheets/section-105-connect-telegram.md): connecting Telegram at the first
// sign-in, the reminder on the home page, who can't be reached in Staff accounts, and urgent alerts in a group. Fictional people only.
const find = (file, name) => require(file).find(page => page.name === name);
const GM = find('./pages60.cjs', 'GmRoleScreen'), SIGN = find('./pages83.cjs', 'GoogleSetupOfferScreen'), DASH = find('./pages53.cjs', 'DashboardDispatchScreen'), DASH_PHONE = find('./pages53.cjs', 'DashboardDispatchPhoneScreen');
const G = 'Connect Telegram';
const T = text => `'${String(text).replace(/'/g, '’').replace(/\n/g, '\\n')}'`;
const CSS = '.tgq2{display:grid;grid-template-columns:168px minmax(0,1fr);gap:var(--space-5);align-items:center}.tgq2 svg{display:block;width:168px;height:168px;padding:8px;box-sizing:border-box;background:#fff;border:1px solid var(--border);border-radius:var(--radius-md)}.tgq2 ol{margin:0;padding-left:18px;display:grid;gap:6px;font-size:14px;line-height:20px}.wait{display:flex;flex-wrap:wrap;align-items:center;gap:var(--space-2);margin:0;font-size:13px;line-height:20px;color:var(--muted-foreground)}.nts{margin:0;padding-left:18px;display:grid;gap:4px;font-size:13px;line-height:20px;color:var(--muted-foreground)}.stack{display:grid;gap:var(--space-4)}.stack>*{min-width:0}.small{font-size:13px;line-height:20px;margin:0}.muted{color:var(--muted-foreground)}.strong{font:500 14px/20px var(--font-sans);margin:0}.sts{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:var(--space-5);padding:var(--space-6);align-items:start}.sts2{grid-template-columns:repeat(2,minmax(0,1fr))}.acct{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:var(--space-2) var(--space-3);padding:var(--space-3) var(--space-4);border:1px solid var(--border);border-radius:var(--radius-md);background:var(--muted);font:500 14px/20px var(--font-sans)}.rem .uo-alert__body{display:grid;grid-template-columns:minmax(0,1fr) auto;column-gap:var(--space-5);align-items:center}.rem .uo-alert__title,.rem .uo-alert__text{grid-column:1}.rem .uo-alert__actions{grid-column:2;grid-row:1/3;margin:0}.lk__a{display:flex;flex-wrap:wrap;gap:var(--space-2)}.tag{display:inline-flex;align-items:center;gap:4px;height:22px;padding:0 8px;border:1px dashed var(--border);border-radius:var(--radius-md);font:500 12px/16px var(--font-sans);color:var(--muted-foreground);white-space:nowrap}.gap{display:grid;gap:2px;justify-items:start}.pg{display:grid;gap:var(--space-3);align-content:start;justify-items:start}.uo-table .uo-select,.uo-table select{min-width:176px}@media (max-width:1023px){.sts,.sts2{grid-template-columns:minmax(0,1fr);padding:var(--space-4)}}@media (max-width:640px){.rem .uo-alert__body{grid-template-columns:minmax(0,1fr);row-gap:var(--space-2)}.rem .uo-alert__actions{grid-column:1;grid-row:auto}.uo-btn{min-height:40px}}';
const page = (name, width, height, subtitle, body, from = GM) => ({ name, group: G, width, height, subtitle, body, style: from.style + CSS, pre: from.pre });
const P = (text, cls = 'small muted') => `h('p', { className: '${cls}' }, ${T(text)})`, STACK = (...parts) => `h('div', { className: 'stack' }, ${parts.join(', ')})`;
const BTN = (text, more = '') => `h(U.Button, { ${more} }, ${T(text)})`, LI = lines => lines.map(line => `h('li', null, ${T(line)})`).join(', ');
const DLG = (title, description, actions, body, more = '') => `h(U.Dialog, { title: ${T(title)}, description: ${T(description)}, ${more}actions: ${actions} }, ${body})`;

// A drawing that looks like a code to scan. It holds nothing: the squares come from a fixed made-up sequence.
const QR = (() => {
  const n = 25, on = (x, y) => { const c = (a, b) => { const dx = x - a, dy = y - b; if (dx < 0 || dy < 0 || dx > 6 || dy > 6) return null; return dx === 0 || dy === 0 || dx === 6 || dy === 6 || (dx > 1 && dx < 5 && dy > 1 && dy < 5); };
    for (const [a, b] of [[0, 0], [n - 7, 0], [0, n - 7]]) { const v = c(a, b); if (v !== null) return v; if (x >= a - 1 && x <= a + 7 && y >= b - 1 && y <= b + 7) return false; } return (x * 7 + y * 13 + x * y * 3 + ((x ^ y) * 5)) % 11 < 5; };
  let d = ''; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (on(x, y)) d += `M${x} ${y}h1v1h-1z`;
  return `h('svg', { viewBox: '0 0 ${n} ${n}', role: 'img', 'aria-label': 'Code to scan with your phone. It opens the company bot in Telegram.', shapeRendering: 'crispEdges' }, h('path', { d: '${d}', fill: '#111' }))`;
})();

// 1. The step -----------------------------------------------------------------------------------------------------------------------
const FRAME = inner => `h('div', { className: 'signin' }, h('section', { className: 'signin__hero' }, h('div', { className: 'signin__brand' }, h(U.LogoMark, { size: 'lg' }), h('span', null, 'UGEM Consulting')),
  h('div', null, h('p', { className: 'signin__kicker' }, 'UGEM Workspace'), h('h2', { className: 'signin__headline' }, 'People. Processes.', h('br'), 'One workspace.')), h('p', { className: 'signin__foot' }, 'Internal staff workspace')),
  h('section', { className: 'signin__panel' }, h('div', { className: 'signin__form mfa' }, h('div', { className: 'signin__mbrand' }, h(U.LogoMark, null), h('span', null, 'UGEM Workspace')), ${inner})))`;
const ICON = name => `h('span', { className: 'mfa__icon', 'aria-hidden': 'true' }, h(U.Icon, { name: '${name}' }))`;
const DONE = (label, state = 'done') => `h('li', { className: '${state}' }, h(U.Icon, { name: '${state === 'done' ? 'circle-check' : 'circle'}', size: 16 }), ${T(label)})`;
const STEPS = state => `h('ol', { className: 'gsteps', 'aria-label': 'Setting up your account' }, ${DONE('Password')}, ${DONE('Two-step')}, ${DONE('Google')}, ${DONE('Telegram (optional)', state)})`;
const WAITING = (text, button = 'Check now') => `h('p', { className: 'wait' }, h(U.Icon, { name: 'clock', size: 16 }), ${T(text)}, h(U.Button, { size: 'sm', variant: 'ghost' }, '${button}'))`;
const WAIT = WAITING('Waiting for you to press Start…');
const SCANNED = lines => `h('div', { className: 'tgq2' }, ${QR}, h('ol', null, ${LI(lines)}))`, LISTED = lines => `h('ol', { className: 'nts', style: { fontSize: '14px' } }, ${LI(lines)})`;
const SCAN = SCANNED(['Scan this with your phone’s camera.', 'Telegram opens the company bot. Press Start.', 'Come back here. This page notices by itself.']);
const HERE = LISTED(['Press Open Telegram. It opens the company bot.', 'Press Start there.', 'Come back here. This page notices by itself.']);
const PRIVATE = ['The workspace never sees your phone number or your private chats with other people.', 'In Staff accounts, administrators see only whether the bot can reach you.', 'The bot can keep what you write to it, and messages about IT problems and claims in company groups. The staff who work on them, administrators and the GM see your name and Telegram username.'];
const NOTES = `h('ul', { className: 'nts' }, ${LI(PRIVATE)})`;
const OFFER = phone => FRAME(`${STEPS('now')}, ${ICON('send')}, h('h1', { className: 'signin__title' }, 'Get your alerts in Telegram'), h('p', { className: 'muted' }, 'You hear when an application waits for your review, or a team lead asks for a load board seat. These alerts don’t come by email.'),
  h('div', { className: 'stack', style: { marginTop: 'var(--space-5)' } }, ${phone ? HERE : SCAN}, h(U.Button, { size: 'lg', block: true, icon: 'send'${phone ? '' : ", variant: 'outline'"} }, '${phone ? 'Open Telegram' : 'Open Telegram on this computer'}'), ${WAIT},
  h(U.Button, { size: 'lg', block: true, variant: 'ghost' }, 'Skip for now'), ${NOTES})`);
const ACCT = name => `h('div', { className: 'acct' }, h('span', null, ${T(name)}), h(U.Button, { size: 'sm', variant: 'ghost' }, 'Use another account'))`;
const YOURS = 'Your own Telegram should now say Connected. If it doesn’t, press Use another account.';
const CONNECTED = FRAME(`${STEPS('done')}, ${ICON('circle-check')}, h('h1', { className: 'signin__title' }, 'Telegram is connected'), h('p', { className: 'muted' }, ${T(YOURS)}),
  h('div', { className: 'stack', style: { marginTop: 'var(--space-5)' } }, ${ACCT('@avery_example')}, h(U.Button, { size: 'lg', block: true }, 'Continue to the workspace'), ${P('You can disconnect any time in Account security, or by sending /stop to the bot.')})`);

// 2. The reminder on the home page, and its window ---------------------------------------------------------------------------------------
const REM = (title, text, button = 'Connect Telegram', tone = 'warning') => `h(U.Alert, { tone: '${tone}', icon: 'send', className: 'rem', title: ${T(title)}, actions: h(U.Button, { size: 'sm', variant: 'outline' }, '${button}') }, ${T(text)})`;
const MISS = 'You’re missing your Telegram alerts', CANT = 'The bot can’t message you';
const MANAGER = REM(MISS, 'You’d hear when an application waits for your review, or a team lead asks for a load board seat.');
const IT = REM(MISS, 'You’d hear when someone needs IT’s help, or a setup, removal or account waits.');
// The workspace's frame draws it, above the page's own title.
const home = (base, reminder = MANAGER, dialog = '') => { const at = base.body.indexOf('h(U.PageHeader,'); if (at < 0) throw new Error('No page title to put the reminder above.');
  const body = `${base.body.slice(0, at)}${reminder}, ${base.body.slice(at)}`; return dialog ? body.replace(/\)\s*$/, `, ${dialog})`) : body; };
const WINDOW_TEXT = 'You hear when an application waits for your review, or a team lead asks for a load board seat.';
const OPEN = phone => phone ? BTN('Open Telegram', "icon: 'send'") : BTN('Open Telegram on this computer', "variant: 'outline', icon: 'send'");
const CONNECT = phone => DLG('Connect Telegram', WINDOW_TEXT, OPEN(phone), STACK(phone ? HERE : SCAN, WAIT, NOTES), "cancelLabel: 'Close', ");
const UNBLOCK = phone => DLG('Connect Telegram again', 'You blocked the company bot, or that Telegram account was closed.', OPEN(phone), STACK(
  phone ? LISTED(['Press Open Telegram. It opens the company bot.', 'Press Unblock or Restart, then Start if Telegram asks.', 'Come back here. This page notices by itself.']) : SCANNED(['Scan this with your phone’s camera.', 'In Telegram, press Unblock or Restart, then Start if it asks.', 'Come back here. This page notices by itself.']),
  WAITING('Waiting until the bot can reach you…')), "cancelLabel: 'Close', ");
const DONE_WINDOW = DLG('Telegram is connected', YOURS, BTN('Done'), STACK(ACCT('@avery_example'), P('You can disconnect any time in Account security, or by sending /stop to the bot.')));
const BACK = dialog => `h('div', { className: 'dlgbg', style: { padding: 'var(--space-4)' } }, ${dialog})`;
// The window over the page, as staff see it.
const OVER = screen => ({ ...screen, style: `${screen.style}body{position:relative}.uo-overlay{position:absolute;inset:0;min-height:0;z-index:50;align-items:start;padding-top:96px}` });
const CARD = (title, ...body) => `h(U.Card, { title: ${T(title)} }, ${STACK(...body)})`;
const ROLES = `h('div', { className: 'sts sts2' }, ${[
  CARD('Dispatch manager', MANAGER),
  CARD('General manager', REM(MISS, 'You’d hear about Safety reminders, overdue removals and applications waiting for you, and about claims while no claims manager can be reached. Safety reminders reach you only in Telegram.')),
  CARD('IT specialist', IT),
  CARD('System administrator', REM(MISS, 'You’d hear when an administrator account changes or the emergency account signs in, and about IT’s work while no IT specialist can be reached.')),
  CARD('Safety Director and Safety Manager', REM(MISS, 'You’d hear when Insurance asks you to record an accident, or a truck’s Telegram group needs a change. Until you connect, document reminders come by email.')),
  CARD('Insurance and claims manager', REM(MISS, 'You’d hear when a claim report comes in, a claim date is close, or a COI or insurance policy is about to expire.')),
  CARD('Only a backup: a Recovery manager, while alerts go to their group only', REM('Connect Telegram as a backup', 'You’d hear about load recoveries when the Load recovery group can’t get the message.', 'Connect Telegram', 'info')),
  CARD('Anyone who blocked the bot', REM(CANT, 'You blocked it, or that Telegram account was closed. Connect again to get your alerts.', 'Connect again')),
].join(', ')})`;

// 3. Account security: the same words, and a button to the same window ------------------------------------------------------------------------
const TCARD = (badge, tone, text, ...rest) => `h(U.Card, { title: 'Telegram alerts', actions: h(U.Badge, { tone: '${tone}' }, '${badge}') }, ${STACK(P(text, 'small'), ...rest)})`;
const ROWB = (...buttons) => `h('div', { className: 'lk__a' }, ${buttons.join(', ')})`;
const SECURITY = `h('div', { className: 'sts sts2' }, ${[
  TCARD('Not connected', 'warning', 'You’d hear when an application waits for your review, or a team lead asks for a load board seat.', ROWB(BTN('Connect Telegram', "icon: 'send'"))),
  TCARD('Connected', 'success', 'Your alerts go to this Telegram account. Send /stop to the bot to turn them off from Telegram.', ACCT('@avery_example'), ROWB(BTN('Disconnect', "variant: 'outline'"))),
  TCARD('Blocked', 'danger', 'The bot can’t message you. You blocked it, or that Telegram account was closed.', ROWB(BTN('Connect again', "icon: 'send'"), BTN('Disconnect', "variant: 'outline'"))),
  TCARD('Not connected', 'neutral', 'Your role gets no alerts. Connect to ask IT for help: send /it and what’s wrong to the bot. IT, administrators and the GM can read it. Never send a password.', ROWB(BTN('Connect Telegram', "variant: 'outline', icon: 'send'"))),
  TCARD('Connected', 'success', 'You can ask IT for help from this Telegram account: send /it and what’s wrong. Never send a password. Send /stop to disconnect.', ACCT('@jordan_example'), ROWB(BTN('Disconnect', "variant: 'outline'"))),
].join(', ')})`;

// 4. Staff accounts ---------------------------------------------------------------------------------------------------------------------
const TG = { on: `h(U.Badge, { tone: 'success' }, 'Connected')`, off: `h(U.Badge, { tone: 'warning' }, 'Not connected')`, blocked: `h(U.Badge, { tone: 'danger' }, 'Blocked')`, none: `h('span', { className: 'muted' }, 'No alerts')` };
const PEOPLE = [['Morgan Ellis', 'System administrator', 'on', 'Dec 31, 2026'], ['Robin Hale', 'IT specialist', 'on', 'Dec 30, 2026'], ['Avery Quinn', 'Dispatch manager', 'off', 'Dec 30, 2026', 'Safety'], ['Dana Brooks', 'Insurance and claims manager', 'blocked', 'Dec 30, 2026'], ['Taylor Brooks', 'Safety Director', 'on', 'Dec 29, 2026'], ['Jordan Avery', 'Team lead', 'none', 'Dec 29, 2026']];
const ROW = ([name, role, tg, last, view]) => `{ n: h(U.Person, { name: ${T(name)}, secondary: ${T(`${name.toLowerCase().replace(' ', '.')}@example.test`)} }), r: ${T(role)}, v: ${view ? `h('span', { className: 'tag' }, h(U.Icon, { name: 'eye', size: 14 }), ${T(view)})` : `h('span', { className: 'muted' }, '—')`}, t: ${TG[tg]}, l: ${T(last)}, s: h(U.StatusBadge, { status: 'ACTIVE' }), x: h(U.Button, { size: 'sm', variant: 'outline', 'aria-label': ${T(`Edit ${name}`)} }, 'Edit') }`;
const FILTERS = (shown, count) => `h('div', { className: 'uo-filterbar' }, h(U.Tabs, { variant: 'segmented', label: 'Status', items: [{ key: 'a', label: 'Active', count: ${count} }, { key: 'i', label: 'Inactive', count: ${shown ? 0 : 1} }, { key: 'l', label: 'All', count: ${shown ? count : count + 1} }], value: 'a' }),
  h('div', { className: 'uo-filterbar__end' }, h('div', { className: 'uo-filterbar__search' }, h(U.Input, { 'aria-label': 'Search name or email', icon: 'search', size: 'sm', placeholder: 'Search name or email' })),
    h(U.Select, { 'aria-label': 'Role', size: 'sm', options: ['Every role'], value: 'Every role' }), h(U.Select, { 'aria-label': 'Telegram', size: 'sm', options: ['${shown ? 'Telegram: misses alerts' : 'Telegram: everyone'}'], value: '${shown ? 'Telegram: misses alerts' : 'Telegram: everyone'}' })))`;
const ACCOUNTS = shown => { const people = shown ? PEOPLE.filter(person => ['off', 'blocked'].includes(person[2])) : PEOPLE; return `h(Shell, { active: 'users', sections: WS_NAV, user: ADMIN, crumbs: [{ label: 'Admin' }, { label: 'Staff accounts' }] },
  h(U.PageHeader, { title: 'Staff accounts', description: 'People who can sign in to the workspace. Applicants don’t need accounts.', actions: h('div', { className: 'lk__a' }, h(U.Button, { variant: 'outline', icon: 'plus' }, 'Add by hand'), h(U.Button, { icon: 'link' }, 'Share sign-up link')) }),
  ${shown ? '' : `h(U.Alert, { tone: 'warning', icon: 'send', className: 'rem', title: '2 people miss their Telegram alerts', actions: h(U.Button, { size: 'sm', variant: 'outline' }, 'Show them') }, '1 hasn’t connected and 1 blocked the bot. They see a reminder on their home page, but the bot can’t message them. Ask them to connect.'),`}
  h(U.Card, { flush: true }, ${FILTERS(shown, people.length)},
    h(U.Table, { caption: 'Internal staff accounts', columns: [{ key: 'n', label: 'Name' }, { key: 'r', label: 'Role' }, { key: 'v', label: 'Also views' }, { key: 't', label: 'Telegram', nowrap: true }, { key: 'l', label: 'Last sign-in', muted: true, nowrap: true, hideBelow: 'md' }, { key: 's', label: 'Status' }, { key: 'x', label: 'Actions', srOnly: true, align: 'right' }], rows: [${people.map(ROW).join(', ')}], footer: h('p', { className: 'small muted' }, '${people.length} of 7 staff accounts · up to 200 shown.') })))`; };

// 5. Urgent alerts and the Claims group ----------------------------------------------------------------------------------------------------
const IT_P = 'Every IT specialist, and every administrator while no IT specialist can be reached', SAFE_P = 'The driver’s Safety Manager, else the Safety Director and the GM', CLAIM_P = 'The claims manager, and the GM while no claims manager can be reached', LR_P = 'Every recovery manager, and everyone who can also run load recoveries';
const BOTH = 'Group and people', ONE = 'Group only', PPL = 'People only', ALL = [PPL, ONE, BOTH];
// Alert, what always reaches the group, people, group, choice, choices, group not linked. The first eight are the ones that change.
const ROUTE = [
  ['Someone left or is leaving: remove access', 'Remove access now always goes to the group.', IT_P, 'IT', BOTH, ALL],
  ['Someone asked IT for help in Telegram', 'An urgent request always goes to the group.', IT_P, 'IT', BOTH, ALL],
  ['The emergency administrator signed in, or an administrator account changed', 'Always goes to both.', 'Every administrator', 'IT', BOTH, null],
  ['An accident was reported (from a truck group or a claim)', 'Always goes to the group.', SAFE_P, 'Safety', ONE, [ONE, BOTH]],
  ['Insurance asks Safety to record an accident', 'Always goes to the group.', SAFE_P, 'Safety', BOTH, [ONE, BOTH]],
  ['New load recovery, or its load is delivered or not', 'A new one always goes to the group.', LR_P, 'Load recovery', ONE, ALL],
  ['A claim report, a claim date, or footage to save', 'Always goes to the group.', CLAIM_P, 'Claims', BOTH, [ONE, BOTH], true],
  ['A COI or insurance policy is about to expire', null, CLAIM_P, 'Claims', BOTH, ALL, true],
  ['New hire waiting for IT setup', null, IT_P, 'IT', BOTH, ALL], ['Someone goes on leave or comes back', null, IT_P, 'IT', ONE, ALL], ['Application waiting for review', null, 'Their manager', 'Dispatch managers', PPL, ALL],
  ['Safety reminders (daily)', null, SAFE_P, 'Safety', PPL, null], ['A team lead asks for a load board seat', null, 'Their dispatch manager', 'Dispatch managers', PPL, ALL],
];
const SEND = (alert, value, choices) => choices ? `h(U.Select, { 'aria-label': ${T(`Send to, for ${alert}`)}, value: '${value}', options: [${choices.map(T).join(', ')}] })` : T(value);
const RROW = ([a, note, p, g, value, choices, missing]) => `{ a: ${note ? `h('div', { className: 'gap' }, h('span', null, ${T(a)}), h('span', { className: 'small muted' }, h('strong', null, 'Urgent. '), ${T(note)}))` : T(a)}, p: ${T(p)}, g: ${missing ? `h('div', { className: 'gap' }, ${T(g)}, h('span', { className: 'small muted' }, 'Not linked yet'))` : T(g)}, s: ${SEND(a, value, choices)} }`;
const GROUPS = [['Example IT', 'Last message Dec 31, 9:41 AM', 'IT'], ['Example Safety', 'Last message Dec 31, 8:00 AM', 'Safety'], ['Example Recovery', 'Last message Dec 30, 4:12 PM', 'Load recovery'], ['Example Managers', 'No messages yet', 'Dispatch managers']];
const ROUTES = phone => `h(Shell, { active: 'telegram', sections: WS_NAV, user: ADMIN, crumbs: [{ label: 'Admin' }, { label: 'Telegram' }] },
  h(U.PageHeader, { title: 'Telegram', description: 'Alerts to Telegram groups and to staff who connected their own Telegram.', actions: h(U.Button, { icon: 'plus' }, 'Link a group') }),
  h(U.Alert, { tone: 'warning', className: 'rem', title: 'Some urgent alerts have no group', actions: h(U.Button, { size: 'sm', variant: 'outline' }, 'Link a Claims group') }, 'Claim reports, claim dates and footage to save go only to people until a Claims group is linked.'),
  h(U.Card, { title: 'Linked groups', flush: true }, h(U.Table, { caption: 'Telegram groups', columns: [{ key: 'g', label: 'Group' }, { key: 'k', label: 'For' }, { key: 'l', label: 'Linked', nowrap: true }, { key: 'x', label: 'Actions', srOnly: true, align: 'right' }],
    rows: [${GROUPS.slice(0, phone ? 2 : 4).map(([g, s, k]) => `{ g: h(U.Person, { name: ${T(g)}, secondary: ${T(s)} }), k: ${T(k)}, l: 'Nov 13 by Morgan Ellis', x: h(U.DropdownMenu, { triggerIcon: 'ellipsis', triggerVariant: 'ghost', label: ${T(`Actions for ${g}`)}, align: 'end', items: [] }) }`).join(', ')}] })),
  h(U.Card, { title: 'Where each alert goes', description: 'People get alerts in their own Telegram once they connect it. What’s marked Urgent always goes to its group too. If a group can’t get an alert, it goes to people.', flush: true },
    h(U.Table, { caption: 'Alert routing', columns: [{ key: 'a', label: 'Alert' }, { key: 'p', label: 'People' }, { key: 'g', label: 'Group' }, { key: 's', label: 'Send to' }], rows: [${ROUTE.slice(0, phone ? 8 : 13).map(RROW).join(', ')}] })))`;
const MSG = (title, text, time, button) => `{ title: ${T(title)}, text: ${T(text)}, time: '${time}'${button ? `, button: ${T(button)}` : ''} }`;
const CHATS = `h('div', { className: 'sts' }, ${[
  ['After pressing Start', `h(U.TelegramPreview, { chat: 'UGEM Workspace bot', messages: [${MSG('Connected', 'You will get UGEM Workspace alerts here. Send /stop to turn them off.', '2:04 PM')}] })`],
  ['After pressing Start, in a role with no alerts', `h(U.TelegramPreview, { chat: 'UGEM Workspace bot', messages: [${MSG('Connected', 'You can ask IT for help here: send /it and what’s wrong. Never send a password. Send /stop to disconnect.', '2:04 PM')}] })`],
  ['That Telegram was connected to another workspace account', `h(U.TelegramPreview, { chat: 'UGEM Workspace bot', messages: [${MSG('Connected', 'You will get UGEM Workspace alerts here. Your other workspace account no longer gets alerts here. Send /stop to turn them off.', '2:04 PM')}] })`],
  ['The new Claims group, when it’s linked', `h(U.TelegramPreview, { chat: 'Claims', group: true, messages: [${MSG('Linked', 'This group gets claims alerts: what’s waiting, never who it’s about. Keep only the people who work on claims in it. Nothing written here is read or saved.', '3:10 PM')}] })`],
  ['Alerts in the Claims group', `h(U.TelegramPreview, { chat: 'Claims', group: true, messages: [${MSG('UGEM Workspace', '2 claim reports from Telegram. 1 claim date is close. 1 COI or insurance policy is about to expire.', '4:32 PM', 'Open the workspace')}] })`],
  ['Safety’s group, when Insurance asks', `h(U.TelegramPreview, { chat: 'Safety', group: true, messages: [${MSG('UGEM Workspace', 'Insurance asks Safety to record 1 accident.', '10:20 AM', 'Open Safety')}] })`],
  ['IT’s group: no button, because only administrators can open Security', `h(U.TelegramPreview, { chat: 'IT', group: true, messages: [${MSG('UGEM Workspace', 'The emergency administrator signed in. If nobody in IT expected that, tell an administrator now.', '9:15 PM')}] })`],
].map(([title, body]) => CARD(title, body)).join(', ')})`;

// 6. Every other case ------------------------------------------------------------------------------------------------------------------------
const WARN = (title, text, tone = 'warning') => `h(U.Alert, { tone: '${tone}', title: ${T(title)} }, ${T(text)})`;
const STATES = phone => { const it = phone ? 'link' : 'code'; return `h('div', { className: 'sts' }, ${[
  CARD(`While the ${it} is being made`, P(`Getting your ${it}…`), P('Skip for now works already.')),
  CARD(`The ${it} is over 30 minutes old`, WARN(`The ${it} expired`, 'Each one works once, for 30 minutes.', 'info'), BTN(`Get a new ${it}`, "variant: 'outline'")),
  CARD('Check now, before Start was pressed', WARN('Not connected yet', 'Press Start in Telegram. If you did, wait a few seconds and check again.', 'info')),
  CARD(`More than 10 ${it}s in an hour`, WARN(`Too many new ${it}s`, 'Try again in an hour. You can go on without Telegram.')),
  CARD('The workspace can’t be reached', WARN('Couldn’t check right now', 'You can go on, and connect later from your home page.'), BTN('Try again', "variant: 'outline'")),
  CARD('Connected, with no Telegram username', ACCT('An account without a username'), P(YOURS)),
  CARD('Use another account', WARN('Disconnect this Telegram account?', `It gets no more alerts, and IT’s answers stop going there. Your open requests stay with IT. You then get a new ${it} for the other account.`), ROWB(BTN('Disconnect', "variant: 'outline'"), BTN('Keep it', "variant: 'ghost'"))),
  CARD('The Safety roles and the GM read one more line', `h('ul', { className: 'nts' }, ${LI(['Safety reminders name drivers. Keep your phone locked.'])})`),
  CARD('Telegram isn’t set up in the workspace', P('The step and the reminder aren’t shown. Sign-in goes straight on.')),
  CARD('Staff accounts: everyone can be reached', P('No alert above the list. The Telegram column stays.')),
  CARD('Admin › Telegram: several groups are missing', WARN('Some urgent alerts have no group', 'IT and Claims have no linked group, so their urgent alerts go only to people.'), BTN('Link a group', "variant: 'outline'")),
].join(', ')})`; };

// IT tasks as an IT specialist sees it, without the design notes under the table.
const asIt = screen => { const at = screen.body.indexOf("h('div', { className: 'stack-sm' }, h('h3'"); return { ...screen, body: (at < 0 ? screen.body : `${screen.body.slice(0, at).replace(/,\s*$/, '')})`)
  .replace('sections: ADM_NAV', "sections: ADM_NAV.map(part => part.label === 'Admin' ? { ...part, items: part.items.filter(item => item.label === 'System health') } : part).filter(part => ['IT', 'Admin'].includes(part.label) || !part.label)").replace('user: BEKA', "user: { name: 'Robin Hale', role: 'IT specialist' }") }; };
const TASKS = asIt(find('./pages76.cjs', 'ItTasksDueScreen')), TASKS_PHONE = asIt(find('./pages76.cjs', 'ItTasksDuePhoneScreen'));
// Done is the only button: there is nothing left to cancel.
const ONLY = screen => ({ ...screen, style: `${screen.style}.uo-dialog__buttons>.uo-btn:first-child{display:none}` });
module.exports = [
  page('TgConnectStepScreen', 1366, 900, 'The last step of a first sign-in: scan, press Start, or skip for now', OFFER(false), SIGN),
  page('TgConnectDoneScreen', 1366, 760, 'Connected: check that the account is yours', CONNECTED, SIGN),
  page('TgConnectHomeScreen', 1366, 1150, 'They skipped it: the reminder stays above their home page', home(DASH), DASH),
  page('TgConnectHomeListScreen', 1366, 1100, 'The same reminder where IT lands after signing in', home(TASKS, IT), TASKS),
  OVER(page('TgConnectWindowScreen', 1366, 1150, 'Connect from the home page: the same parts in a window', home(DASH, MANAGER, CONNECT(false)), DASH)),
  ONLY(OVER(page('TgConnectWindowDoneScreen', 1366, 1150, 'Connected: the window stays until they press Done, then the reminder goes', home(DASH, MANAGER, DONE_WINDOW), DASH))),
  OVER(page('TgConnectWindowBlockedScreen', 1366, 1150, 'Connect again, after blocking the bot', home(DASH, REM(CANT, 'You blocked it, or that Telegram account was closed. Connect again to get your alerts.', 'Connect again'), UNBLOCK(false)), DASH)),
  page('TgConnectRolesScreen', 1366, 900, 'What the reminder says for each role that gets alerts, and after someone blocked the bot', ROLES),
  page('TgConnectSecurityScreen', 1366, 640, 'Account security: not connected, connected, blocked, and a role that gets no alerts', SECURITY),
  page('TgConnectAccountsScreen', 1366, 900, 'Staff accounts: who hasn’t connected and who blocked the bot', ACCOUNTS(false)),
  page('TgConnectAccountsShownScreen', 1366, 640, 'Show them: only the people who miss their alerts', ACCOUNTS(true)),
  page('TgConnectUrgentScreen', 1366, 1790, 'Admin › Telegram: urgent alerts always have a group. The page’s What a group gets note and its other rows stay as they are', ROUTES(false)),
  page('TgConnectMessagesScreen', 1366, 1100, 'What the bot says to people and in groups', CHATS),
  page('TgConnectStatesScreen', 1366, 1020, 'The step and the window in every other case', STATES(false)),
  page('TgConnectStepPhoneScreen', 390, 900, 'The step on a phone: one button, no code to scan', OFFER(true), SIGN),
  page('TgConnectDonePhoneScreen', 390, 700, 'Connected, on a phone', CONNECTED, SIGN),
  page('TgConnectHomePhoneScreen', 390, 1960, 'The reminder on a phone', home(DASH_PHONE), DASH_PHONE),
  page('TgConnectHomeListPhoneScreen', 390, 1700, 'The reminder where IT lands, on a phone', home(TASKS_PHONE, IT), TASKS_PHONE),
  page('TgConnectWindowPhoneScreen', 390, 760, 'The window on a phone', BACK(CONNECT(true))),
  ONLY(page('TgConnectWindowDonePhoneScreen', 390, 640, 'The window once connected, on a phone', BACK(DONE_WINDOW))),
  page('TgConnectWindowBlockedPhoneScreen', 390, 640, 'Connect again on a phone', BACK(UNBLOCK(true))),
  page('TgConnectSecurityPhoneScreen', 390, 1100, 'Account security on a phone', SECURITY),
  page('TgConnectAccountsPhoneScreen', 390, 2010, 'Staff accounts on a phone', ACCOUNTS(false)),
  page('TgConnectUrgentPhoneScreen', 390, 3040, 'Urgent alerts on a phone: the rows that change', ROUTES(true)),
  page('TgConnectStatesPhoneScreen', 390, 2300, 'Every other case on a phone', STATES(true)),
];
