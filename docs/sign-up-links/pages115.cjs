// Section 104 (drawn again Dec 31, 2026, for approval; rules sheet docs/workflow/sheets/section-104-sign-up-links.md): one sign-up link per
// person. They type their own details and password; an administrator approves. Fictional people and links only.
const GM = require('./pages60.cjs').find(p => p.name === 'GmRoleScreen'), SIGN = require('./pages83.cjs').find(p => p.name === 'GoogleSetupOfferScreen');
const G = 'Sign-up links for staff';
const T = text => `'${String(text).replace(/'/g, '’').replace(/\n/g, '\\n')}'`;
const CSS = '.sts{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:var(--space-5);padding:var(--space-6);align-items:start}.two3{display:grid;grid-template-columns:1fr 1fr;gap:var(--space-4)}.uo-dialog .two2{display:grid;grid-template-columns:1fr 1fr;gap:var(--space-4)}.lk{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:var(--space-3);padding:var(--space-3) var(--space-4);border:1px solid var(--border);border-radius:var(--radius-md)}.lk p{margin:0}.lk__t{min-width:0;flex:1 1 220px}.lk__a{display:flex;flex-wrap:wrap;gap:var(--space-2)}.strong{font:500 14px/20px var(--font-sans);margin:0}.small{font-size:13px;line-height:20px;margin:0}.muted{color:var(--muted-foreground)}.url{margin:0;padding:var(--space-3);border-radius:var(--radius-md);background:var(--muted);font:400 13px/20px var(--font-mono);overflow-wrap:anywhere}.msg{margin:4px 0 0;white-space:pre-line;padding:var(--space-3);border:1px solid var(--border);border-radius:var(--radius-md);font:400 13px/20px var(--font-sans);overflow-wrap:anywhere}.who{display:grid;gap:2px;margin:var(--space-5) 0;padding:var(--space-3) var(--space-4);border:1px solid var(--border);border-radius:var(--radius-md);background:var(--muted)}.who b{font:600 15px/22px var(--font-sans);overflow-wrap:anywhere}.who span{font:400 13px/20px var(--font-sans);color:var(--muted-foreground);overflow-wrap:anywhere}.acts{display:flex;flex-wrap:wrap;gap:var(--space-2);justify-content:flex-end}.cell{display:grid;gap:2px;justify-items:start}.tag{display:inline-flex;align-items:center;gap:4px;height:22px;padding:0 8px;border:1px dashed var(--border);border-radius:var(--radius-md);font:500 12px/16px var(--font-sans);color:var(--muted-foreground);white-space:nowrap}.pg{display:grid;gap:var(--space-3);align-content:start}.pg h2{margin:0;font:600 18px/26px var(--font-sans)}.bl{margin:0;padding-left:18px;display:grid;gap:4px;font-size:13px;line-height:20px}.su{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:var(--space-3);padding:var(--space-3) var(--space-5);border-top:1px solid var(--border)}.su__t{display:grid;gap:2px;min-width:0;flex:1 1 260px;justify-items:start}.su__t p{overflow-wrap:anywhere}.nu{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:var(--space-3)}.ct{display:inline-flex;gap:8px;align-items:center}.stack>*{min-width:0}@media (max-width:1023px){.sts{grid-template-columns:minmax(0,1fr);padding:var(--space-4)}}@media (max-width:640px){.uo-dialog .two2,.two3{grid-template-columns:1fr}.acts{justify-content:flex-start}.uo-dialog .uo-btn,.lk .uo-btn,.acts .uo-btn,.pg .uo-btn{min-height:40px}}';
const page = (name, width, height, subtitle, body, from = GM) => ({ name, group: G, width, height, subtitle, body, style: from.style + CSS, pre: from.pre });
const P = (text, cls = 'small muted') => `h('p', { className: '${cls}' }, ${T(text)})`, STACK = (...parts) => `h('div', { className: 'stack' }, ${parts.join(', ')})`;
const IN = (label, value, more = '') => `h(U.Input, { label: ${T(label)}, value: ${T(value)}, width: 'full'${more} })`, SEL = (label, value) => `h(U.Select, { label: ${T(label)}, value: ${T(value)}, width: 'full', options: [${T(value)}] })`;
const TWO = (a, b) => `h('div', { className: 'two2' }, ${a}, ${b})`, BTN = (text, more = '') => `h(U.Button, { ${more} }, ${T(text)})`;
const DLG = (title, description, actions, body, more = '') => `h(U.Dialog, { title: ${T(title)}, ${description ? `description: ${T(description)}, ` : ''}${more}actions: ${actions} }, ${body})`;
const UNTIL = 'Thu, Jan 7, 3:12 PM', URL = 'https://workspace.example.test/sign-up#made-up-example-3f9c1d7be2a84056';

// 1. Staff accounts, with the Sign-ups card ---------------------------------------------------------------------------------------
const PEOPLE = [['Morgan Ellis', 'System administrator', 'Dec 31, 2026'], ['Robin Hale', 'IT specialist', 'Dec 30, 2026'], ['Avery Quinn', 'Dispatch manager', 'Dec 30, 2026', 'Safety'], ['Taylor Brooks', 'Safety manager', 'Dec 29, 2026']];
const ROW = ([name, role, last, view]) => `{ n: h(U.Person, { name: ${T(name)}, secondary: ${T(`${name.toLowerCase().replace(' ', '.')}@example.test`)} }), r: ${T(role)}, v: ${view ? `h('span', { className: 'tag' }, h(U.Icon, { name: 'eye', size: 14 }), ${T(view)})` : `h('span', { className: 'muted' }, '—')`}, l: ${T(last)}, s: h(U.StatusBadge, { status: 'ACTIVE' }), x: h(U.Button, { size: 'sm', variant: 'outline', 'aria-label': ${T(`Edit ${name}`)} }, 'Edit') }`;
const REVIEW = name => `h(U.Button, { size: 'sm', variant: 'outline', 'aria-label': ${T(`Review ${name}’s sign-up`)} }, 'Review')`, STOP = what => `h(U.Button, { size: 'sm', variant: 'ghost', className: 'danger-text', 'aria-label': ${T(`Cancel the link for ${what}`)} }, 'Cancel link')`;
const SU = (title, text, tone, label, button) => `h('div', { className: 'su' }, h('div', { className: 'su__t' }, h('span', { className: 'row' }, h('span', { className: 'strong' }, ${T(title)}), h(U.Badge, { tone: '${tone}' }, ${T(label)})), ${P(text)}), ${button})`;
const WAITS = [SU('Casey Nguyen', 'casey.nguyen@example.test · Dispatch manager · signed up today, 2:05 PM', 'warning', 'Waiting for approval', REVIEW('Casey Nguyen')), SU('Jamie Fox', 'jamie.fox@example.test · Safety staff · signed up today, 2:40 PM', 'warning', 'Waiting for approval', REVIEW('Jamie Fox'))];
const LINKS = [SU('Link for IT specialist', `New IT hire, starts Monday · you made it today, 3:12 PM · works until ${UNTIL}`, 'info', 'Not used yet', STOP('IT specialist'))];
const SIGNUPS = rows => `h(U.Card, { title: 'Sign-ups', flush: true }, ${rows.join(', ')})`;
const ACCOUNTS = (dialog, rows = [...WAITS, ...LINKS], people = PEOPLE) => `h(Shell, { active: 'users', sections: WS_NAV, user: ADMIN, crumbs: [{ label: 'Admin' }, { label: 'Staff accounts' }] },
  h(U.PageHeader, { title: 'Staff accounts', description: 'People who can sign in to the workspace. Applicants don’t need accounts.', actions: h('div', { className: 'lk__a' }, h(U.Button, { variant: 'outline', icon: 'plus' }, 'Add by hand'), h(U.Button, { icon: 'link' }, 'Share sign-up link')) }),
  ${rows.length ? SIGNUPS(rows) : 'null'},
  h(U.Card, { flush: true }, h(U.FilterBar, { statuses: [{ key: 'a', label: 'Active', count: ${people.length} }, { key: 'i', label: 'Inactive', count: 1 }, { key: 'l', label: 'All', count: ${people.length + 1} }], status: 'a', searchLabel: 'Search name or email', query: '', sort: ['Every role'], sortValue: 'Every role' }),
    h(U.Table, { caption: 'Internal staff accounts', columns: [{ key: 'n', label: 'Name' }, { key: 'r', label: 'Role' }, { key: 'v', label: 'Also views' }, { key: 'l', label: 'Last sign-in', muted: true, nowrap: true, hideBelow: 'md' }, { key: 's', label: 'Status' }, { key: 'x', label: 'Actions', srOnly: true, align: 'right' }], rows: [${people.map(ROW).join(', ')}], footer: h('p', { className: 'small muted' }, '${people.length} of ${people.length + 1} staff accounts · up to 200 shown.') }))${dialog ? `, ${dialog}` : ''})`;

// 2. Share a link -----------------------------------------------------------------------------------------------------------------
const SHARE = DLG('Share a sign-up link', 'They type their own name, email and password. You approve them before they can sign in.', BTN('Make link', "icon: 'link'"), STACK(SEL('Role', 'Dispatch manager'),
  `h(U.Input, { label: 'Who is it for?', optional: true, value: 'New hire for the night team', width: 'full', hint: 'Only administrators see this. It helps you tell links apart.' })`,
  P('Administrators, a GM, team leads and view-only people are added by hand.')));
const MSG = text => `h('div', null, ${P('Message to send', 'strong')}, h('p', { className: 'msg' }, ${T(text)}))`;
const READY = DLG('Sign-up link for a dispatch manager', `It works for one person, until ${UNTIL}.`, BTN('Copy message', "icon: 'copy'"), STACK(
  MSG(`Hi, please sign up for UGEM Workspace here:\n${URL}\nThe link is only for you and works once, until ${UNTIL} US Eastern time. Please don’t forward it. I’ll tell you when your account is ready.`),
  `h('div', { className: 'lk__a' }, ${BTN('Copy link only', "variant: 'outline', size: 'sm', icon: 'link'")})`,
  `h(U.Alert, { tone: 'warning', title: 'You won’t see this link again' }, 'Send it to them privately, not in a group chat.')`), "cancelLabel: 'Close', ");

// 3. Review, approve, decline -----------------------------------------------------------------------------------------------------
const CHECK = `h(U.Alert, { tone: 'info', title: 'Did Casey send this?' }, 'Approve only if you know this person sent it. Ask them if you’re not sure.')`;
const DETAILS = (first, last, email, role, more = '') => [P('Signed up today, 2:05 PM, with the link you shared today, 10:20 AM: “New hire for the night team”.'), TWO(IN('First name', first), IN('Last name', last)), `h(U.Input, { label: 'Email', value: ${T(email)}, width: 'full', hint: 'What they typed. Correct it here if it’s wrong.'${more} })`, SEL('Role', role)];
const DECLINE_BTN = `footerStart: h(U.Button, { variant: 'ghost', className: 'danger-text' }, 'Decline'), `;
const REVIEW_D = DLG('Review Casey Nguyen’s sign-up', '', BTN('Approve', "icon: 'check'"), STACK(...DETAILS('Casey', 'Nguyen', 'casey.nguyen@example.test', 'Dispatch manager'), `h('div', { className: 'stack' }, ${P('Also views', 'strong')}, h(U.Checkbox, { label: 'Safety' }), h(U.Checkbox, { label: 'Company documents' }))`, CHECK), DECLINE_BTN);
const DECLINE = DLG('Decline Casey Nguyen’s sign-up?', 'Their name, email and password are deleted now. They aren’t told. If they should sign up again, share a new link.', BTN('Decline sign-up', "variant: 'danger'"), 'null', "size: 'sm', tone: 'danger', cancelLabel: 'Go back', ");
const CANCEL = DLG('Cancel this link?', 'The link for an IT specialist, “New IT hire, starts Monday”, stops working now.', BTN('Cancel link', "variant: 'danger'"), 'null', "size: 'sm', tone: 'danger', cancelLabel: 'Keep link', ");
const APPROVED = DLG('Casey Nguyen is approved', 'Casey can sign in now. Send them this message.', BTN('Copy message', "icon: 'copy'"), STACK(MSG('Hi Casey, your UGEM Workspace account is ready. Sign in at https://workspace.example.test/login with casey.nguyen@example.test and the password you chose.'), P('The workspace doesn’t email or message them.')), "cancelLabel: 'Close', ");
const CARD = (title, ...body) => `h(U.Card, { title: ${T(title)} }, ${STACK(...body)})`;
const WARN = (title, text, tone = 'warning') => `h(U.Alert, { tone: '${tone}', title: ${T(title)} }, ${T(text)})`;
const RELOAD = BTN('Reload', "variant: 'outline'");
const STATES = `h('div', { className: 'sts' }, ${[
  CARD('On your home page, in Needs you', `h('div', { className: 'nu' }, h('div', { className: 'su__t' }, ${P('2 sign-ups wait for approval', 'strong')}, ${P('Oldest since today, 2:05 PM')}), h(U.Button, { size: 'sm', variant: 'outline' }, 'Review'))`),
  CARD('The email looks personal', `h(U.Input, { label: 'Email', value: 'casey.nguyen@gmail.example.test', width: 'full' })`, WARN('This looks like a personal email', 'Ask for their work email, or go on if they have none.')),
  CARD('The email already has an account', `h(U.Input, { label: 'Email', value: 'taylor.brooks@example.test', width: 'full', error: 'Taylor Brooks already has an account with this email. Correct it, or decline.' })`),
  CARD('You corrected the email', WARN('They typed casey.nguyn@example.test', 'They sign in with the email you save here. The message to send says which one.', 'info')),
  CARD('Another administrator was faster', WARN('Sam Reed already approved this', 'Nothing was changed. Reload to see it as it is now.', 'info'), RELOAD),
  CARD('Someone used the link while you cancelled it', WARN('Someone has just signed up with it', 'The link wasn’t cancelled. Reload to review the sign-up.', 'info'), RELOAD),
  CARD('The answer was lost while making a link', WARN('We don’t know if it worked', 'If a link was made, it can’t be shown again. Reload, cancel it, then share a new one.'), RELOAD),
  CARD('The answer was lost while approving', WARN('We don’t know if it worked', 'Reload to see if the account was made.'), RELOAD),
  CARD('Closing before you copied it', WARN('Leave without copying this link?', 'It can’t be shown again.'), P('The browser asks, as it does for a password today.')),
].join(', ')})`;

// 4. What the person sees -----------------------------------------------------------------------------------------------------------
const FRAME = inner => `h('div', { className: 'signin' }, h('section', { className: 'signin__hero' }, h('div', { className: 'signin__brand' }, h(U.LogoMark, { size: 'lg' }), h('span', null, 'UGEM Consulting')),
  h('div', null, h('p', { className: 'signin__kicker' }, 'UGEM Workspace'), h('h2', { className: 'signin__headline' }, 'People. Processes.', h('br'), 'One workspace.')), h('p', { className: 'signin__foot' }, 'Internal staff workspace')),
  h('section', { className: 'signin__panel' }, h('div', { className: 'signin__form mfa' }, h('div', { className: 'signin__mbrand' }, h(U.LogoMark, null), h('span', null, 'UGEM Workspace')), ${inner})))`;
const ICON = name => `h('span', { className: 'mfa__icon', 'aria-hidden': 'true' }, h(U.Icon, { name: '${name}' }))`;
const FORM = (second = 'made-up-words-here', error = '') => FRAME(`${ICON('user-plus')}, h('h1', { className: 'signin__title' }, 'Sign up for UGEM Workspace'), h('p', { className: 'muted' }, 'This link is for a dispatch manager. An administrator approves your sign-up before you can sign in.'),
  h('div', { className: 'stack', style: { marginTop: 'var(--space-5)' } }, ${TWO(IN('First name', 'Casey'), IN('Last name', 'Nguyen')).replace('two2', 'two3')}, h(U.Input, { label: 'Work email', value: 'casey.nguyen@example.test', width: 'full', hint: 'You’ll sign in with it. Check it for typing mistakes.' }),
  h(U.Input, { label: 'Password', type: 'password', value: 'made-up-words-here', width: 'full', hint: 'Use 12–128 characters. A passphrase of several unrelated words works well.' }), h(U.Input, { label: 'Confirm password', type: 'password', value: '${second}', width: 'full'${error ? `, error: '${error}'` : ''} }),
  h(U.Button, { size: 'lg', block: true }, 'Send for approval'))`);
const SENT = FRAME(`${ICON('clock')}, h('h1', { className: 'signin__title' }, 'Waiting for approval'), h('p', { className: 'muted' }, 'Your sign-up was sent. The person who gave you the link will tell you when your account is ready.'), h('div', { className: 'who' }, h('b', null, 'Then sign in with'), h('span', null, 'casey.nguyen@example.test and the password you chose')), h('p', { className: 'small muted' }, 'You can close this page. Open the link again to see if you’re approved.')`);
const PG = (label, title, text, ...rest) => `h(U.Card, { title: ${T(label)} }, h('div', { className: 'pg' }, h('h2', null, ${T(title)}), ${P(text)}${rest.length ? `, ${rest.join(', ')}` : ''}))`;
const WIDE = (text, variant = 'primary') => `h(U.Button, { block: true, variant: '${variant}' }, ${T(text)})`;
const PAGES = `h('div', { className: 'sts' }, ${[
  PG('Opened again while it waits', 'Waiting for approval', 'Someone signed up with this link. If it was you, wait to be told. If it wasn’t, tell your administrator now.'),
  PG('Opened again after approval', 'This sign-up is approved', 'If you signed up, sign in with the email and password you chose. If you didn’t, tell your administrator now.', WIDE('Go to sign in')),
  PG('Expired, cancelled, declined or unknown', 'This link doesn’t work any more', 'Ask the person who sent it for a new one.'),
  PG('Incomplete, or the page was refreshed', 'Open the whole link again', 'Go back to the message and open the link from there. It still works until you send your sign-up.'),
  PG('The answer was lost', 'We don’t know if it was sent', 'Open the link again from the message. It says if your sign-up is waiting.'),
  PG('Too many tries', 'Too many tries', 'Try again in 15 minutes. Your link still works.', WIDE('Try again', 'outline')),
  PG('The workspace is being updated, or can’t be reached', 'Not ready yet', 'Your link still works. Try again in a few minutes.', WIDE('Try again', 'outline')),
  PG('While it checks', 'Checking your link…', 'This can take up to a minute.'),
].join(', ')})`;
const BACK = dialog => `h('div', { className: 'dlgbg', style: { padding: 'var(--space-4)' } }, ${dialog})`;
const FULL = [...PEOPLE.slice(0, 1), ['Casey Nguyen', 'Dispatch manager', 'Never'], ...PEOPLE.slice(1)];

module.exports = [
  page('SignUpLinkShareScreen', 1366, 1100, 'Share a sign-up link: choose the role, type nothing about the person', ACCOUNTS(SHARE)),
  page('SignUpLinkReadyScreen', 1366, 1150, 'The link, shown once, in a message ready to send', ACCOUNTS(READY)),
  page('SignUpLinkOpenScreen', 1366, 860, 'The person types their own name, email and password', FORM(), SIGN),
  page('SignUpLinkSentScreen', 1366, 760, 'Sent: they wait for approval', SENT, SIGN),
  page('SignUpLinkAccountsScreen', 1366, 900, 'Staff accounts: sign-ups to review, and links not used yet', ACCOUNTS()),
  page('SignUpLinkReviewScreen', 1366, 1250, 'Review: correct a detail, then approve or decline', ACCOUNTS(REVIEW_D)),
  page('SignUpLinkApprovedScreen', 1366, 1050, 'Approved: a message to send them', ACCOUNTS(APPROVED, [WAITS[1], ...LINKS], FULL)),
  page('SignUpLinkDeclineScreen', 1366, 950, 'Decline: what they typed is deleted', ACCOUNTS(DECLINE)),
  page('SignUpLinkCancelScreen', 1366, 950, 'Cancel a link that isn’t used yet', ACCOUNTS(CANCEL)),
  page('SignUpLinkStatesScreen', 1366, 900, 'What the administrator sees in every other case', STATES),
  page('SignUpLinkMismatchScreen', 1366, 880, 'The two passwords don’t match: said on the field, and the link isn’t used up', FORM('made-up-words', 'The passwords do not match.'), SIGN),
  page('SignUpLinkPagesScreen', 1366, 800, 'The link’s page in every other case', PAGES, SIGN),
  page('SignUpLinkReadyPhoneScreen', 390, 900, 'The link on an administrator’s phone', BACK(READY)),
  page('SignUpLinkOpenPhoneScreen', 390, 960, 'The person signs up on their phone', FORM(), SIGN),
  page('SignUpLinkSentPhoneScreen', 390, 800, 'Waiting for approval, on a phone', SENT, SIGN),
  page('SignUpLinkAccountsPhoneScreen', 390, 1700, 'Staff accounts on a phone', ACCOUNTS()),
  page('SignUpLinkReviewPhoneScreen', 390, 1150, 'Review on a phone', BACK(REVIEW_D)),
  page('SignUpLinkPagesPhoneScreen', 390, 1900, 'The link’s page in every other case, on a phone', PAGES, SIGN),
];
