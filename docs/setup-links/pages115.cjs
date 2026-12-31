// Section 104 (drawn Dec 31, 2026, for approval; rules sheet docs/workflow/sheets/section-104-setup-links.md): a personal setup link
// instead of a first password. Fictional people and links only. The two-step and Google steps after it are the built ones.
const GM = require('./pages60.cjs').find(p => p.name === 'GmRoleScreen'), SIGN = require('./pages83.cjs').find(p => p.name === 'GoogleSetupOfferScreen');
const G = 'Setup links for staff accounts';
const T = text => `'${String(text).replace(/'/g, '’').replace(/\n/g, '\\n')}'`;
const CSS = '.sts{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:var(--space-5);padding:var(--space-6);align-items:start}.uo-dialog .two2{display:grid;grid-template-columns:1fr 1fr;gap:var(--space-4)}.lk{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:var(--space-3);padding:var(--space-3) var(--space-4);border:1px solid var(--border);border-radius:var(--radius-md)}.lk p{margin:0}.lk__t{min-width:0;flex:1 1 220px}.lk__a{display:flex;flex-wrap:wrap;gap:var(--space-2)}.strong{font:500 14px/20px var(--font-sans);margin:0}.small{font-size:13px;line-height:20px;margin:0}.muted{color:var(--muted-foreground)}.url{margin:0;padding:var(--space-3);border-radius:var(--radius-md);background:var(--muted);font:400 13px/20px var(--font-mono);overflow-wrap:anywhere}.msg{margin:4px 0 0;white-space:pre-line;padding:var(--space-3);border:1px solid var(--border);border-radius:var(--radius-md);font:400 13px/20px var(--font-sans);overflow-wrap:anywhere}.who{display:grid;gap:2px;margin:var(--space-5) 0;padding:var(--space-3) var(--space-4);border:1px solid var(--border);border-radius:var(--radius-md);background:var(--muted)}.who b{font:600 15px/22px var(--font-sans);overflow-wrap:anywhere}.who span{font:400 13px/20px var(--font-sans);color:var(--muted-foreground);overflow-wrap:anywhere}.acts{display:flex;flex-wrap:wrap;gap:var(--space-2);justify-content:flex-end}.cell{display:grid;gap:2px;justify-items:start}.tag{display:inline-flex;align-items:center;gap:4px;height:22px;padding:0 8px;border:1px dashed var(--border);border-radius:var(--radius-md);font:500 12px/16px var(--font-sans);color:var(--muted-foreground);white-space:nowrap}.pg{display:grid;gap:var(--space-3);align-content:start}.pg h2{margin:0;font:600 18px/26px var(--font-sans)}.bl{margin:0;padding-left:18px;display:grid;gap:4px;font-size:13px;line-height:20px}@media (max-width:1023px){.sts{grid-template-columns:minmax(0,1fr);padding:var(--space-4)}}@media (max-width:640px){.uo-dialog .two2{grid-template-columns:1fr}.acts{justify-content:flex-start}.uo-dialog .uo-btn,.lk .uo-btn,.acts .uo-btn,.pg .uo-btn{min-height:40px}}';
const page = (name, width, height, subtitle, body, from = GM) => ({ name, group: G, width, height, subtitle, body, style: from.style + CSS, pre: from.pre });
const P = (text, cls = 'small muted') => `h('p', { className: '${cls}' }, ${T(text)})`, STACK = (...parts) => `h('div', { className: 'stack' }, ${parts.join(', ')})`;
const IN = (label, value, more = '') => `h(U.Input, { label: ${T(label)}, value: ${T(value)}, width: 'full'${more} })`, SEL = (label, value) => `h(U.Select, { label: ${T(label)}, value: ${T(value)}, width: 'full', options: [${T(value)}] })`;
const TWO = (a, b) => `h('div', { className: 'two2' }, ${a}, ${b})`, BTN = (text, more = '') => `h(U.Button, { ${more} }, ${T(text)})`;
const DLG = (title, description, actions, body, more = '') => `h(U.Dialog, { title: ${T(title)}, ${description ? `description: ${T(description)}, ` : ''}${more}actions: ${actions} }, ${body})`;
const UNTIL = 'Sun, Jan 3, 3:12 PM', URL = 'https://workspace.example.test/login/set-up#made-up-example-3f9c1d7be2a84056';

// 1. Staff accounts ------------------------------------------------------------------------------------------------------------
const LINKS = { waiting: ['info', 'Link not used yet', 'Until Jan 3, 3:12 PM'], expired: ['warning', 'Link expired', 'Dec 27, 9:40 AM'], day: ['info', 'Link not used yet', 'Until Jan 1, 3:12 PM'], none: ['warning', 'No link', 'Can’t sign in yet'] };
const PEOPLE = [['Morgan Ellis', 'System administrator', 'Dec 31, 2026'], ['Casey Nguyen', 'Dispatch manager', 'Never', 'waiting'], ['Jamie Fox', 'Safety staff', 'Never', 'expired', 'Company documents'], ['Robin Hale', 'IT specialist', 'Never', 'none'], ['Avery Quinn', 'Dispatch manager', 'Dec 30, 2026', undefined, 'Safety']];
const DREW = [['Drew Palmer', 'System administrator', 'Never', 'day']], TAYLOR = [['Taylor Brooks', 'Safety manager', 'Dec 29, 2026']];
const ROW = ([name, role, last, link, view]) => { const [tone, label, line] = LINKS[link] ?? [];
  return `{ n: h(U.Person, { name: ${T(name)}, secondary: ${T(`${name.toLowerCase().replace(' ', '.')}@example.test`)} }), r: ${T(role)}, v: ${view ? `h('span', { className: 'tag' }, h(U.Icon, { name: 'eye', size: 14 }), ${T(view)})` : `h('span', { className: 'muted' }, '—')`}, l: ${T(last)}, s: h('div', { className: 'cell' }, h('span', { className: 'row' }, h(U.StatusBadge, { status: 'ACTIVE' }), ${link ? `h(U.Badge, { tone: '${tone}' }, ${T(label)})` : 'null'}), ${link ? P(line) : 'null'}), x: h('div', { className: 'acts' }, h(U.Button, { size: 'sm', variant: 'outline', 'aria-label': ${T(`Edit ${name}`)} }, 'Edit')) }`; };
const ACCOUNTS = (dialog, more = []) => `h(Shell, { active: 'users', sections: WS_NAV, user: ADMIN, crumbs: [{ label: 'Admin' }, { label: 'Staff accounts' }] },
  h(U.PageHeader, { title: 'Staff accounts', description: 'People who can sign in to the workspace. Applicants don’t need accounts.', actions: h(U.Button, { icon: 'plus' }, 'Add staff member') }),
  h(U.Card, { flush: true }, h(U.FilterBar, { statuses: [{ key: 'a', label: 'Active', count: ${5 + more.length} }, { key: 'i', label: 'Inactive', count: 1 }, { key: 'l', label: 'All', count: ${6 + more.length} }], status: 'a', searchLabel: 'Search name or email', query: '', sort: ['Every role'], sortValue: 'Every role' }),
    h(U.Table, { caption: 'Internal staff accounts', columns: [{ key: 'n', label: 'Name' }, { key: 'r', label: 'Role' }, { key: 'v', label: 'Also views' }, { key: 'l', label: 'Last sign-in', muted: true, nowrap: true, hideBelow: 'md' }, { key: 's', label: 'Status' }, { key: 'x', label: 'Actions', srOnly: true, align: 'right' }], rows: [${[...PEOPLE, ...more].map(ROW).join(', ')}], footer: h('p', { className: 'small muted' }, '${5 + more.length} of ${6 + more.length} staff accounts · up to 200 shown.') }))${dialog ? `, ${dialog}` : ''})`;
const ADD = DLG('Add staff member', '', BTN('Create account'), STACK(TWO(IN('First name', 'Casey'), IN('Last name', 'Nguyen')), IN('Email', 'casey.nguyen@example.test'), TWO(SEL('Role', 'Dispatch manager'), SEL('Status', 'Active')),
  P('You’ll get a setup link to send them. They open it and choose their own password, so you never see it.')));
const READY = ({ title, description, note, message }) => DLG(title, description, BTN('Copy message', "icon: 'copy'"), STACK(
  `h('div', null, ${P('Message to send', 'strong')}, h('p', { className: 'msg' }, ${T(message)}))`,
  `h('div', { className: 'lk__a' }, ${BTN('Copy link only', "variant: 'outline', size: 'sm', icon: 'link'")})`,
  `h(U.Alert, { tone: 'warning', title: 'You won’t see this link again' }, ${T(note)})`), "cancelLabel: 'Close', ");
const NOTE = 'Send it to them privately, not in a group chat. Whoever opens it first can choose the password.';
const MESSAGE = (first, email, until, start = 'here is your UGEM Workspace account') => `Hi ${first}, ${start}. Open this link and choose your password:\n${URL}\nIt works once, until ${until} US Eastern time. Please don’t forward it.\nNext time, sign in at https://workspace.example.test/login with ${email}.`;
const READY_AGAIN = READY({ title: 'New setup link for Casey Nguyen', description: `The earlier link no longer works. Send Casey this one: it works once, until ${UNTIL}.`, note: NOTE, message: MESSAGE('Casey', 'casey.nguyen@example.test', UNTIL) });
const READY_NEW = READY({ title: 'Account created for Casey Nguyen', description: `Send Casey this link. It works once, until ${UNTIL}.`, note: NOTE, message: MESSAGE('Casey', 'casey.nguyen@example.test', UNTIL) });

// 2. The link in Edit, and its states --------------------------------------------------------------------------------------------
const BOX = (title, text, ...buttons) => `h('div', { className: 'lk' }, h('div', { className: 'lk__t' }, ${P(title, 'strong')}, ${P(text)}), ${buttons.length ? `h('div', { className: 'lk__a' }, ${buttons.join(', ')})` : 'null'})`;
const NEW = BTN('New link', "size: 'sm', variant: 'outline', icon: 'link'"), RESET = BTN('Reset password', "size: 'sm', variant: 'outline', icon: 'key-round'");
const WAITING = BOX('Setup link: not used yet', `You made it Dec 31, 3:12 PM. It works until ${UNTIL}.`, NEW);
const ENDS = 'Changing the email, role or status also ends Casey’s setup link, so you’ll need to send a new one. A name change doesn’t.';
const EDIT = DLG('Edit Casey Nguyen', '', BTN('Save changes'), STACK(TWO(IN('First name', 'Casey'), IN('Last name', 'Nguyen')), IN('Email', 'casey.nguyen@example.test'), TWO(SEL('Role', 'Dispatch manager'), SEL('Status', 'Active')), WAITING, `h(U.Alert, { tone: 'warning' }, ${T(ENDS)})`));
const RENEW = DLG('Make a new link for Casey Nguyen?', 'The link made on Dec 31 stops working. You’ll get a new one to send.', BTN('Make new link'), 'null', "size: 'sm', ");
const CODE = `h(U.CodeInput, { label: 'Your authenticator code', length: 6, resend: false, hint: 'From your own app, not theirs. A recovery code doesn’t work here.' })`;
const ADMIN_NEW = DLG('Make a new link for Drew Palmer?', 'Drew is an administrator, so the link works for 24 hours. Any earlier link stops working.', BTN('Make new link'), STACK(P('Administrators who connected Telegram get a message.', 'small'), CODE), "size: 'sm', ");
const CARD = (title, ...body) => `h(U.Card, { title: ${T(title)} }, ${STACK(...body)})`;
const WARN = (title, text, tone = 'warning') => `h(U.Alert, { tone: '${tone}', title: ${T(title)} }, ${T(text)})`;
const STATES = `h('div', { className: 'sts' }, ${[
  CARD('Expired', BOX('Setup link: expired', 'It ended Dec 27, 9:40 AM without being used. Jamie can’t sign in yet.', NEW)),
  CARD('A change to the account ended it', BOX('No setup link', 'Robin can’t sign in until you send a new link.', NEW)),
  CARD('Used', BOX('Password', 'Chosen with a setup link on Dec 31, 3:40 PM. If that wasn’t Casey, use Secure account in Security.', RESET)),
  CARD('You changed something and haven’t saved', BOX('Setup link: not used yet', 'Save your changes first, then make a new link.')),
  CARD('The account is off', BOX('No setup link', 'Set Status to Active and save. Then make a link.')),
  CARD('Someone else made it', BOX('Setup link: not used yet', `Sam Reed made it Dec 31, 3:12 PM. It works until ${UNTIL}.`, NEW)),
  CARD('After saving a change that ended it', WARN('Casey’s setup link stopped working', 'Casey can’t sign in until you send a new one.'), NEW, P('It stays on the page until you close it. If you turned the account off, it only says the link stopped.')),
  CARD('They used it while you were looking', WARN('Casey has already chosen a password', 'Nothing was changed. Reload to see it as it is now.', 'info'), BTN('Reload')),
  CARD('Another administrator just made one', WARN('Sam Reed made a link at 4:31 PM', 'Ask Sam for it. If you go on, that link stops working.'), BTN('Make it anyway')),
  CARD('The answer was lost', WARN('We don’t know if it worked', 'The connection was lost. If a link was made, it can’t be shown again. Reload, then make a new one.'), BTN('Reload')),
  CARD('Closing before you copied it', WARN('Leave without copying this link?', 'It can’t be shown again.'), P('The browser asks, as it does for a password today.')),
  CARD('Adding someone as Inactive', P('Turn the account on when they start. Then make a setup link to send them.', 'small'), P('The words under the form change to this, and no link is made.')),
].join(', ')})`;
const RESET_STATES = `h('div', { className: 'sts' }, ${[
  CARD('Waiting', BOX('Reset link: not used yet', `You made it Dec 31, 3:12 PM. It works until ${UNTIL}. Taylor’s old password no longer works.`, NEW)),
  CARD('Expired', BOX('Reset link: expired', 'It ended Dec 27, 9:40 AM without being used. Taylor has no password until you send a new link.', NEW)),
  CARD('A change to the account ended it', BOX('No reset link', 'Taylor has no password until you send a new link.', NEW)),
  CARD('After New link', P('New reset link for Taylor Brooks', 'strong'), P(`The earlier link no longer works. Send Taylor this one: it works once, until ${UNTIL}.`)),
  CARD('In the list', `h('div', { className: 'lk__a' }, h(U.Badge, { tone: 'info' }, 'Reset link not used yet'), h(U.Badge, { tone: 'warning' }, 'Reset link expired'), h(U.Badge, { tone: 'warning' }, 'No password'))`),
  CARD('Taylor tries Sign in with Google first', WARN('Use the link you were sent first', 'Your password was reset. Open the reset link, or ask your administrator for a new one.')),
].join(', ')})`;
const HISTORY = `h(Shell, { active: 'security', sections: WS_NAV, user: ADMIN, crumbs: [{ label: 'Admin' }, { label: 'Security' }] }, h(U.PageHeader, { title: 'Security', description: 'Sign-in safety for every staff account.' }), h(U.Card, { title: 'History', flush: true }, h(U.Table, { caption: 'Security history', columns: [{ key: 'w', label: 'What happened' }, { key: 'a', label: 'Account' }, { key: 'b', label: 'By' }, { key: 't', label: 'When', muted: true, nowrap: true }], rows: [${[
  ['Password chosen with a link', 'Setup link', 'Casey Nguyen', 'Whoever had the link', 'Dec 31, 3:40 PM'], ['Setup link made', 'Works for 3 days', 'Casey Nguyen', 'Morgan Ellis', 'Dec 31, 3:12 PM'], ['Account created', 'Dispatch manager', 'Casey Nguyen', 'Morgan Ellis', 'Dec 31, 3:12 PM'], ['Role changed', 'Safety staff to IT specialist', 'Robin Hale', 'Morgan Ellis', 'Dec 30, 11:05 AM'], ['Reset link made', 'Signed out everywhere, works for 3 days', 'Taylor Brooks', 'Morgan Ellis', 'Dec 29, 10:20 AM']]
  .map(([what, detail, who, by, at]) => `{ w: h('div', null, h('div', null, ${T(what)}), ${detail ? P(detail) : 'null'}), a: ${T(who)}, b: ${T(by)}, t: ${T(at)} }`).join(', ')}] })))`;

// 3. What the person sees --------------------------------------------------------------------------------------------------------
const FRAME = inner => `h('div', { className: 'signin' }, h('section', { className: 'signin__hero' }, h('div', { className: 'signin__brand' }, h(U.LogoMark, { size: 'lg' }), h('span', null, 'UGEM Consulting')),
  h('div', null, h('p', { className: 'signin__kicker' }, 'UGEM Workspace'), h('h2', { className: 'signin__headline' }, 'People. Processes.', h('br'), 'One workspace.')), h('p', { className: 'signin__foot' }, 'Internal staff workspace')),
  h('section', { className: 'signin__panel' }, h('div', { className: 'signin__form mfa' }, h('div', { className: 'signin__mbrand' }, h(U.LogoMark, null), h('span', null, 'UGEM Workspace')), ${inner})))`;
const STEPS = (...rest) => `h('ol', { className: 'gsteps', 'aria-label': 'Setting up your account' }, h('li', { className: 'now', 'aria-current': 'step' }, h(U.Icon, { name: 'circle', size: 16 }), 'Password'), ${rest.map(step => `h('li', null, h(U.Icon, { name: 'circle', size: 16 }), ${T(step)})`).join(', ')})`;
const WHO = (name, email) => `h('div', { className: 'who' }, h('b', null, ${T(name)}), h('span', null, ${T(email)}))`;
const FIELD_SET = (second = 'made-up-words-here', error = '') => `h(U.Input, { label: 'New password', type: 'password', value: 'made-up-words-here', width: 'full', hint: 'Use 12–128 characters. A passphrase of several unrelated words works well.' }), h(U.Input, { label: 'Confirm new password', type: 'password', value: '${second}', width: 'full'${error ? `, error: '${error}'` : ''} })`, FIELDS = FIELD_SET();
const OPEN_WITH = fields => FRAME(`${STEPS('Two-step', 'Google (optional)')}, h('span', { className: 'mfa__icon', 'aria-hidden': 'true' }, h(U.Icon, { name: 'key-round' })), h('h1', { className: 'signin__title' }, 'Set up your account'), h('p', { className: 'muted' }, 'Choose a password only you know. This link is for:'),
  ${WHO('Casey Nguyen', 'casey.nguyen@example.test')}, h('div', { className: 'stack' }, ${fields}, h(U.Button, { size: 'lg', block: true }, 'Save password and continue'), h('p', { className: 'small muted' }, 'Not you? Close this page and tell the person who sent the link. Nothing has been changed.'))`);
const OPEN = OPEN_WITH(FIELDS), MISMATCH = OPEN_WITH(FIELD_SET('made-up-words', 'The passwords do not match.'));
const PG = (label, title, text, ...rest) => `h(U.Card, { title: ${T(label)} }, h('div', { className: 'pg' }, h('h2', null, ${T(title)}), ${P(text)}${rest.length ? `, ${rest.join(', ')}` : ''}))`;
const WIDE = (text, variant = 'primary') => `h(U.Button, { block: true, variant: '${variant}' }, ${T(text)})`;
const STOPPED = `h('div', { className: 'sts' }, ${[
  PG('Used', 'This link was already used', 'If you chose the password, sign in with it. If you didn’t, tell your administrator now: someone else may have opened it.', WIDE('Go to sign in')),
  PG('Expired, replaced, ended by a change, or the account is off', 'This link doesn’t work any more', 'It may have expired or been replaced. If you were sent a newer link, use that one. If not, ask your administrator.', WIDE('Go to sign in', 'outline')),
  PG('Incomplete, or the page was refreshed', 'Open the whole link again', 'Go back to the message and open the link from there. It still works until you save a password.'),
  PG('Someone is signed in here', 'You’re signed in as Morgan Ellis', 'This link sets up Casey Nguyen’s account. To go on as Casey, sign out first.', WIDE('Sign out and continue'), WIDE('Back to the workspace', 'outline')),
  PG('The answer was lost', 'We don’t know if it was saved', 'The connection was lost. Try to sign in with the password you just chose. If it’s refused, open the link again.', WIDE('Go to sign in')),
  PG('Too many tries', 'Too many tries', 'Try again in 15 minutes. Your link still works.', WIDE('Try again', 'outline')),
  PG('The workspace is being updated, or can’t be reached', 'Not ready yet', 'Your link still works. Try again in a few minutes.', WIDE('Try again', 'outline')),
  PG('While it checks', 'Checking your link…', 'This can take up to a minute.'),
].join(', ')})`;

// 4. Slices 3 and 4 ----------------------------------------------------------------------------------------------------------------
const RESET_ASK = DLG('Reset Taylor Brooks’s password?', 'Their current password stops working and they’re signed out everywhere.', BTN('Reset password', "variant: 'danger'"), STACK(P('You’ll get a reset link once, to send them. They choose the new password themselves. Until they use it, they can’t sign in with Google either.', 'small'), P('If someone else may be in the account, use Secure account in Security: this keeps Google and Telegram connected.', 'small')), "size: 'sm', tone: 'danger', ");
const RESET_READY = READY({ title: 'Reset link for Taylor Brooks', description: `Send Taylor this link. It works once, until ${UNTIL}.`, note: NOTE, message: MESSAGE('Taylor', 'taylor.brooks@example.test', UNTIL, 'your UGEM Workspace password was reset') });
const RESET_OPEN = FRAME(`h('span', { className: 'mfa__icon', 'aria-hidden': 'true' }, h(U.Icon, { name: 'key-round' })), h('h1', { className: 'signin__title' }, 'Choose a new password'), h('p', { className: 'muted' }, 'An administrator reset your password. This link is for:'), ${WHO('Taylor Brooks', 'taylor.brooks@example.test')}, h('div', { className: 'stack' }, ${FIELDS}, h(U.Button, { size: 'lg', block: true }, 'Save password and continue'), h('p', { className: 'small muted' }, 'Not you? Close this page and tell the person who sent the link.'))`);
const ADMIN_READY = READY({ title: 'Account created for Drew Palmer', description: 'Send Drew this link. It works once, until Fri, Jan 1, 3:12 PM.', note: 'Drew is an administrator, so it lasts 24 hours. Send it privately. Whoever opens it first can choose the password.', message: MESSAGE('Drew', 'drew.palmer@example.test', 'Fri, Jan 1, 3:12 PM') });
const LEAD_ASK = DLG('Create sign-in for Jordan Reyes', 'They’ll see only their team.', BTN('Create sign-in', "icon: 'key-round'"), STACK(`h(U.DescriptionList, { layout: 'rows', items: [{ label: 'Dispatcher', value: 'Jordan Reyes' }, { label: 'Team', value: 'Team 2 · Example Carrier LLC' }, { label: 'Role', value: 'Team lead' }, { label: 'Company email', value: 'jordan.reyes@example.test' }] })`, P('You’ll get a setup link to send them. They choose their own password. To use a different email, correct it on their dispatcher record first.')));
const LEAD_READY = READY({ title: 'Sign-in created for Jordan Reyes', description: `Send Jordan this link. It works once, until ${UNTIL}.`, note: `${NOTE} If it expires, an administrator makes a new one in Staff accounts.`, message: MESSAGE('Jordan', 'jordan.reyes@example.test', UNTIL) });
const BACK = dialog => `h('div', { className: 'dlgbg', style: { padding: 'var(--space-4)' } }, ${dialog})`;

module.exports = [
  page('SetupLinkAddScreen', 1366, 900, 'Add staff member: the same form, and a link instead of a first password', ACCOUNTS(ADD)),
  page('SetupLinkReadyScreen', 1366, 1050, 'The link, shown once, with a message ready to send', ACCOUNTS(READY_NEW)),
  page('SetupLinkAccountsScreen', 1366, 700, 'Staff accounts: a link not used yet, expired, or none. New link is in Edit', ACCOUNTS()),
  page('SetupLinkEditScreen', 1366, 1000, 'Edit: until when the link works, and New link', ACCOUNTS(EDIT)),
  page('SetupLinkNewScreen', 1366, 760, 'New link while the old one still works', ACCOUNTS(RENEW)),
  page('SetupLinkNewReadyScreen', 1366, 1050, 'The new link, and that the earlier one stopped', ACCOUNTS(READY_AGAIN)),
  page('SetupLinkStatesScreen', 1366, 900, 'What Staff accounts says in every other case', STATES),
  page('SetupLinkOpenScreen', 1366, 860, 'The person opens the link: whose account it is, and a password only they know', OPEN, SIGN),
  page('SetupLinkMismatchScreen', 1366, 900, 'The two passwords don’t match: said on the field, and the link isn’t used up', MISMATCH, SIGN),
  page('SetupLinkStoppedScreen', 1366, 800, 'The link’s page when it can’t go on', STOPPED, SIGN),
  page('SetupLinkHistoryScreen', 1366, 640, 'The security history: links made and used, never the link', HISTORY),
  page('SetupLinkAdminScreen', 1366, 780, 'Slice 3: an administrator’s link asks for your own code', ACCOUNTS(ADMIN_NEW, DREW)),
  page('SetupLinkAdminReadyScreen', 1366, 1050, 'Slice 3: an administrator’s link lasts 24 hours', ACCOUNTS(ADMIN_READY, DREW)),
  page('SetupLinkResetScreen', 1366, 780, 'Slice 3: Reset password makes a link too', ACCOUNTS(RESET_ASK, TAYLOR)),
  page('SetupLinkResetReadyScreen', 1366, 1050, 'Slice 3: the reset link, shown once', ACCOUNTS(RESET_READY, TAYLOR)),
  page('SetupLinkResetOpenScreen', 1366, 820, 'Slice 3: what someone with a reset link sees', RESET_OPEN, SIGN),
  page('SetupLinkResetStatesScreen', 1366, 700, 'Slice 3: a reset link waiting, expired or ended, for someone who has signed in before', RESET_STATES),
  page('SetupLinkLeadScreen', 760, 620, 'Slice 4: IT creates a team lead’s sign-in', BACK(LEAD_ASK)),
  page('SetupLinkLeadReadyScreen', 760, 700, 'Slice 4: IT gets the link, and who makes the next one', BACK(LEAD_READY)),
  page('SetupLinkReadyPhoneScreen', 390, 1000, 'The link on an administrator’s phone', BACK(READY_NEW)),
  page('SetupLinkAccountsPhoneScreen', 390, 1500, 'Staff accounts on a phone', ACCOUNTS()),
  page('SetupLinkEditPhoneScreen', 390, 1000, 'Edit on a phone', BACK(EDIT)),
  page('SetupLinkOpenPhoneScreen', 390, 860, 'The person’s page on their phone', OPEN, SIGN),
  page('SetupLinkMismatchPhoneScreen', 390, 900, 'The passwords don’t match, on a phone', MISMATCH, SIGN),
  page('SetupLinkStoppedPhoneScreen', 390, 2100, 'The link can’t go on, on a phone', STOPPED, SIGN),
];
