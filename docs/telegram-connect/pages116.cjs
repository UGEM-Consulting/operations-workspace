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
const WAIT = `h('p', { className: 'wait' }, h(U.Icon, { name: 'clock', size: 16 }), 'Waiting for you to press Start…', h(U.Button, { size: 'sm', variant: 'ghost' }, 'Check now'))`;
const SCAN = `h('div', { className: 'tgq2' }, ${QR}, h('ol', null, ${LI(['Scan this with your phone’s camera.', 'Telegram opens the company bot. Press Start.', 'Come back here. This page notices by itself.'])}))`;
const HERE = `h('ol', { className: 'nts', style: { fontSize: '14px' } }, ${LI(['Press Open Telegram. It opens the company bot.', 'Press Start there.', 'Come back here. This page notices by itself.'])})`;
const PRIVATE = ['We never see your phone number or your other chats.', 'Administrators see only whether you’re connected.', 'No Telegram, or not now? Everything in the workspace works without it.'];
const STEP = (phone, title, text, later) => FRAME(`${STEPS('now')}, ${ICON('send')}, h('h1', { className: 'signin__title' }, ${T(title)}), h('p', { className: 'muted' }, ${T(text)}),
  h('div', { className: 'stack', style: { marginTop: 'var(--space-5)' } }, ${phone ? HERE : SCAN}, h(U.Button, { size: 'lg', block: true, icon: 'send'${phone ? '' : ", variant: 'outline'"} }, '${phone ? 'Open Telegram' : 'Open Telegram on this computer'}'), ${WAIT},
  h(U.Button, { size: 'lg', block: true, variant: 'ghost' }, '${later}'), h('ul', { className: 'nts' }, ${LI(PRIVATE)}))`);
const OFFER = phone => STEP(phone, 'Get your alerts in Telegram', 'We message you there when an application waits for your review, or a team lead asks for a load board seat. These alerts don’t come by email.', 'Later');
const LEAD = STEP(false, 'Ask IT for help in Telegram', 'Connect, and you can write to the company bot when something doesn’t work. IT answers you there. Your role gets no alerts.', 'Skip for now');
const ACCT = name => `h('div', { className: 'acct' }, h('span', null, ${T(name)}), h(U.Button, { size: 'sm', variant: 'ghost' }, 'Use another account'))`;
const CONNECTED = FRAME(`${STEPS('done')}, ${ICON('circle-check')}, h('h1', { className: 'signin__title' }, 'Telegram is connected'), h('p', { className: 'muted' }, 'Your alerts go to this Telegram account. Check that it’s yours.'),
  h('div', { className: 'stack', style: { marginTop: 'var(--space-5)' } }, ${ACCT('@avery_example')}, h(U.Button, { size: 'lg', block: true }, 'Continue to the workspace'), ${P('You can disconnect any time in Account security, or by sending /stop to the bot.')})`);

// 2. The reminder on the home page, and its window ---------------------------------------------------------------------------------------
const REM = (title, text, button = 'Connect Telegram') => `h(U.Alert, { tone: 'warning', icon: 'send', className: 'rem', title: ${T(title)}, actions: h(U.Button, { size: 'sm', variant: 'outline' }, '${button}') }, ${T(text)})`;
const MISS = 'You’re missing your Telegram alerts', CANT = 'The bot can’t message you';
const MANAGER = REM(MISS, 'You’d hear when an application waits for your review, or a team lead asks for a load board seat.');
const home = (base, dialog = '') => { const at = base.body.indexOf("h('div', { className: 'stack-lg' },"); if (at < 0) throw new Error('The dashboard changed: no place for the reminder.');
  const body = `${base.body.slice(0, at)}${MANAGER}, ${base.body.slice(at)}`; return dialog ? body.replace(/\)\s*$/, `, ${dialog})`) : body; };
const WINDOW = DLG('Connect Telegram', 'We message you when an application waits for your review, or a team lead asks for a load board seat.', BTN('Open Telegram on this computer', "variant: 'outline', icon: 'send'"), STACK(SCAN, WAIT, `h('ul', { className: 'nts' }, ${LI(PRIVATE.slice(0, 2))})`), "cancelLabel: 'Close', ");
const BACK = dialog => `h('div', { className: 'dlgbg', style: { padding: 'var(--space-4)' } }, ${dialog})`;
const WINDOW_PHONE = DLG('Connect Telegram', 'We message you when an application waits for your review, or a team lead asks for a load board seat.', BTN('Open Telegram', "icon: 'send'"), STACK(HERE, WAIT, `h('ul', { className: 'nts' }, ${LI(PRIVATE.slice(0, 2))})`), "cancelLabel: 'Close', ");
// The window over the page, as staff see it.
const OVER = screen => ({ ...screen, style: `${screen.style}body{position:relative}.uo-overlay{position:absolute;inset:0;min-height:0;z-index:50;align-items:start;padding-top:96px}` });
const CARD = (title, ...body) => `h(U.Card, { title: ${T(title)} }, ${STACK(...body)})`;
const ROLES = `h('div', { className: 'sts sts2' }, ${[
  CARD('Dispatch manager', MANAGER),
  CARD('General manager', REM(MISS, 'You’d hear about Safety reminders, accidents, overdue removals and applications waiting for you. Safety reminders reach you only in Telegram.')),
  CARD('IT specialist', REM(MISS, 'You’d hear when someone needs IT’s help, or a setup, removal or account waits.')),
  CARD('System administrator', REM(MISS, 'You’d hear when an administrator account changes or the emergency account signs in, and about IT’s work while no IT specialist can be reached.')),
  CARD('Safety Director and Safety Manager', REM(MISS, 'You’d hear when an accident is reported or a truck’s group needs a change. Until you connect, document reminders come by email.')),
  CARD('Insurance and claims manager', REM(MISS, 'You’d hear when a claim report comes in, a claim date is close, or a COI or policy is about to end.')),
  CARD('Recovery manager, or someone who can also run load recoveries', REM(MISS, 'You’d hear about load recoveries when the Load recovery group can’t get the message.')),
  CARD('Anyone who blocked the bot', REM(CANT, 'You blocked it, or that Telegram account was closed. Connect again to get your alerts.', 'Connect again')),
].join(', ')})`;

// 3. Staff accounts ---------------------------------------------------------------------------------------------------------------------
const TG = { on: `h(U.Badge, { tone: 'success' }, 'Connected')`, off: `h(U.Badge, { tone: 'warning' }, 'Not connected')`, blocked: `h(U.Badge, { tone: 'danger' }, 'Blocked')`, none: `h('span', { className: 'muted' }, 'No alerts')` };
const PEOPLE = [['Morgan Ellis', 'System administrator', 'on', 'Dec 31, 2026'], ['Robin Hale', 'IT specialist', 'on', 'Dec 30, 2026'], ['Avery Quinn', 'Dispatch manager', 'off', 'Dec 30, 2026', 'Safety'], ['Dana Brooks', 'Insurance and claims manager', 'blocked', 'Dec 30, 2026'], ['Taylor Brooks', 'Safety Director', 'on', 'Dec 29, 2026'], ['Jordan Avery', 'Team lead', 'none', 'Dec 29, 2026']];
const ROW = ([name, role, tg, last, view]) => `{ n: h(U.Person, { name: ${T(name)}, secondary: ${T(`${name.toLowerCase().replace(' ', '.')}@example.test`)} }), r: ${T(role)}, v: ${view ? `h('span', { className: 'tag' }, h(U.Icon, { name: 'eye', size: 14 }), ${T(view)})` : `h('span', { className: 'muted' }, '—')`}, t: ${TG[tg]}, l: ${T(last)}, s: h(U.StatusBadge, { status: 'ACTIVE' }), x: h(U.Button, { size: 'sm', variant: 'outline', 'aria-label': ${T(`Edit ${name}`)} }, 'Edit') }`;
const ACCOUNTS = shown => { const people = shown ? PEOPLE.filter(person => ['off', 'blocked'].includes(person[2])) : PEOPLE; return `h(Shell, { active: 'users', sections: WS_NAV, user: ADMIN, crumbs: [{ label: 'Admin' }, { label: 'Staff accounts' }] },
  h(U.PageHeader, { title: 'Staff accounts', description: 'People who can sign in to the workspace. Applicants don’t need accounts.', actions: h('div', { className: 'lk__a' }, h(U.Button, { variant: 'outline', icon: 'plus' }, 'Add by hand'), h(U.Button, { icon: 'link' }, 'Share sign-up link')) }),
  ${shown ? '' : `h(U.Alert, { tone: 'warning', icon: 'send', className: 'rem', title: '2 people miss their Telegram alerts', actions: h(U.Button, { size: 'sm', variant: 'outline' }, 'Show them') }, '1 hasn’t connected and 1 blocked the bot. They see a reminder on their home page. The workspace can’t message them.'),`}
  h(U.Card, { flush: true }, h(U.FilterBar, { statuses: [{ key: 'a', label: 'Active', count: ${people.length} }, { key: 'i', label: 'Inactive', count: ${shown ? 0 : 1} }, { key: 'l', label: 'All', count: ${shown ? people.length : people.length + 1} }], status: 'a', searchLabel: 'Search name or email', query: '', sort: ['${shown ? 'Telegram: misses alerts' : 'Telegram: everyone'}'], sortValue: '${shown ? 'Telegram: misses alerts' : 'Telegram: everyone'}' }),
    h(U.Table, { caption: 'Internal staff accounts', columns: [{ key: 'n', label: 'Name' }, { key: 'r', label: 'Role' }, { key: 'v', label: 'Also views' }, { key: 't', label: 'Telegram', nowrap: true }, { key: 'l', label: 'Last sign-in', muted: true, nowrap: true, hideBelow: 'md' }, { key: 's', label: 'Status' }, { key: 'x', label: 'Actions', srOnly: true, align: 'right' }], rows: [${people.map(ROW).join(', ')}], footer: h('p', { className: 'small muted' }, '${people.length} of 7 staff accounts · up to 200 shown.') })))`; };

// 4. Urgent alerts and the Claims group ----------------------------------------------------------------------------------------------------
const SEND = (value, urgent) => `h(U.Select, { 'aria-label': 'Send to', value: '${value}', options: [${urgent ? '' : "'People only', "}'Group only', 'Group and people'] })`;
const URGENT = [['Remove access now', 'Every IT specialist', 'IT', 'Group and people'], ['Urgent help request', 'Every IT specialist', 'IT', 'Group and people'], ['The emergency administrator signed in, or an administrator account changed', 'Every administrator', 'IT', 'Group and people'],
  ['An accident was reported', 'The driver’s Safety Manager, else the Safety Director and the GM', 'Safety', 'Group only'], ['Insurance asks Safety to record an accident', 'The driver’s Safety Manager, else the Safety Director and the GM', 'Safety', 'Group and people'],
  ['New load recovery', 'Every recovery manager', 'Load recovery', 'Group only'], ['Claim report, claim date close, or footage to save', 'The claims manager, else the GM', null, 'Group and people']];
const ROUTES = `h(Shell, { active: 'telegram', sections: WS_NAV, user: ADMIN, crumbs: [{ label: 'Admin' }, { label: 'Telegram' }] },
  h(U.PageHeader, { title: 'Telegram', description: 'Alerts to Telegram groups and to staff who connected their own Telegram.', actions: h(U.Button, { icon: 'plus' }, 'Link a group') }),
  h(U.Alert, { tone: 'warning', className: 'rem', title: 'Urgent claims alerts depend on one person', actions: h(U.Button, { size: 'sm', variant: 'outline' }, 'Link the Claims group') }, 'No Claims group is linked, so they go only to the claims manager.'),
  h(U.Card, { title: 'Urgent alerts', description: 'They always go to their group. If the group can’t get one, it goes to the people instead.', flush: true },
    h(U.Table, { caption: 'Urgent alerts', columns: [{ key: 'a', label: 'Alert' }, { key: 'p', label: 'People' }, { key: 'g', label: 'Group' }, { key: 's', label: 'Send to' }], rows: [${URGENT.map(([a, p, g, s]) => `{ a: ${T(a)}, p: ${T(p)}, g: ${g ? T(g) : "h(U.Badge, { tone: 'warning' }, 'Not linked')"}, s: ${SEND(s, true)} }`).join(', ')}] })),
  h(U.Card, { title: 'Other alerts', description: 'If an alert is for people and none of them can be reached in Telegram, it goes to the group. Safety’s daily reminders name drivers, so they never do.', flush: true },
    h(U.Table, { caption: 'Other alerts', columns: [{ key: 'a', label: 'Alert' }, { key: 'p', label: 'People' }, { key: 'g', label: 'Group' }, { key: 's', label: 'Send to' }], rows: [${[['Application waiting for review', 'Their manager', 'Dispatch managers', 'People only'], ['A team lead asks for a load board seat', 'Their dispatch manager', 'Dispatch managers', 'People only'], ['COI or insurance policy about to end', 'The claims manager, else the GM', null, 'Group and people']].map(([a, p, g, s]) => `{ a: ${T(a)}, p: ${T(p)}, g: ${g ? T(g) : "h(U.Badge, { tone: 'warning' }, 'Not linked')"}, s: ${SEND(s)} }`).join(', ')}], footer: h('p', { className: 'small muted' }, 'The other alerts stay as they are.') })))`;
const MSG = (title, text, time, button) => `{ title: ${T(title)}, text: ${T(text)}, time: '${time}'${button ? `, button: ${T(button)}` : ''} }`;
const CHATS = `h('div', { className: 'sts' }, ${[
  ['What a person sees after pressing Start', `h(U.TelegramPreview, { chat: 'UGEM Workspace bot', messages: [${MSG('Connected', 'You will get UGEM Workspace alerts here. Send /stop to turn them off.', '2:04 PM')}] })`],
  ['That Telegram was connected to another workspace account', `h(U.TelegramPreview, { chat: 'UGEM Workspace bot', messages: [${MSG('Connected', 'You will get UGEM Workspace alerts here. Your other workspace account no longer gets alerts here. Send /stop to turn them off.', '2:04 PM')}] })`],
  ['The new Claims group, when it’s linked', `h(U.TelegramPreview, { chat: 'Claims', group: true, messages: [${MSG('Linked', 'This group gets claims alerts: what’s waiting, never who it’s about. Keep only the people who work on claims in it. Nothing written here is read or saved.', '3:10 PM')}] })`],
  ['An alert in the Claims group', `h(U.TelegramPreview, { chat: 'Claims', group: true, messages: [${MSG('UGEM Workspace', '2 claim reports from Telegram. 1 claim date is close.', '4:32 PM', 'Open Claims')}] })`],
  ['An urgent alert in IT’s group', `h(U.TelegramPreview, { chat: 'IT', group: true, messages: [${MSG('UGEM Workspace', 'The emergency administrator signed in. If nobody in IT expected that, tell an administrator now.', '9:15 PM', 'Open Security')}] })`],
  ['Safety’s group, when Insurance asks', `h(U.TelegramPreview, { chat: 'Safety', group: true, messages: [${MSG('UGEM Workspace', 'Insurance asks Safety to record 1 accident.', '10:20 AM', 'Open Safety')}] })`],
].map(([title, body]) => CARD(title, body)).join(', ')})`;

// 5. Every other case ------------------------------------------------------------------------------------------------------------------------
const WARN = (title, text, tone = 'warning') => `h(U.Alert, { tone: '${tone}', title: ${T(title)} }, ${T(text)})`;
const STATES = `h('div', { className: 'sts' }, ${[
  CARD('While the code is being made', P('Getting your code…'), P('Later works already.')),
  CARD('The code is over 30 minutes old', WARN('This code has ended', 'Each one works once, for 30 minutes.', 'info'), BTN('Get a new code', "variant: 'outline'")),
  CARD('Check now, before Start was pressed', WARN('Not connected yet', 'Press Start in Telegram. If you did, wait a few seconds and check again.', 'info')),
  CARD('More than 10 codes in an hour', WARN('Too many new codes', 'Try again in an hour. You can go on without Telegram.')),
  CARD('The workspace can’t be reached', WARN('We can’t check right now', 'You can go on, and connect later from your home page.'), BTN('Try again', "variant: 'outline'")),
  CARD('Connected, with no Telegram username', ACCT('An account without a username'), P('Your alerts go to the account that pressed Start.')),
  CARD('Use another account', WARN('Disconnect this Telegram account?', 'It gets no more alerts. You then get a new code for the other account.'), `h('div', { className: 'lk__a' }, ${BTN('Disconnect', "variant: 'outline'")}, ${BTN('Keep it', "variant: 'ghost'")})`),
  CARD('The Safety roles and the GM read one more line', `h('ul', { className: 'nts' }, ${LI(['Safety reminders name drivers. Keep your phone locked.'])})`),
  CARD('Telegram isn’t set up in the workspace', P('The step and the reminder aren’t shown. Sign-in goes straight on.')),
  CARD('Staff accounts: everyone can be reached', P('No alert above the list. The Telegram column stays.')),
].join(', ')})`;

module.exports = [
  page('TgConnectStepScreen', 1366, 900, 'The last step of a first sign-in: scan, press Start, or choose Later', OFFER(false), SIGN),
  page('TgConnectDoneScreen', 1366, 760, 'Connected: check that the account is yours', CONNECTED, SIGN),
  page('TgConnectLeadScreen', 1366, 900, 'A role that gets no alerts: another reason, and Skip for now', LEAD, SIGN),
  page('TgConnectHomeScreen', 1366, 1150, 'They chose Later: the reminder stays on their home page', home(DASH), DASH),
  OVER(page('TgConnectWindowScreen', 1366, 1150, 'Connect from the home page: the same parts in a window', home(DASH, WINDOW), DASH)),
  page('TgConnectRolesScreen', 1366, 900, 'What the reminder says for each role that gets alerts, and after someone blocked the bot', ROLES),
  page('TgConnectAccountsScreen', 1366, 870, 'Staff accounts: who hasn’t connected and who blocked the bot', ACCOUNTS(false)),
  page('TgConnectAccountsShownScreen', 1366, 640, 'Show them: only the people who miss their alerts', ACCOUNTS(true)),
  page('TgConnectUrgentScreen', 1366, 1250, 'Admin › Telegram: urgent alerts always have a group', ROUTES),
  page('TgConnectMessagesScreen', 1366, 760, 'What the bot says to people and in groups', CHATS),
  page('TgConnectStatesScreen', 1366, 850, 'The step and the window in every other case', STATES),
  page('TgConnectStepPhoneScreen', 390, 900, 'The step on a phone: one button, no code to scan', OFFER(true), SIGN),
  page('TgConnectDonePhoneScreen', 390, 700, 'Connected, on a phone', CONNECTED, SIGN),
  page('TgConnectHomePhoneScreen', 390, 1960, 'The reminder on a phone', home(DASH_PHONE), DASH_PHONE),
  page('TgConnectWindowPhoneScreen', 390, 640, 'The window on a phone', BACK(WINDOW_PHONE)),
  page('TgConnectAccountsPhoneScreen', 390, 1930, 'Staff accounts on a phone', ACCOUNTS(false)),
  page('TgConnectUrgentPhoneScreen', 390, 2700, 'Urgent alerts on a phone', ROUTES),
  page('TgConnectStatesPhoneScreen', 390, 1900, 'Every other case on a phone', STATES),
];
