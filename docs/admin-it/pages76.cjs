// Section 67 (drawn Dec 9, 2026, for approval): IT and admin for a one-person department. One person does all IT work and is
// the only administrator. Agreed with the user on Dec 9: the alert gaps were fixed straight away (IT alerts reach the
// administrator while there is no IT specialist, company account requests alert IT, overdue removals are reminded each business
// morning and escalated to the GM); these screens are the larger improvements, drawn first. Fictional people only.
const base = require('./pages70.cjs')[0];
const PRE = base.pre + `
var ADM_NAV = [{ items: [{ key: 'home', label: 'Home', icon: 'layout-dashboard', count: 6 }] },
  { label: 'Onboarding', items: [{ key: 'invitations', label: 'Invitations', icon: 'mail' }, { key: 'applications', label: 'Applications', icon: 'files', count: 2 }] },
  { label: 'Dispatch', items: [{ key: 'teams', label: 'Teams', icon: 'users' }, { key: 'dispatchers', label: 'Dispatchers', icon: 'user' }] },
  { label: 'IT', items: [{ key: 'it', label: 'IT tasks', icon: 'monitor', count: 7 }, { key: 'register', label: 'Accounts register', icon: 'users' }] },
  { label: 'Admin', items: [{ key: 'users', label: 'Staff accounts', icon: 'users' }, { key: 'security', label: 'Security', icon: 'shield-check', count: 1 }, { key: 'health', label: 'System health', icon: 'server-off', count: 2 }, { key: 'lists', label: 'Lists', icon: 'list-filter' }, { key: 'telegram', label: 'Telegram', icon: 'send' }, { key: 'settings', label: 'Settings', icon: 'settings' }] }];
var BEKA = { name: 'Morgan Ellis', role: 'System administrator' };`;
const STYLE = base.style
  + '.small{font-size:13px;line-height:20px}.muted{color:var(--muted-foreground)}'
  + '.tiles4{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:var(--space-4)}.tiles2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:var(--space-3)}'
  + '.two{display:grid;grid-template-columns:minmax(0,1.6fr) minmax(0,1fr);gap:var(--space-6);align-items:start}.half{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:var(--space-4);align-items:start}'
  + '.urg{list-style:none;margin:0;padding:0}.urg li{display:grid;grid-template-columns:28px minmax(0,1fr) auto;gap:var(--space-3);align-items:center;padding:var(--space-3) var(--space-5);border-top:1px solid var(--border)}.urg li:first-child{border-top:0}'
  + '.urg .uo-icon{width:20px;height:20px}.urg .d{color:var(--danger)}.urg .w{color:var(--warning)}.urg .i{color:var(--info,var(--primary))}.urg b{display:block;font:500 14px/20px var(--font-sans)}.urg span{font:400 13px/18px var(--font-sans);color:var(--muted-foreground)}'
  + '.grp{display:grid;gap:var(--space-2);margin:0}.grp h2{margin:0;font:600 13px/18px var(--font-sans);text-transform:uppercase;letter-spacing:.04em;color:var(--muted-foreground)}'
  + '.dlgbg{min-height:100%;display:grid;place-items:start center;padding:var(--space-6);background:var(--muted)}'
  + '.decide{border:1px dashed var(--warning-border,var(--border));border-radius:var(--radius-md);padding:var(--space-4);background:var(--warning-background,var(--card))}';
const G = 'IT and admin for a one-person department';
const page = (name, width, height, subtitle, body) => ({ name, group: G, width, height, subtitle, body, style: STYLE, pre: PRE });
const crumbs = (...labels) => `[${labels.map(label => `{ label: '${label}' }`).join(', ')}]`;
const esc = text => text.replace(/'/g, '’');
const NOTE = (title, text) => `h('div', { className: 'stack-sm' }, h('h3', null, '${esc(title)}'), h('p', { className: 'small muted' }, '${esc(text)}'))`;
const shell = (active, crumb, body) => `h(Shell, { active: '${active}', sections: ADM_NAV, user: BEKA, crumbs: ${crumb} },
  ${body})`;
const BADGE = (tone, label) => `h(U.Badge, { tone: '${tone}', dot: true }, '${esc(label)}')`;
const BTN = (label, variant = 'outline') => `h(U.Button, { size: 'sm', variant: '${variant}' }, '${esc(label)}')`;
const TABLE = (caption, cols, rows) => `h(U.Table, { caption: '${esc(caption)}', columns: [${cols.map(([key, label, extra]) => `{ key: '${key}', label: '${esc(label)}'${extra || ''} }`).join(', ')}],
    rows: [${rows.join(',\n      ')}] })`;
const ROW = obj => `{ ${Object.entries(obj).map(([k, v]) => `${k}: ${v.startsWith('h(') ? v : `'${esc(v)}'`}`).join(', ')} }`;
const DECIDE = (title, text) => `h('div', { className: 'decide stack-sm' }, h('div', { className: 'row' }, ${BADGE('warning', 'Needs your decision')}, h('b', null, '${esc(title)}')), h('p', { className: 'small', style: { margin: 0 } }, '${esc(text)}'))`;

// 1. Admin and IT home: one list by urgency ----------------------------------------------------------------------------------------
const URG = items => `h('ul', { className: 'urg' }, ${items.map(([tone, icon, title, detail, action]) => `h('li', null, h(U.Icon, { name: '${icon}', className: '${tone}' }), h('div', null, h('b', null, '${esc(title)}'), h('span', null, '${esc(detail)}')), ${BTN(action)})`).join(', ')})`;
const URGENT = [
  ['d', 'user-minus', 'Removal 2 days overdue: Taylor Brooks', 'Last day Dec 7 · 4 of 6 steps done · the GM was told this morning', 'Open removal'],
  ['d', 'shield-alert', 'Locked out after wrong codes: Casey Morgan', 'Dispatch manager · lock ends 10:42 AM', 'Unlock'],
  ['w', 'calendar-clock', 'Due today: removal for Jamie Fox', 'Last day today · remove access at the end of the day', 'Open removal'],
  ['w', 'monitor', 'Setup due today: Alex Kim starts tomorrow', 'Approved Dec 3 · 2 of 7 steps · target 3 business days', 'Open setup'],
  ['w', 'pause', 'Blocked: RingCentral for Drew Park', 'Waiting on RingCentral support since Dec 6', 'Open setup'],
  ['w', 'send', '2 Telegram messages failed', 'Telegram groups · IT group lost Dec 8 (bot removed)', 'Open System health'],
  ['i', 'key-round', '1 person required to use two-step hasn’t set it up', 'Avery Quinn · GM · hasn’t signed in since it became required', 'Open Security']];
const HOME_DESK = shell('home', crumbs('Home'), `h(U.PageHeader, { title: 'Good morning, Morgan', description: 'Everything waiting for IT and administration, most urgent first.' }),
  h('div', { className: 'tiles4' },
    h(U.StatCard, { label: 'Overdue', value: 1, hint: 'Removal past its day', tone: 'danger', href: '#' }),
    h(U.StatCard, { label: 'Due today', value: 2, hint: '1 removal · 1 setup', tone: 'warning', href: '#' }),
    h(U.StatCard, { label: 'Blocked', value: 1, hint: 'Waiting on someone else', tone: 'warning', href: '#' }),
    h(U.StatCard, { label: 'Alerts not delivered', value: 2, hint: 'Last 7 days', tone: 'neutral', href: '#' })),
  h('div', { className: 'two' },
    h(U.Card, { title: 'Needs you', description: 'Overdue first, then due today, blocked, alerts that didn’t go and security.', flush: true }, ${URG(URGENT)}),
    h('div', { className: 'stack' },
      h(U.Card, { title: 'Onboarding', actions: ${BTN('Open', 'ghost')} }, h(U.DescriptionList, { layout: 'rows', items: [{ label: 'Waiting for review', value: '2' }, { label: 'Approved, IT setting up', value: '3' }] })),
      h(U.Card, { title: 'Dispatch', actions: ${BTN('Open', 'ghost')} }, h(U.DescriptionList, { layout: 'rows', items: [{ label: 'Leaving', value: '2 · next last day Dec 12' }, { label: 'On leave', value: '1 · back Dec 15' }, { label: 'Seat asks from team leads', value: '1' }] })),
      h(U.Card, { title: 'IT this week', actions: ${BTN('Open IT tasks', 'ghost')} }, h(U.DescriptionList, { layout: 'rows', items: [{ label: 'Open', value: '7' }, { label: 'Scheduled removals', value: '2 · next Dec 12' }, { label: 'Finished this month', value: '11' }] })))),
  ${NOTE('What goes in Needs you', 'One list for one person: overdue removals (and setups past their target), then IT work due today, blocked tasks, Telegram or email that failed or is stuck, then security (lockouts, and people required to use two-step verification who haven’t set it up). Each row opens what it names; nothing here changes by itself. Department cards keep the counts the dashboard has today.')}`);
const HOME_PHONE = shell('home', crumbs('Home'), `h(U.PageHeader, { title: 'Good morning, Morgan' }),
  h('div', { className: 'tiles2' },
    h(U.StatCard, { label: 'Overdue', value: 1, tone: 'danger', href: '#' }), h(U.StatCard, { label: 'Due today', value: 2, tone: 'warning', href: '#' }),
    h(U.StatCard, { label: 'Blocked', value: 1, tone: 'warning', href: '#' }), h(U.StatCard, { label: 'Not delivered', value: 2, tone: 'neutral', href: '#' })),
  h(U.Card, { title: 'Needs you', flush: true }, ${URG(URGENT.slice(0, 4))}),
  ${NOTE('On a phone', 'Two tiles across, then Needs you; each row’s button opens its page. Department cards follow below.')}`);

// 2. Due dates on every IT task -----------------------------------------------------------------------------------------------------
const DUE = (text, tone) => tone ? `h('div', null, ${BADGE(tone, text)})` : `h('span', null, '${esc(text)}')`;
const TASK_ROWS = [
  ROW({ t: 'Removal', p: `h(U.Person, { name: 'Taylor Brooks', secondary: 'Northwind Freight' })`, s: `h(U.StatusBadge, { status: 'IN_PROGRESS' })`, d: DUE('Overdue 2 days · was due Dec 7', 'danger'), w: 'Last day Dec 7' }),
  ROW({ t: 'Removal', p: `h(U.Person, { name: 'Jamie Fox', secondary: 'Lakeside Carriers' })`, s: `h(U.StatusBadge, { status: 'PENDING' })`, d: DUE('Due today', 'warning'), w: 'Last day today' }),
  ROW({ t: 'Setup', p: `h(U.Person, { name: 'Alex Kim', secondary: 'Northwind Freight' })`, s: `h(U.StatusBadge, { status: 'IN_PROGRESS' })`, d: DUE('Due today', 'warning'), w: 'Starts Dec 10 · approved Dec 3' }),
  ROW({ t: 'Setup', p: `h(U.Person, { name: 'Drew Park', secondary: 'Blue Ridge Logistics' })`, s: `h(U.StatusBadge, { status: 'BLOCKED' })`, d: DUE('Due Dec 11'), w: 'Approved Dec 6 · 3 business days' }),
  ROW({ t: 'Close account', p: `h(U.Person, { name: 'Riley Santos', secondary: 'Cedar Line Carriers' })`, s: `h(U.StatusBadge, { status: 'PENDING' })`, d: DUE('Due Dec 12'), w: 'Asked Dec 8 · 3 business days' }),
  ROW({ t: 'Sign-in', p: `h(U.Person, { name: 'Lee Carter', secondary: 'Turn off' })`, s: `h(U.StatusBadge, { status: 'PENDING' })`, d: DUE('Due Dec 10'), w: 'Asked Dec 9 · 1 business day' }),
  ROW({ t: 'Load board seat', p: `h(U.Person, { name: 'Quinn Avery', secondary: 'Add · DAT' })`, s: `h(U.StatusBadge, { status: 'PENDING' })`, d: DUE('Due Dec 11'), w: 'Asked Dec 9 · 2 business days' })];
const TASKS_DESK = shell('it', crumbs('IT', 'IT tasks'), `h(U.PageHeader, { title: 'IT tasks', description: 'Accounts to set up, suspend, restore and remove. Each task has a due date; overdue ones come first.' }),
  h('div', { className: 'tiles4' },
    h(U.StatCard, { label: 'Overdue', value: 1, hint: 'Oldest due Dec 7', tone: 'danger', href: '#' }),
    h(U.StatCard, { label: 'Due today', value: 2, hint: '1 removal · 1 setup', tone: 'warning', href: '#' }),
    h(U.StatCard, { label: 'Blocked', value: 1, tone: 'warning', href: '#' }),
    h(U.StatCard, { label: 'Scheduled removals', value: 2, hint: 'Next: Dec 12', tone: 'info', href: '#' })),
  h(U.Card, { flush: true },
    h(U.FilterBar, { statuses: [{ key: 'o', label: 'Open', count: 7 }, { key: 'late', label: 'Overdue', count: 1 }, { key: 's', label: 'Setup', count: 2 }, { key: 'r', label: 'Removal', count: 2 }, { key: 'sch', label: 'Scheduled', count: 2 }, { key: 'f', label: 'Finished', count: 11 }], status: 'o', searchLabel: 'Search name, email or MC', query: '' }),
    ${TABLE('Open IT tasks', [['t', 'Task'], ['p', 'Person'], ['s', 'Status'], ['d', 'Due'], ['w', 'Why this date']], TASK_ROWS)}),
  ${NOTE('Due dates (targets for you to confirm)', 'Removal: the last day, or the day a manager asked to remove access now. Setup: the day before the new hire’s first day when a manager records it, else 3 business days after approval. Company account requests: 3 business days. Team lead sign-ins: 1 business day. Load board seats: 2 business days. Leave: the first day away to suspend, the day back to restore. The targets are a setting (Settings › IT targets). A setup’s first day needs a new optional field at approval; without it the target counts.')},
  ${NOTE('Overdue', 'A task is overdue the day after its due date (US Eastern). Overdue rows come first and get the red badge; the Overdue tab and tile count them. Removals past their day already send IT a count each business morning and the GM a count once one is a full day overdue (built Dec 9).')}`);
const TASKS_PHONE = shell('it', crumbs('IT tasks'), `h(U.PageHeader, { title: 'IT tasks' }),
  h('div', { className: 'tiles2' }, h(U.StatCard, { label: 'Overdue', value: 1, tone: 'danger', href: '#' }), h(U.StatCard, { label: 'Due today', value: 2, tone: 'warning', href: '#' })),
  h(U.Card, { flush: true }, ${TABLE('Open IT tasks', [['p', 'Person'], ['d', 'Due']], [
    ROW({ p: `h(U.Person, { name: 'Taylor Brooks', secondary: 'Removal' })`, d: DUE('Overdue 2 days', 'danger') }),
    ROW({ p: `h(U.Person, { name: 'Jamie Fox', secondary: 'Removal' })`, d: DUE('Due today', 'warning') }),
    ROW({ p: `h(U.Person, { name: 'Alex Kim', secondary: 'Setup' })`, d: DUE('Due today', 'warning') }),
    ROW({ p: `h(U.Person, { name: 'Drew Park', secondary: 'Setup · Blocked' })`, d: DUE('Dec 11') })])})`);

// 3. System health ------------------------------------------------------------------------------------------------------------------
const HEALTH_DESK = shell('health', crumbs('Admin', 'System health'), `h(U.PageHeader, { title: 'System health', description: 'What the workspace sends and runs by itself. Only administrators see this page; the public health check stays as it is.' }),
  h('div', { className: 'tiles4' },
    h(U.StatCard, { label: 'Not delivered', value: 2, hint: 'Failed in the last 7 days', tone: 'danger', href: '#' }),
    h(U.StatCard, { label: 'Stuck', value: 0, hint: 'Sending for over 10 minutes', tone: 'success' }),
    h(U.StatCard, { label: 'Telegram read', value: '1 min ago', hint: 'Last successful read', tone: 'success' }),
    h(U.StatCard, { label: 'Background jobs', value: '9 of 9', hint: 'Ran on time', tone: 'success' })),
  h(U.Card, { title: 'Messages not delivered', description: 'Every outbox: staff alerts, applicant updates, Telegram groups, Safety reminders and announcements. Never the text or address, which aren’t kept.', flush: true },
    ${TABLE('Messages not delivered', [['k', 'What'], ['o', 'Outbox'], ['to', 'To'], ['r', 'Why'], ['w', 'When'], ['x', 'Actions', ", srOnly: true, align: 'right'"]], [
      ROW({ k: 'IT setup waiting', o: 'Telegram groups', to: 'IT group', r: 'Bot removed from the group', w: 'Dec 8, 4:10 PM', x: BTN('Link the group again') }),
      ROW({ k: 'Decision update', o: 'Applicant updates', to: 'Applicant (email)', r: 'Mail server refused after 5 tries', w: 'Dec 7, 3:12 PM', x: BTN('Try again') }),
      ROW({ k: 'Safety reminder', o: 'Safety reminders', to: 'Marta Kowalski (driver)', r: 'Email refused after 5 tries', w: 'Dec 7, 8:05 AM', x: BTN('Check the driver’s email') }),
      ROW({ k: 'Announcement', o: 'Announcements', to: 'Blue team group', r: 'Not confirmed by Telegram', w: 'Dec 6, 2:31 PM', x: BTN('Check the group') })])}),
  h('div', { className: 'half' },
    h(U.Card, { title: 'Background jobs', description: 'When each last ran.', flush: true },
      ${TABLE('Background jobs', [['j', 'Job'], ['l', 'Last run'], ['s', 'State']], [
        ROW({ j: 'Telegram reading', l: '1 minute ago', s: BADGE('success', 'OK') }),
        ROW({ j: 'Outbox sweepers (5)', l: '2 minutes ago', s: BADGE('success', 'OK') }),
        ROW({ j: 'Last days, leave and overdue removals', l: '6 minutes ago', s: BADGE('success', 'OK') }),
        ROW({ j: 'Safety morning reminders', l: 'Today 8:00 AM', s: BADGE('success', 'OK') }),
        ROW({ j: 'Insurance reminders', l: '34 minutes ago', s: BADGE('success', 'OK') }),
        ROW({ j: 'Signed copies saved', l: '1 minute ago', s: BADGE('success', 'OK') }),
        ROW({ j: 'Leftover file cleanup', l: '3 hours ago', s: BADGE('success', 'OK') }),
        ROW({ j: 'Keeping records', l: 'Off', s: BADGE('neutral', 'Deleting off') })])}),
    h(U.Card, { title: 'Workspace', description: 'Nothing secret: versions and whether things are set up.' },
      h(U.DescriptionList, { layout: 'rows', items: [{ label: 'File storage', value: 'Google Cloud Storage · private bucket' }, { label: 'Database', value: 'PostgreSQL 17.2 · migration ItPeopleAlerts1793560000000' },
        { label: 'Email', value: 'Google Workspace (SMTP) · last sent 12 min ago' }, { label: 'Telegram bot', value: '@ugem_workspace_bot · privacy mode off' }, { label: 'Claude', value: 'Connected · 143 of 2,000 this month' }, { label: 'API version', value: 'main · Dec 9, 2026' }] }))),
  ${NOTE('Try again', 'It never sends from the page: it puts the row back in its outbox as waiting, once, so the usual claim and 5-try rules apply and the recipient is checked again when it goes. Offered for staff alerts, applicant decision updates and setup complete. Never for announcements (one may have landed), Safety reminders (a new reminder makes a new renewal link that replaces the driver’s), or a group the bot was removed from; the button says what to do instead.')},
  ${NOTE('Administrators only', 'The database version, migration and storage show only on this page. The public health endpoint keeps saying only that the API is up, with no versions or other details (AGENTS.md).')},
  ${NOTE('New recording needed', 'Job last-run times and the last successful Telegram read are only logged today. Each job would write its last run (time, finished or failed, counts only) to one small table, and the Telegram reader its last successful read. The database version and migration are read live. Retry is a new administrator-only route per outbox, with metadata-only events.')}`);
const RETRY = `h('div', { className: 'dlgbg' }, h(U.Dialog, { title: 'Try the decision update again?', description: 'It can be put back once. It then gets its normal 5 tries, and the recipient is checked again when it goes.', open: true, footer: [h(U.Button, { key: 'c', variant: 'outline' }, 'Cancel'), h(U.Button, { key: 's', icon: 'rotate-ccw' }, 'Try again')] },
  h(U.DescriptionList, { layout: 'rows', items: [{ label: 'What', value: 'Applicant decision update · Changes requested' }, { label: 'To', value: 'The applicant’s verified email' }, { label: 'Why it failed', value: 'The mail server refused it 5 times' }, { label: 'Still true?', value: 'Yes: the application still waits for changes (offered only then, and within 7 days)' }] }),
  h(U.Alert, { tone: 'info', title: 'Put back once' }, 'If its 5 tries fail again, it stays here and can’t be put back again. Nothing is sent from this page.')))`;
const HEALTH_PHONE = shell('health', crumbs('System health'), `h(U.PageHeader, { title: 'System health' }),
  h('div', { className: 'tiles2' }, h(U.StatCard, { label: 'Not delivered', value: 2, tone: 'danger', href: '#' }), h(U.StatCard, { label: 'Telegram read', value: '1 min', tone: 'success' })),
  h(U.Card, { title: 'Not delivered', flush: true }, ${TABLE('Not delivered', [['k', 'What'], ['x', 'Action', ", align: 'right'"]], [
    ROW({ k: `h(U.Person, { name: 'IT setup waiting', secondary: 'IT group · bot removed' })`, x: BTN('Link') }),
    ROW({ k: `h(U.Person, { name: 'Safety reminder', secondary: 'Driver email · refused' })`, x: BTN('Check') })])})`);

// 4. Security -------------------------------------------------------------------------------------------------------------------
const SEC_DESK = shell('security', crumbs('Admin', 'Security'), `h(U.PageHeader, { title: 'Security', description: 'Sign-ins, two-step verification and trusted devices for every staff account.' }),
  h(U.Alert, { tone: 'danger', title: 'Casey Morgan is locked out after 5 wrong codes', actions: h(U.Button, { size: 'sm', variant: 'outline', icon: 'lock' }, 'Unlock') }, 'The lock ends at 10:42 AM. Unlock only after checking with them that it was them. You can’t unlock your own account.'),
  h(U.Tabs, { value: 'p', items: [{ key: 'p', label: 'People', count: 14 }, { key: 'e', label: 'Events' }, { key: 'l', label: 'Lockouts', count: 1 }] }),
  h(U.Card, { flush: true },
    h(U.FilterBar, { searchLabel: 'Search name or email', query: '', sort: [{ value: 'last', label: 'Last sign-in' }, { value: 'name', label: 'Name' }] }),
    ${TABLE('Staff security', [['n', 'Person'], ['r', 'Role'], ['m', 'Two-step'], ['d', 'Trusted devices'], ['l', 'Last sign-in'], ['x', 'Actions', ", srOnly: true, align: 'right'"]], [
      ROW({ n: `h(U.Person, { name: 'Morgan Ellis', secondary: 'morgan.ellis@example.test' })`, r: 'Administrator', m: BADGE('success', 'Authenticator'), d: 'None (not allowed)', l: 'Today 8:02 AM', x: BTN('Open') }),
      ROW({ n: `h(U.Person, { name: 'Casey Morgan', secondary: 'casey.morgan@example.test' })`, r: 'Dispatch manager', m: BADGE('success', 'Email codes'), d: '2 · Chrome on Windows, Safari on iPhone', l: 'Yesterday 5:40 PM', x: BTN('Forget devices') }),
      ROW({ n: `h(U.Person, { name: 'Sloane Safety', secondary: 'sloane.safety@example.test' })`, r: 'Safety Director', m: BADGE('warning', 'Off'), d: '—', l: 'Dec 8', x: BTN('Open') }),
      ROW({ n: `h(U.Person, { name: 'Lee Carter', secondary: 'lee.carter@example.test' })`, r: 'Team lead', m: BADGE('warning', 'Off'), d: '—', l: 'Never', x: BTN('Open') })])}),
  h(U.Card, { title: 'Recent events', description: 'From the security history already recorded (staff_security_events): what happened and who did it, never codes or passwords.', flush: true },
    ${TABLE('Recent security events', [['w', 'When'], ['e', 'Event'], ['p', 'Account'], ['b', 'By']], [
      ROW({ w: 'Today 9:58 AM', e: 'Locked out after wrong codes', p: 'Casey Morgan', b: '—' }),
      ROW({ w: 'Today 8:02 AM', e: 'Trusted device used', p: 'Avery Quinn', b: '—' }),
      ROW({ w: 'Yesterday', e: 'Password set by an administrator', p: 'Lee Carter', b: 'Morgan Ellis' }),
      ROW({ w: 'Dec 7', e: 'New authenticator', p: 'Morgan Ellis', b: 'Morgan Ellis' })])}),
  ${NOTE('What it shows', 'Each person’s two-step method, their trusted devices with Forget, the last time they signed in, and the security history already recorded but never shown. Last sign-in needs one new column written at sign-in.')},
  ${NOTE('Unlock (new)', 'Today a lockout ends only by waiting or by a full two-step reset. Unlock clears the lock early after a confirmation, rechecks under the user-administration lock that the actor is an active administrator, writes a security event naming who unlocked whom, and is never offered for your own account. It never shows or resets codes. As the only administrator, if you are locked out nobody can unlock you: your recovery codes are your way back in, so keep them safe.')}`);
const UNLOCK = `h('div', { className: 'dlgbg' }, h(U.Dialog, { title: 'Unlock Casey Morgan?', description: 'They can try their code again at once. The wrong tries stay in the history.', open: true, footer: [h(U.Button, { key: 'c', variant: 'outline' }, 'Cancel'), h(U.Button, { key: 's', icon: 'lock' }, 'Unlock')] },
  h(U.DescriptionList, { layout: 'rows', items: [{ label: 'Locked', value: 'Today 9:58 AM · 5 wrong codes' }, { label: 'Lock ends by itself', value: '10:42 AM' }, { label: 'Two-step', value: 'Email codes' }] }),
  h(U.Checkbox, { checked: false, label: 'I checked with Casey that these tries were theirs' }),
  h('p', { className: 'small muted', style: { margin: 0 } }, 'Recorded as unlocked by you. Not offered for your own account.')))`;
const STAFF_DESK = shell('users', crumbs('Admin', 'Staff accounts'), `h(U.PageHeader, { title: 'Staff accounts', description: 'Everyone who signs in to the workspace.', actions: h(U.Button, { icon: 'user-plus' }, 'Add staff account') }),
  h(U.Card, { flush: true },
    h(U.FilterBar, { statuses: [{ key: 'a', label: 'Active', count: 14 }, { key: 'i', label: 'Inactive', count: 3 }], status: 'a', searchLabel: 'Search name or email', query: 'mor' }),
    h('div', { style: { padding: '0 var(--space-5) var(--space-3)' } }, h(U.Select, { label: 'Role', value: 'all', options: [{ value: 'all', label: 'Every role' }, { value: 'dm', label: 'Dispatch manager' }, { value: 'sd', label: 'Safety Director' }, { value: 'tl', label: 'Team lead' }] })),
    ${TABLE('Staff accounts', [['n', 'Person'], ['r', 'Role'], ['m', 'Two-step'], ['l', 'Last sign-in'], ['s', 'Status']], [
      ROW({ n: `h(U.Person, { name: 'Morgan Ellis', secondary: 'morgan.ellis@example.test' })`, r: 'Administrator', m: 'Authenticator', l: 'Today 8:02 AM', s: BADGE('success', 'Active') }),
      ROW({ n: `h(U.Person, { name: 'Casey Morgan', secondary: 'casey.morgan@example.test' })`, r: 'Dispatch manager', m: 'Email codes', l: 'Yesterday', s: BADGE('success', 'Active') })])}),
  ${NOTE('Staff accounts', 'Search by name or email, a Role filter and a Last sign-in column, so someone who never signs in stands out.')}`);
const SEC_PHONE = shell('security', crumbs('Security'), `h(U.PageHeader, { title: 'Security' }),
  h(U.Alert, { tone: 'danger', title: 'Casey Morgan is locked out', actions: h(U.Button, { size: 'sm', variant: 'outline' }, 'Unlock') }, 'Lock ends 10:42 AM.'),
  h(U.Card, { flush: true }, ${TABLE('Staff security', [['n', 'Person'], ['m', 'Two-step']], [
    ROW({ n: `h(U.Person, { name: 'Casey Morgan', secondary: 'Last sign-in yesterday' })`, m: BADGE('success', 'Email') }),
    ROW({ n: `h(U.Person, { name: 'Sloane Safety', secondary: 'Last sign-in Dec 8' })`, m: BADGE('warning', 'Off') })])})`);

// 5. Accounts register ----------------------------------------------------------------------------------------------------------
const REG_DESK = shell('register', crumbs('IT', 'Accounts register'), `h(U.PageHeader, { title: 'Accounts register', description: 'Every company email, RingCentral number and load board seat, with who holds it. IT and administrators only.', actions: h(U.Button, { variant: 'outline', icon: 'download' }, 'Export') }),
  h(U.Alert, { tone: 'warning', title: '2 accounts are still open for people who left', actions: h(U.Button, { size: 'sm', variant: 'outline' }, 'Show them') }, 'Taylor Brooks’s RingCentral number and one DAT seat. Their removals are open.'),
  h('div', { className: 'tiles4' },
    h(U.StatCard, { label: 'Company emails', value: 41, hint: '1 with no owner', tone: 'neutral' }),
    h(U.StatCard, { label: 'RingCentral numbers', value: 38, hint: '1 for someone who left', tone: 'warning' }),
    h(U.StatCard, { label: 'DAT sign-ins', value: '17 of 18', hint: 'Used of paid · 1 free', tone: 'success' }),
    h(U.StatCard, { label: 'Truckstop sign-ins', value: '11 of 10', hint: '1 more than paid · 12 people, 2 share one', tone: 'danger' })),
  h(U.Card, { flush: true },
    h(U.FilterBar, { statuses: [{ key: 'a', label: 'All', count: 108 }, { key: 'f', label: 'Needs a look', count: 3 }, { key: 'e', label: 'Emails', count: 41 }, { key: 'n', label: 'Numbers', count: 38 }, { key: 's', label: 'Seats', count: 29 }], status: 'f', searchLabel: 'Search email, number or person', query: '' }),
    ${TABLE('Accounts that need a look', [['a', 'Account'], ['k', 'Kind'], ['h', 'Holder'], ['f', 'Flag'], ['x', 'Actions', ", srOnly: true, align: 'right'"]], [
      ROW({ a: '(469) 555-0181 ext 204', k: 'RingCentral number', h: 'Taylor Brooks · left Dec 7', f: BADGE('danger', 'Open for someone who left'), x: BTN('Open removal') }),
      ROW({ a: 'Northwind DAT · taylor.brooks@example.test', k: 'Load board seat', h: 'Taylor Brooks · left Dec 7', f: BADGE('danger', 'Open for someone who left'), x: BTN('Open removal') }),
      ROW({ a: 'dispatch.desk@example.test', k: 'Company email', h: 'Nobody recorded', f: BADGE('warning', 'No owner'), x: BTN('Record holder or company mailbox') })])}),
  h(U.Card, { title: 'Paid seats', description: 'Typed in by IT from each provider’s invoice. Used is counted by sign-in, as providers bill: people sharing one sign-in count once.', actions: ${BTN('Edit paid seats')} },
    h(U.DescriptionList, { layout: 'rows', items: [{ label: 'DAT · Northwind DAT', value: '11 paid · 11 used' }, { label: 'DAT · Lakeside DAT', value: '7 paid · 6 used' }, { label: 'Truckstop · Northwind Truckstop', value: '10 paid · 11 sign-ins used (12 people)' }] })),
  ${NOTE('Who can open it', 'IT and administrators only, because it lists load board sign-ins, and a sign-in can be someone’s personal email. Dispatch managers and the GM keep what they see today on each dispatcher’s page, with sign-ins hidden.')},
  ${NOTE('Where it comes from', 'Read live from what is recorded (setups, managers’ records, accounts at other companies, shared accounts and seats); nothing is copied. Flags: still open for someone who left, no owner (a shared mailbox can be recorded as Company mailbox, no person, and stops being flagged), and more sign-ins used than paid. Export leaves out load board sign-ins, as the Dispatchers export does. Paid seats are one new number per load board account, typed by IT; never prices or invoices.')}`);
const PAID = `h('div', { className: 'dlgbg' }, h(U.Dialog, { title: 'Paid seats', description: 'How many seats each account pays for, from the provider’s invoice.', open: true, footer: [h(U.Button, { key: 'c', variant: 'outline' }, 'Cancel'), h(U.Button, { key: 's' }, 'Save')] },
  h(U.Input, { label: 'Northwind DAT', type: 'number', value: '11' }), h(U.Input, { label: 'Lakeside DAT', type: 'number', value: '7' }), h(U.Input, { label: 'Northwind Truckstop', type: 'number', value: '10', hint: '12 used now' })))`;
const REG_PHONE = shell('register', crumbs('Accounts register'), `h(U.PageHeader, { title: 'Accounts register' }),
  h('div', { className: 'tiles2' }, h(U.StatCard, { label: 'Needs a look', value: 3, tone: 'warning' }), h(U.StatCard, { label: 'Truckstop sign-ins', value: '11 of 10', tone: 'danger' })),
  h(U.Card, { flush: true }, ${TABLE('Needs a look', [['a', 'Account'], ['f', 'Flag']], [
    ROW({ a: `h(U.Person, { name: '(469) 555-0181', secondary: 'Taylor Brooks · left' })`, f: BADGE('danger', 'Left') }),
    ROW({ a: `h(U.Person, { name: 'dispatch.desk@…', secondary: 'Company email' })`, f: BADGE('warning', 'No owner') })])})`);

// 6. Cover when away -------------------------------------------------------------------------------------------------------------
const COVER = shell('settings', crumbs('Admin', 'Settings', 'IT'), `h(U.PageHeader, { title: 'Cover when IT is away', description: 'Who hears about IT work that waits, and who may do it.' }),
  h('div', { className: 'half' },
    h(U.Card, { title: 'Built Dec 9: who IT’s alerts reach' },
      h(U.DescriptionList, { layout: 'rows', items: [{ label: 'IT’s alerts', value: 'Every IT specialist, else every administrator' }, { label: 'Removals past their day', value: 'IT, each business morning (a count)' },
        { label: 'A full day overdue', value: 'Every GM, each business morning (a count)' }, { label: 'Company account requests', value: 'IT and IT’s group' }] })),
    h(U.TelegramPreview, { chat: 'UGEM Workspace', messages: [{ title: 'To the GM, 8:05 AM', text: '1 removal of a leaving person’s access is more than a day overdue in UGEM Workspace. The oldest was due Dec 7. IT may be away: check with them, or ask an administrator to cover.', time: '8:05 AM', button: 'Open IT tasks' }] })),
  ${DECIDE('A backup for IT (optional)', 'Choose one staff member who may work IT checklists while IT is away: setups, removals, leave, account requests and seats. They get IT’s alerts too while switched on, and everything they do is recorded as theirs. Today the GM reads IT tasks only.')},
  ${NOTE('Emergency administrator (decided Dec 9)', 'You are the only administrator: if you are away or lose your authenticator and recovery codes, nobody can manage staff accounts, unlock anyone or change settings. A second administrator account, never used day to day: its password sealed (printed, in a safe or with the owner), its own authenticator kept with it. This page shows when it last signed in, and every sign-in alerts you. It is marked as the emergency account, so it is never offered as a responsible manager, a hand-over target or an invitation’s manager, and gets no bell notices or IT alerts.')},
  h(U.Card, { title: 'Emergency administrator' }, h(U.DescriptionList, { layout: 'rows', items: [{ label: 'Account', value: 'emergency.admin@example.test' }, { label: 'Last signed in', value: 'Never' }, { label: 'Kept by', value: 'The owner, sealed' }] })),
  h(U.Card, { title: 'Backup for IT' },
    h('div', { className: 'stack' }, h(U.Select, { label: 'Who', value: 'gm', options: [{ value: 'gm', label: 'Avery Quinn · General manager' }, { value: 'dm', label: 'Casey Morgan · Dispatch manager' }] }),
      h(U.Switch, { label: 'They may work IT checklists now', description: 'Turn it off when IT is back. Changing a password or a staff account stays with administrators. They see the checked IT guides (section 68).', checked: false }))),
  ${NOTE('The minimum, already built', 'IT’s alerts reach the administrator while there is no IT specialist; overdue removals remind IT each business morning and the GM once one is a full day overdue. The backup choice above is new and waits for your decision.')}`);

// 7. Settings grouped ------------------------------------------------------------------------------------------------------------
const SET_CARD = (title, what, body) => `h(U.Card, { title: '${esc(title)}', description: '${esc(what)}' }, ${body})`;
const SETTINGS = shell('settings', crumbs('Admin', 'Settings'), `h(U.PageHeader, { title: 'Settings', description: 'Workspace-wide choices. Each says what it changes.' }),
  h('section', { className: 'grp' }, h('h2', null, 'Security'),
    ${SET_CARD('Two-step verification', 'Who must use a second step when signing in. Raising it signs nobody out; each person sets it up at their next sign-in.', `h(U.RadioGroup, { label: 'Required for', value: 'admins', cards: true, options: [{ value: 'admins', label: 'Administrators, the GM and view-only access', description: 'Today' }, { value: 'all', label: 'All staff', description: 'Recommended for production' }] })`)}),
  h('section', { className: 'grp' }, h('h2', null, 'Messages'),
    h('div', { className: 'half' },
      ${SET_CARD('Telegram', 'Which groups get which alerts, and who gets them by person. Changes apply to the next alert.', `h(U.Button, { variant: 'outline', iconRight: 'arrow-right' }, 'Open Telegram groups and alerts')`)},
      ${SET_CARD('Claude', 'Whether Claude reads the masked text of flagged claims-group messages, and the monthly limit.', `h(U.DescriptionList, { layout: 'rows', items: [{ label: 'Claude', value: 'On · 143 of 2,000 this month' }] }), h(U.Button, { variant: 'outline', iconRight: 'arrow-right' }, 'Open Claude settings')`)})),
  h('section', { className: 'grp' }, h('h2', null, 'IT'),
    ${SET_CARD('IT targets', 'Due dates on IT tasks (new, waiting for your approval). Changing them moves due dates on open tasks.', `h('div', { className: 'half' }, h(U.Input, { label: 'Setup, business days after approval', type: 'number', value: '3' }), h(U.Input, { label: 'Account requests, business days', type: 'number', value: '3' }))`)}),
  h('section', { className: 'grp' }, h('h2', null, 'Records'),
    ${SET_CARD('Keeping records', 'Whether records past their legal minimum are deleted on Mondays. Off by default; deleting starts 14 days after it is turned on.', `h(U.DescriptionList, { layout: 'rows', items: [{ label: 'Deleting', value: 'Off' }] }), h(U.Button, { variant: 'outline', iconRight: 'arrow-right' }, 'Open Keeping records')`)}),
  h(U.Alert, { tone: 'info', title: 'Recommendation: require two-step verification for all staff in production' }, 'The workspace holds real personal data, and a staff password alone opens it. Email codes and trusted devices keep it light for non-administrators. Your decision.')`);
const SETTINGS_PHONE = shell('settings', crumbs('Settings'), `h(U.PageHeader, { title: 'Settings' }),
  h('section', { className: 'grp' }, h('h2', null, 'Security'), ${SET_CARD('Two-step verification', 'Who must use a second step.', `h(U.DescriptionList, { layout: 'rows', items: [{ label: 'Required for', value: 'Administrators, GM, view only' }] })`)}),
  h('section', { className: 'grp' }, h('h2', null, 'Messages'), ${SET_CARD('Telegram', 'Groups and who gets alerts.', `h(U.Button, { variant: 'outline' }, 'Open')`)}, ${SET_CARD('Claude', 'On · 143 of 2,000.', `h(U.Button, { variant: 'outline' }, 'Open')`)}),
  h('section', { className: 'grp' }, h('h2', null, 'Records'), ${SET_CARD('Keeping records', 'Deleting is off.', `h(U.Button, { variant: 'outline' }, 'Open')`)})`);

module.exports = [
  page('AdminItHomeScreen', 1440, 1150, 'Admin and IT home: one list by urgency (overdue, due today, blocked, failed alerts, security) beside the department cards', HOME_DESK),
  page('AdminItHomePhoneScreen', 390, 1100, 'The home on a phone: four tiles, then Needs you', HOME_PHONE),
  page('ItTasksDueScreen', 1440, 1150, 'IT tasks with a due date on every task and overdue badges, overdue first', TASKS_DESK),
  page('ItTasksDuePhoneScreen', 390, 820, 'IT tasks due dates on a phone', TASKS_PHONE),
  page('SystemHealthScreen', 1440, 1300, 'System health (administrators): messages not delivered across every outbox, Telegram reading, background jobs, storage and database', HEALTH_DESK),
  page('SystemHealthRetryScreen', 1440, 700, 'Try a failed message again: once, only where sending twice can’t harm', RETRY),
  page('SystemHealthPhoneScreen', 390, 700, 'System health on a phone', HEALTH_PHONE),
  page('SecurityScreen', 1440, 1250, 'Security (administrators): each person’s two-step method, trusted devices, last sign-in, lockouts and the security history', SEC_DESK),
  page('SecurityUnlockScreen', 1440, 650, 'Unlock someone locked out by wrong codes', UNLOCK),
  page('SecurityPhoneScreen', 390, 700, 'Security on a phone', SEC_PHONE),
  page('StaffAccountsSearchScreen', 1440, 800, 'Staff accounts with search, a role filter and last sign-in', STAFF_DESK),
  page('AccountsRegisterScreen', 1440, 1250, 'Accounts register: every company email, number and seat with its holder, flags and paid seats against used', REG_DESK),
  page('AccountsRegisterPaidScreen', 1440, 650, 'Paid seats typed in by IT', PAID),
  page('AccountsRegisterPhoneScreen', 390, 700, 'Accounts register on a phone', REG_PHONE),
  page('CoverWhenAwayScreen', 1440, 1050, 'Cover when IT is away: the GM escalation built Dec 9, and an optional backup for IT (needs your decision)', COVER),
  page('SettingsGroupedScreen', 1440, 1250, 'Settings grouped: two-step policy, Telegram, Claude, IT targets and Keeping records, each saying what it changes', SETTINGS),
  page('SettingsGroupedPhoneScreen', 390, 1000, 'Settings grouped on a phone', SETTINGS_PHONE),
];
