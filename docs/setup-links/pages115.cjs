// Section 104 (drawn Dec 31, 2026, for approval; rules sheet docs/workflow/sheets/section-104-setup-links.md): a personal setup link
// instead of a first password. Fictional people and links only. The two-step and Google steps after it are the built ones.
const GM = require('./pages60.cjs').find(p => p.name === 'GmRoleScreen'), SIGN = require('./pages83.cjs').find(p => p.name === 'GoogleSetupOfferScreen');
const G = 'Setup links for staff accounts';
const T = text => `'${String(text).replace(/'/g, '’').replace(/\n/g, '\\n')}'`;
const CSS = '.sts{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:var(--space-5);padding:var(--space-6);align-items:start}.uo-dialog .two2{display:grid;grid-template-columns:1fr 1fr;gap:var(--space-4)}.lk{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:var(--space-3);padding:var(--space-3) var(--space-4);border:1px solid var(--border);border-radius:var(--radius-md)}.lk p{margin:0}.lk__t{min-width:0;flex:1 1 220px}.lk__a{display:flex;flex-wrap:wrap;gap:var(--space-2)}.strong{font:500 14px/20px var(--font-sans);margin:0}.small{font-size:13px;line-height:20px;margin:0}.muted{color:var(--muted-foreground)}.url{margin:0;padding:var(--space-3);border-radius:var(--radius-md);background:var(--muted);font:400 13px/20px var(--font-mono);overflow-wrap:anywhere}.msg{margin:4px 0 0;white-space:pre-line;padding:var(--space-3);border:1px solid var(--border);border-radius:var(--radius-md);font:400 13px/20px var(--font-sans);overflow-wrap:anywhere}.who{display:grid;gap:2px;margin:var(--space-5) 0;padding:var(--space-3) var(--space-4);border:1px solid var(--border);border-radius:var(--radius-md);background:var(--muted)}.who b{font:600 15px/22px var(--font-sans);overflow-wrap:anywhere}.who span{font:400 13px/20px var(--font-sans);color:var(--muted-foreground);overflow-wrap:anywhere}.acts{display:flex;flex-wrap:wrap;gap:var(--space-2);justify-content:flex-end}.cell{display:grid;gap:2px;justify-items:start}.pg{display:grid;gap:var(--space-3);align-content:start}.pg h2{margin:0;font:600 18px/26px var(--font-sans)}.bl{margin:0;padding-left:18px;display:grid;gap:4px;font-size:13px;line-height:20px}@media (max-width:1023px){.sts{grid-template-columns:minmax(0,1fr);padding:var(--space-4)}}@media (max-width:640px){.uo-dialog .two2{grid-template-columns:1fr}.acts{justify-content:flex-start}.acts .rownew{display:none}.uo-dialog .uo-btn,.lk .uo-btn,.acts .uo-btn,.pg .uo-btn{min-height:40px}}';
const page = (name, width, height, subtitle, body, from = GM) => ({ name, group: G, width, height, subtitle, body, style: from.style + CSS, pre: from.pre });
const P = (text, cls = 'small muted') => `h('p', { className: '${cls}' }, ${T(text)})`, STACK = (...parts) => `h('div', { className: 'stack' }, ${parts.join(', ')})`;
const IN = (label, value, more = '') => `h(U.Input, { label: ${T(label)}, value: ${T(value)}, width: 'full'${more} })`, SEL = (label, value) => `h(U.Select, { label: ${T(label)}, value: ${T(value)}, width: 'full', options: [${T(value)}] })`;
const TWO = (a, b) => `h('div', { className: 'two2' }, ${a}, ${b})`, BTN = (text, more = '') => `h(U.Button, { ${more} }, ${T(text)})`;
const DLG = (title, description, actions, body, more = '') => `h(U.Dialog, { title: ${T(title)}, ${description ? `description: ${T(description)}, ` : ''}${more}actions: ${actions} }, ${body})`;
const UNTIL = 'Sun, Jan 3, 3:12 PM', URL = 'https://workspace.example.test/login/set-up#made-up-example-3f9c1d7be2a84056';

// 1. Staff accounts ------------------------------------------------------------------------------------------------------------
const LINKS = { waiting: ['info', 'Link not used yet', 'Until Jan 3, 3:12 PM'], expired: ['warning', 'Link expired', 'Dec 27, 9:40 AM'], day: ['info', 'Link not used yet', 'Until Jan 1, 3:12 PM'], none: ['warning', 'No link', 'Can’t sign in yet'] };
const PEOPLE = [['Morgan Ellis', 'System administrator', 'Dec 31, 2026'], ['Casey Nguyen', 'Dispatch manager', 'Never', 'waiting'], ['Jamie Fox', 'Safety staff', 'Never', 'expired'], ['Robin Hale', 'IT specialist', 'Never', 'none'], ['Avery Quinn', 'Dispatch manager', 'Dec 30, 2026']];
const DREW = [['Drew Palmer', 'System administrator', 'Never', 'day']], TAYLOR = [['Taylor Brooks', 'Safety manager', 'Dec 29, 2026']];
const ROW = ([name, role, last, link]) => { const [tone, label, line] = LINKS[link] ?? [];
  return `{ n: h(U.Person, { name: ${T(name)}, secondary: ${T(`${name.toLowerCase().replace(' ', '.')}@example.test`)} }), r: ${T(role)}, l: ${T(last)}, s: h('div', { className: 'cell' }, h('span', { className: 'row' }, h(U.StatusBadge, { status: 'ACTIVE' }), ${link ? `h(U.Badge, { tone: '${tone}' }, ${T(label)})` : 'null'}), ${link ? P(line) : 'null'}), x: h('div', { className: 'acts' }, ${link === 'expired' || link === 'none' ? `h(U.Button, { size: 'sm', variant: 'outline', icon: 'link', className: 'rownew', 'aria-label': ${T(`New link for ${name}`)} }, 'New link'), ` : ''}h(U.Button, { size: 'sm', variant: 'outline', 'aria-label': ${T(`Edit ${name}`)} }, 'Edit')) }`; };
const ACCOUNTS = (dialog, more = []) => `h(Shell, { active: 'users', sections: WS_NAV, user: ADMIN, crumbs: [{ label: 'Admin' }, { label: 'Staff accounts' }] },
  h(U.PageHeader, { title: 'Staff accounts', description: 'People who can sign in to the workspace. Applicants don’t need accounts.', actions: h(U.Button, { icon: 'plus' }, 'Add staff member') }),
  h(U.Card, { flush: true }, h(U.FilterBar, { statuses: [{ key: 'a', label: 'Active', count: ${5 + more.length} }, { key: 'i', label: 'Inactive', count: 1 }, { key: 'l', label: 'All', count: ${6 + more.length} }], status: 'a', searchLabel: 'Search name or email', query: '' }),
    h(U.Table, { caption: 'Internal staff accounts', columns: [{ key: 'n', label: 'Name' }, { key: 'r', label: 'Role' }, { key: 'l', label: 'Last sign-in', muted: true, nowrap: true, hideBelow: 'md' }, { key: 's', label: 'Status' }, { key: 'x', label: 'Actions', srOnly: true, align: 'right' }], rows: [${[...PEOPLE, ...more].map(ROW).join(', ')}], footer: h('p', { className: 'small muted' }, '${5 + more.length} of ${6 + more.length} staff accounts · up to 200 shown.') }))${dialog ? `, ${dialog}` : ''})`;
const ADD = DLG('Add staff member', '', BTN('Create account'), STACK(TWO(IN('First name', 'Casey'), IN('Last name', 'Nguyen')), IN('Email', 'casey.nguyen@example.test'), TWO(SEL('Role', 'Dispatch manager'), SEL('Status', 'Active')),
  P('You’ll get a setup link to send them. They open it and choose their own password, so nobody else ever knows it.')));
const READY = ({ title, description, note, message }) => DLG(title, description, BTN('I’ve sent it', "icon: 'check'"), STACK(
  `h('div', null, ${P('Message to send', 'strong')}, h('p', { className: 'msg' }, ${T(message)}))`,
  `h('div', { className: 'lk__a' }, ${BTN('Copy message', "variant: 'outline', icon: 'copy'")}, ${BTN('Copy link only', "variant: 'ghost', icon: 'link'")})`,
  `h(U.Alert, { tone: 'warning', title: 'You won’t see this link again' }, ${T(note)})`), "cancelLabel: 'Close', ");
const NOTE = 'Send it to them privately, not in a group chat. Whoever opens it first can choose the password.';
const MESSAGE = (first, email, until, start = 'here is your UGEM Workspace account') => `Hi ${first}, ${start}. Open this link and choose your password:\n${URL}\nIt works once, until ${until}. Please don’t forward it.\nAfter that, sign in at https://workspace.example.test/login with ${email}.`;
const READY_NEW = READY({ title: 'Account created for Casey Nguyen', description: `Send Casey this link. It works once, until ${UNTIL}.`, note: NOTE, message: MESSAGE('Casey', 'casey.nguyen@example.test', UNTIL) });

// 2. The link in Edit, and its states --------------------------------------------------------------------------------------------
const BOX = (title, text, ...buttons) => `h('div', { className: 'lk' }, h('div', { className: 'lk__t' }, ${P(title, 'strong')}, ${P(text)}), ${buttons.length ? `h('div', { className: 'lk__a' }, ${buttons.join(', ')})` : 'null'})`;
const NEW = BTN('New link', "size: 'sm', variant: 'outline', icon: 'link'"), STOP = BTN('Cancel link', "size: 'sm', variant: 'ghost', className: 'danger-text'"), RESET = BTN('Reset password', "size: 'sm', variant: 'outline', icon: 'key-round'");
const WAITING = BOX('Setup link: not used yet', `You made it Dec 31, 3:12 PM. It works until ${UNTIL}.`, NEW, STOP);
const ENDS = 'Changing the email, role or status also ends Casey’s setup link, so you’ll need to send a new one. A name change doesn’t.';
const EDIT = DLG('Edit Casey Nguyen', '', BTN('Save changes'), STACK(TWO(IN('First name', 'Casey'), IN('Last name', 'Nguyen')), IN('Email', 'casey.nguyen@example.test'), TWO(SEL('Role', 'Dispatch manager'), SEL('Status', 'Active')), WAITING, `h(U.Alert, { tone: 'warning' }, ${T(ENDS)})`));
const RENEW = DLG('Make a new link for Casey Nguyen?', 'The link you sent on Dec 31 stops working. You’ll get a new one to send.', BTN('Make new link'), 'null', "size: 'sm', ");
const CANCEL = DLG('Cancel Casey Nguyen’s setup link?', 'It stops working now. The account stays, but Casey can’t sign in until you make a new link.', BTN('Cancel link', "variant: 'danger'"), 'null', "size: 'sm', tone: 'danger', cancelLabel: 'Keep link', ");
const CODE = `h(U.CodeInput, { label: 'Your authenticator code', length: 6, resend: false, hint: 'From your own app, not theirs. A recovery code doesn’t work here.' })`;
const ADMIN_NEW = DLG('Make a new link for Drew Palmer?', 'Drew is an administrator, so the link works for 24 hours. Any earlier link stops working.', BTN('Make new link'), STACK(P('Administrators who connected Telegram get a message.', 'small'), CODE), "size: 'sm', ");
const CARD = (title, ...body) => `h(U.Card, { title: ${T(title)} }, ${STACK(...body)})`;
const WARN = (title, text, tone = 'warning') => `h(U.Alert, { tone: '${tone}', title: ${T(title)} }, ${T(text)})`;
const STATES = `h('div', { className: 'sts' }, ${[
  CARD('Expired', BOX('Setup link: expired', 'It ended Dec 27, 9:40 AM without being used. Jamie can’t sign in yet.', NEW)),
  CARD('Cancelled, or ended by a change', BOX('No setup link', 'Robin can’t sign in until you send a new link.', NEW)),
  CARD('Used', BOX('Password', 'Casey chose it with your link on Dec 31, 3:40 PM. If that wasn’t Casey, use Secure account in Security.', RESET)),
  CARD('The account is off', BOX('No setup link', 'Turn the account on and save, then make a link.')),
  CARD('They used it while you were looking', WARN('Casey has already chosen a password', 'Nothing was changed. Reload to see it as it is now.', 'info'), BTN('Reload')),
  CARD('Another administrator just made one', WARN('Sam Reed made a link at 4:31 PM', 'Ask Sam for it. If you go on, that link stops working.'), BTN('Make it anyway')),
  CARD('The answer was lost', WARN('We don’t know if it worked', 'The connection was lost. If a link was made, it can’t be shown again. Reload, then make a new one.'), BTN('Reload')),
  CARD('Saving a change that ended a link', `h(U.Toast, { title: 'User updated', description: 'Their setup link stopped working. Make a new one to send.' })`),
  CARD('Closing before you copied it', WARN('Leave without copying this link?', 'It can’t be shown again.'), P('The browser asks, as it does for a password today.')),
].join(', ')})`;
const HISTORY = `h(Shell, { active: 'security', sections: WS_NAV, user: ADMIN, crumbs: [{ label: 'Admin' }, { label: 'Security' }] }, h(U.PageHeader, { title: 'Security', description: 'Sign-in safety for every staff account.' }), h(U.Card, { title: 'History', flush: true }, h(U.Table, { caption: 'Security history', columns: [{ key: 'w', label: 'What happened' }, { key: 'a', label: 'Account' }, { key: 'b', label: 'By' }, { key: 't', label: 'When', muted: true, nowrap: true }], rows: [${[
  ['Password chosen with a link', 'Setup link', 'Casey Nguyen', 'Casey Nguyen', 'Dec 31, 3:40 PM'], ['Setup link made', 'Works for 3 days', 'Casey Nguyen', 'Morgan Ellis', 'Dec 31, 3:12 PM'], ['Account created', 'Dispatch manager', 'Casey Nguyen', 'Morgan Ellis', 'Dec 31, 3:12 PM'], ['Setup link cancelled', '', 'Robin Hale', 'Morgan Ellis', 'Dec 30, 11:05 AM'], ['Reset link made', 'Signed out everywhere, works for 3 days', 'Taylor Brooks', 'Morgan Ellis', 'Dec 29, 10:20 AM']]
  .map(([what, detail, who, by, at]) => `{ w: h('div', null, h('div', null, ${T(what)}), ${detail ? P(detail) : 'null'}), a: ${T(who)}, b: ${T(by)}, t: ${T(at)} }`).join(', ')}] })))`;

// 3. What the person sees --------------------------------------------------------------------------------------------------------
const FRAME = inner => `h('div', { className: 'signin' }, h('section', { className: 'signin__hero' }, h('div', { className: 'signin__brand' }, h(U.LogoMark, { size: 'lg' }), h('span', null, 'UGEM Consulting')),
  h('div', null, h('p', { className: 'signin__kicker' }, 'UGEM Workspace'), h('h2', { className: 'signin__headline' }, 'People. Processes.', h('br'), 'One workspace.')), h('p', { className: 'signin__foot' }, 'Internal staff workspace')),
  h('section', { className: 'signin__panel' }, h('div', { className: 'signin__form mfa' }, h('div', { className: 'signin__mbrand' }, h(U.LogoMark, null), h('span', null, 'UGEM Workspace')), ${inner})))`;
const STEPS = (...rest) => `h('ol', { className: 'gsteps', 'aria-label': 'Setting up your account' }, h('li', { className: 'now', 'aria-current': 'step' }, h(U.Icon, { name: 'circle', size: 16 }), 'Password'), ${rest.map(step => `h('li', null, h(U.Icon, { name: 'circle', size: 16 }), ${T(step)})`).join(', ')})`;
const WHO = (name, email) => `h('div', { className: 'who' }, h('b', null, ${T(name)}), h('span', null, ${T(email)}))`;
const FIELDS = `h(U.Input, { label: 'New password', type: 'password', value: 'made-up-words-here', width: 'full', hint: 'Use 12–128 characters. A passphrase of several unrelated words works well.' }), h(U.Input, { label: 'Confirm new password', type: 'password', value: 'made-up-words-here', width: 'full' })`;
const OPEN = FRAME(`${STEPS('Two-step', 'Google (optional)')}, h('span', { className: 'mfa__icon', 'aria-hidden': 'true' }, h(U.Icon, { name: 'key-round' })), h('h1', { className: 'signin__title' }, 'Set up your account'), h('p', { className: 'muted' }, 'Choose a password only you know. This link is for:'),
  ${WHO('Casey Nguyen', 'casey.nguyen@example.test')}, h('div', { className: 'stack' }, ${FIELDS}, h(U.Button, { size: 'lg', block: true }, 'Save password and continue'), h('p', { className: 'small muted' }, 'Not you? Close this page and tell the person who sent the link. Nothing has been changed.'))`);
const PG = (label, title, text, ...rest) => `h(U.Card, { title: ${T(label)} }, h('div', { className: 'pg' }, h('h2', null, ${T(title)}), ${P(text)}${rest.length ? `, ${rest.join(', ')}` : ''}))`;
const WIDE = (text, variant = 'primary') => `h(U.Button, { block: true, variant: '${variant}' }, ${T(text)})`;
const STOPPED = `h('div', { className: 'sts' }, ${[
  PG('Used', 'This link was already used', 'If you chose the password, sign in with it. If you didn’t, tell your administrator now: someone else may have opened it.', WIDE('Go to sign in')),
  PG('Expired, cancelled, replaced, or the account is off', 'This link doesn’t work any more', 'It ran out, or a newer one replaced it. Use the newest link you were sent, or ask your administrator for a new one.', WIDE('Go to sign in', 'outline')),
  PG('Incomplete, or the page was refreshed', 'Open the whole link again', 'Go back to the message and open the link from there. It still works until you save a password.'),
  PG('Someone is signed in here', 'You’re signed in as Morgan Ellis', 'This link sets up Casey Nguyen’s account. To go on as Casey, sign out first.', WIDE('Sign out and continue'), WIDE('Back to the workspace', 'outline')),
  PG('The answer was lost', 'We don’t know if it was saved', 'The connection was lost. Try to sign in with the password you just chose. If it’s refused, open the link again.', WIDE('Go to sign in')),
  PG('Too many tries, or not ready yet', 'Try again later', 'Too many tries: wait 15 minutes. If the workspace is being updated: wait a few minutes. Your link still works.', WIDE('Try again', 'outline')),
].join(', ')})`;

// 4. Slices 2 and 3 ----------------------------------------------------------------------------------------------------------------
const RESET_ASK = DLG('Reset Taylor Brooks’s password?', 'Their current password stops working and they’re signed out everywhere.', BTN('Reset password', "variant: 'danger'"), STACK(P('You’ll get a reset link once, to send them. They choose the new password themselves.', 'small'), P('If someone else may be in the account, use Secure account in Security: this keeps Google and Telegram connected.', 'small')), "size: 'sm', tone: 'danger', ");
const RESET_READY = READY({ title: 'Reset link for Taylor Brooks', description: `Send Taylor this link. It works once, until ${UNTIL}.`, note: NOTE, message: MESSAGE('Taylor', 'taylor.brooks@example.test', UNTIL, 'your UGEM Workspace password was reset') });
const RESET_OPEN = FRAME(`h('span', { className: 'mfa__icon', 'aria-hidden': 'true' }, h(U.Icon, { name: 'key-round' })), h('h1', { className: 'signin__title' }, 'Choose a new password'), h('p', { className: 'muted' }, 'An administrator reset your password. This link is for:'), ${WHO('Taylor Brooks', 'taylor.brooks@example.test')}, h('div', { className: 'stack' }, ${FIELDS}, h(U.Button, { size: 'lg', block: true }, 'Save password and continue'), h('p', { className: 'small muted' }, 'Not you? Close this page and tell the person who sent the link.'))`);
const ADMIN_READY = READY({ title: 'Account created for Drew Palmer', description: 'Send Drew this link. It works once, until Fri, Jan 1, 3:12 PM.', note: 'Drew is an administrator, so it lasts 24 hours. Send it privately. Whoever opens it first can choose the password.', message: MESSAGE('Drew', 'drew.palmer@example.test', 'Fri, Jan 1, 3:12 PM') });
const BACK = dialog => `h('div', { className: 'dlgbg', style: { padding: 'var(--space-4)' } }, ${dialog})`;

module.exports = [
  page('SetupLinkAddScreen', 1366, 900, 'Add staff member: the same form, and a link instead of a first password', ACCOUNTS(ADD)),
  page('SetupLinkReadyScreen', 1366, 1050, 'The link, shown once, with a message ready to send', ACCOUNTS(READY_NEW)),
  page('SetupLinkAccountsScreen', 1366, 700, 'Staff accounts: a link not used yet, expired, or none, with New link where it is needed', ACCOUNTS()),
  page('SetupLinkEditScreen', 1366, 1000, 'Edit: until when the link works, New link and Cancel link', ACCOUNTS(EDIT)),
  page('SetupLinkNewScreen', 1366, 760, 'New link while the old one still works', ACCOUNTS(RENEW)),
  page('SetupLinkCancelScreen', 1366, 760, 'Cancel link: the account stays, without a way in', ACCOUNTS(CANCEL)),
  page('SetupLinkStatesScreen', 1366, 900, 'What Staff accounts says in every other case', STATES),
  page('SetupLinkOpenScreen', 1366, 860, 'The person opens the link: whose account it is, and a password only they know', OPEN, SIGN),
  page('SetupLinkStoppedScreen', 1366, 800, 'The link’s page when it can’t go on', STOPPED, SIGN),
  page('SetupLinkHistoryScreen', 1366, 640, 'The security history: links made, cancelled and used, never the link', HISTORY),
  page('SetupLinkAdminScreen', 1366, 780, 'Slice 2: an administrator’s link asks for your own code', ACCOUNTS(ADMIN_NEW, DREW)),
  page('SetupLinkAdminReadyScreen', 1366, 1050, 'Slice 2: an administrator’s link lasts 24 hours', ACCOUNTS(ADMIN_READY, DREW)),
  page('SetupLinkResetScreen', 1366, 780, 'Slice 2: Reset password makes a link too', ACCOUNTS(RESET_ASK, TAYLOR)),
  page('SetupLinkResetReadyScreen', 1366, 1050, 'Slice 2: the reset link, shown once', ACCOUNTS(RESET_READY, TAYLOR)),
  page('SetupLinkResetOpenScreen', 1366, 820, 'Slice 2: what someone with a reset link sees', RESET_OPEN, SIGN),
  page('SetupLinkReadyPhoneScreen', 390, 1000, 'The link on an administrator’s phone', BACK(READY_NEW)),
  page('SetupLinkAccountsPhoneScreen', 390, 1500, 'Staff accounts on a phone', ACCOUNTS()),
  page('SetupLinkEditPhoneScreen', 390, 1000, 'Edit on a phone', BACK(EDIT)),
  page('SetupLinkOpenPhoneScreen', 390, 860, 'The person’s page on their phone', OPEN, SIGN),
  page('SetupLinkStoppedPhoneScreen', 390, 1700, 'The link can’t go on, on a phone', STOPPED, SIGN),
];
