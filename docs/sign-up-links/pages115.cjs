// Section 104 (drawn again Dec 31, 2026, for approval; rules sheet docs/workflow/sheets/section-104-sign-up-links.md): one sign-up link per
// person. They type their own details and password; an administrator approves. Fictional people and links only.
const GM = require('./pages60.cjs').find(p => p.name === 'GmRoleScreen'), SIGN = require('./pages83.cjs').find(p => p.name === 'GoogleSetupOfferScreen');
const G = 'Sign-up links for staff';
const T = text => `'${String(text).replace(/'/g, '’').replace(/\n/g, '\\n')}'`;
const CSS = '.sts{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:var(--space-5);padding:var(--space-6);align-items:start}.two3{display:grid;grid-template-columns:1fr 1fr;gap:var(--space-4)}.uo-dialog .two2{display:grid;grid-template-columns:1fr 1fr;gap:var(--space-4)}.lk{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:var(--space-3);padding:var(--space-3) var(--space-4);border:1px solid var(--border);border-radius:var(--radius-md)}.lk p{margin:0}.lk__t{min-width:0;flex:1 1 220px}.lk__a{display:flex;flex-wrap:wrap;gap:var(--space-2)}.strong{font:500 14px/20px var(--font-sans);margin:0}.small{font-size:13px;line-height:20px;margin:0}.muted{color:var(--muted-foreground)}.url{margin:0;padding:var(--space-3);border-radius:var(--radius-md);background:var(--muted);font:400 13px/20px var(--font-mono);overflow-wrap:anywhere}.msg{margin:4px 0 0;white-space:pre-line;padding:var(--space-3);border:1px solid var(--border);border-radius:var(--radius-md);font:400 13px/20px var(--font-sans);overflow-wrap:anywhere}.who{display:grid;gap:2px;margin:var(--space-5) 0;padding:var(--space-3) var(--space-4);border:1px solid var(--border);border-radius:var(--radius-md);background:var(--muted)}.who b{font:600 15px/22px var(--font-sans);overflow-wrap:anywhere}.who span{font:400 13px/20px var(--font-sans);color:var(--muted-foreground);overflow-wrap:anywhere}.acts{display:flex;flex-wrap:wrap;gap:var(--space-2);justify-content:flex-end}.cell{display:grid;gap:2px;justify-items:start}.tag{display:inline-flex;align-items:center;gap:4px;height:22px;padding:0 8px;border:1px dashed var(--border);border-radius:var(--radius-md);font:500 12px/16px var(--font-sans);color:var(--muted-foreground);white-space:nowrap}.pg{display:grid;gap:var(--space-3);align-content:start}.pg h2{margin:0;font:600 18px/26px var(--font-sans)}.bl{margin:0;padding-left:18px;display:grid;gap:4px;font-size:13px;line-height:20px}.su{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:var(--space-3);padding:var(--space-3) var(--space-5);border-top:1px solid var(--border)}.su__t{display:grid;gap:2px;min-width:0;flex:1 1 260px;justify-items:start}.su__t p{overflow-wrap:anywhere}.code{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:var(--space-3);margin:var(--space-4) 0 var(--space-2);padding:var(--space-4);border:1px solid var(--border);border-radius:var(--radius-md,8px);background:var(--card)}.code b{font-size:26px;letter-spacing:.08em;font-variant-numeric:tabular-nums}.code~.who{margin-top:var(--space-4)}.nu{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:var(--space-3)}.ct{display:inline-flex;gap:8px;align-items:center}.stack>*{min-width:0}@media (max-width:1023px){.sts{grid-template-columns:minmax(0,1fr);padding:var(--space-4)}}@media (max-width:640px){.uo-dialog .two2,.two3{grid-template-columns:1fr}.acts{justify-content:flex-start}.uo-dialog .uo-btn,.lk .uo-btn,.acts .uo-btn,.pg .uo-btn{min-height:40px}}';
const page = (name, width, height, subtitle, body, from = GM) => ({ name, group: G, width, height, subtitle, body, style: from.style + CSS, pre: from.pre });
const P = (text, cls = 'small muted') => `h('p', { className: '${cls}' }, ${T(text)})`, STACK = (...parts) => `h('div', { className: 'stack' }, ${parts.join(', ')})`;
const IN = (label, value, more = '') => `h(U.Input, { label: ${T(label)}, value: ${T(value)}, width: 'full'${more} })`, SEL = (label, value) => `h(U.Select, { label: ${T(label)}, value: ${T(value)}, width: 'full', options: [${T(value)}] })`;
const TWO = (a, b) => `h('div', { className: 'two2' }, ${a}, ${b})`, BTN = (text, more = '') => `h(U.Button, { ${more} }, ${T(text)})`;
const DLG = (title, description, actions, body, more = '') => `h(U.Dialog, { title: ${T(title)}, ${description ? `description: ${T(description)}, ` : ''}${more}actions: ${actions} }, ${body})`;
const UNTIL = 'Thu, Jan 7, 3:12 PM', URL = 'https://workspace.example.test/sign-up#made-up-example-3f9c1d7be2a84056';

// 1. Staff accounts, with the Sign-ups card ---------------------------------------------------------------------------------------
const PEOPLE = [['Morgan Ellis', 'System administrator', 'Dec 31, 2026'], ['Robin Hale', 'IT specialist', 'Dec 30, 2026'], ['Avery Quinn', 'Dispatch manager', 'Dec 30, 2026', 'Safety'], ['Taylor Brooks', 'Safety Director', 'Dec 29, 2026']];
const ROW = ([name, role, last, view]) => `{ n: h(U.Person, { name: ${T(name)}, secondary: ${T(`${name.toLowerCase().replace(' ', '.')}@example.test`)} }), r: ${T(role)}, v: ${view ? `h('span', { className: 'tag' }, h(U.Icon, { name: 'eye', size: 14 }), ${T(view)})` : `h('span', { className: 'muted' }, '—')`}, l: ${T(last)}, s: h(U.StatusBadge, { status: 'ACTIVE' }), x: h(U.Button, { size: 'sm', variant: 'outline', 'aria-label': ${T(`Edit ${name}`)} }, 'Edit') }`;
const REVIEW = name => `h(U.Button, { size: 'sm', variant: 'outline', 'aria-label': ${T(`Review ${name}`)} }, 'Review')`, STOP = what => `h(U.Button, { size: 'sm', variant: 'ghost', className: 'danger-text', 'aria-label': ${T(`Cancel link for ${what}`)} }, 'Cancel link')`;
const SU = (title, text, tone, label, button) => `h('div', { className: 'su' }, h('div', { className: 'su__t' }, h('span', { className: 'row' }, h('span', { className: 'strong' }, ${T(title)}), h(U.Badge, { tone: '${tone}' }, ${T(label)})), ${P(text)}), ${button})`;
const WAITS = [SU('Casey Nguyen', 'casey.nguyen@example.test · Dispatch manager · signed up today, 2:05 PM · deleted on Thu, Jan 14 if nobody decides', 'warning', 'Waiting for approval', REVIEW('Casey Nguyen')), SU('Jamie Fox', 'jamie.fox@example.test · Safety Manager · signed up today, 2:40 PM · deleted on Thu, Jan 14 if nobody decides', 'warning', 'Waiting for approval', REVIEW('Jamie Fox'))];
const LINKS = [SU('Link for a recovery manager', `Starts Monday · you made it today, 3:12 PM · works until ${UNTIL}`, 'info', 'Not used yet', STOP('a recovery manager, Starts Monday'))];
const SIGNUPS = rows => `h(U.Card, { title: 'Sign-ups', flush: true }, ${rows.join(', ')})`;
const ACCOUNTS = (dialog, rows = [...WAITS, ...LINKS], people = PEOPLE) => `h(Shell, { active: 'users', sections: WS_NAV.map(s => ({ ...s, items: s.items.map(i => i.key === 'users' ? { ...i, count: ${rows.filter(row => row.includes('Waiting for approval')).length} } : i) })), user: ADMIN, crumbs: [{ label: 'Admin' }, { label: 'Staff accounts' }] },
  h(U.PageHeader, { title: 'Staff accounts', description: 'People who can sign in to the workspace. Applicants don’t need accounts.', actions: h('div', { className: 'lk__a' }, h(U.Button, { variant: 'outline', icon: 'plus' }, 'Add by hand'), h(U.Button, { icon: 'link' }, 'Share sign-up link')) }),
  ${rows.length ? SIGNUPS(rows) : 'null'},
  h(U.Card, { flush: true }, h(U.FilterBar, { statuses: [{ key: 'a', label: 'Active', count: ${people.length} }, { key: 'i', label: 'Inactive', count: 1 }, { key: 'l', label: 'All', count: ${people.length + 1} }], status: 'a', searchLabel: 'Search name or email', query: '', sort: ['Every role'], sortValue: 'Every role' }),
    h(U.Table, { caption: 'Internal staff accounts', columns: [{ key: 'n', label: 'Name' }, { key: 'r', label: 'Role' }, { key: 'v', label: 'Also views' }, { key: 'l', label: 'Last sign-in', muted: true, nowrap: true, hideBelow: 'md' }, { key: 's', label: 'Status' }, { key: 'x', label: 'Actions', srOnly: true, align: 'right' }], rows: [${people.map(ROW).join(', ')}], footer: h('p', { className: 'small muted' }, '${people.length} of ${people.length + 1} staff accounts · up to 200 shown.') }))${dialog ? `, ${dialog}` : ''})`;

// 2. Share a link -----------------------------------------------------------------------------------------------------------------
const SHARE = DLG('Share a sign-up link', 'They type their own name, email and password. You approve them before they can sign in.', BTN('Make link', "icon: 'link'"), STACK(SEL('Role', 'Dispatch manager'),
  `h(U.Input, { label: 'Note', optional: true, value: 'New hire for the night team', width: 'full', hint: 'It helps you tell links apart. Only administrators see it.' })`,
  P('Administrators, a GM, IT specialists and view-only people are added by hand. IT makes a team lead’s sign-in.')));
const MSG = text => `h('div', null, ${P('Message to send', 'strong')}, h('p', { className: 'msg' }, ${T(text)}))`;
const READY = DLG('Sign-up link for a dispatch manager', `It works for one person, until ${UNTIL}.`, BTN('Copy message', "icon: 'copy'"), STACK(
  MSG(`Hi, please sign up for UGEM Workspace here:\n${URL}\nThe link is only for you and works once, until ${UNTIL} US Eastern time. Please don’t forward it. When you’ve signed up, the page shows a code. Send it to me, and I’ll approve you.`),
  `h('div', { className: 'lk__a' }, ${BTN('Copy link only', "variant: 'outline', size: 'sm', icon: 'link'")})`,
  `h(U.Alert, { tone: 'warning', title: 'You won’t see this link again' }, 'Send it to them privately, not in a group chat.')`), "cancelLabel: 'Close', ");

// 3. Review, approve, decline -----------------------------------------------------------------------------------------------------
const CODE = (value, error) => `h('div', null, h(U.Input, { label: 'Casey’s code', value: '${value}', width: 'full', hint: 'Casey saw it after signing up. Get it by phone, in person or in a chat you already use with them, not from the email below.'${error ? `, error: ${T(error)}` : ''} }))`;
const DETAILS = code => [P('Signed up today, 2:05 PM, with the link you shared today, 10:20 AM: “New hire for the night team”. Deleted on Thu, Jan 14 if nobody decides.'), code, TWO(IN('First name', 'Casey'), IN('Last name', 'Nguyen')),
  `h(U.Input, { label: 'Email', value: 'casey.nguyen@example.test', width: 'full', hint: 'Their work email, if they have one. Correct it here if it’s wrong.' })`, SEL('Role', 'Dispatch manager')];
const REVIEW_D = DLG('Review Casey Nguyen’s sign-up', 'Approving makes their account. They can sign in at once.', BTN('Approve', "icon: 'check'"), STACK(...DETAILS(CODE('K7M 4QX')), `h(U.Checkbox, { label: 'Can also run load recoveries' })`, `h('div', { className: 'stack' }, ${P('Also views', 'strong')}, h(U.Checkbox, { label: 'Safety' }), h(U.Checkbox, { label: 'Company documents' }))`), "footerStart: h(U.Button, { variant: 'ghost', className: 'danger-text' }, 'Decline'), ");
const DECLINE = DLG('Decline Casey Nguyen’s sign-up?', 'Their name, email and password are deleted now. They aren’t told. If you want them to sign up again, share a new link.', BTN('Decline sign-up', "variant: 'danger'"), 'null', "size: 'sm', tone: 'danger', cancelLabel: 'Go back', ");
const CANCEL = DLG('Cancel this link?', 'The link for a recovery manager, “Starts Monday”, made today, 3:12 PM, stops working now.', BTN('Cancel link', "variant: 'danger'"), 'null', "size: 'sm', tone: 'danger', cancelLabel: 'Keep link', ");
const APPROVED = DLG('Casey Nguyen is approved', 'Casey can sign in now. Send them this message.', BTN('Copy message', "icon: 'copy'"), STACK(MSG('Hi Casey, your UGEM Workspace account is ready. Sign in at https://workspace.example.test/login with casey.nguyen@example.test and the password you chose.'), P('The workspace doesn’t email or message them.')), "cancelLabel: 'Close', ");
const CARD = (title, ...body) => `h(U.Card, { title: ${T(title)} }, ${STACK(...body)})`;
const WARN = (title, text, tone = 'warning') => `h(U.Alert, { tone: '${tone}', title: ${T(title)} }, ${T(text)})`;
const RELOAD = BTN('Reload', "variant: 'outline'");
const STATES = `h('div', { className: 'sts' }, ${[
  CARD('On your home page, in Needs you', `h('div', { className: 'nu' }, h('div', { className: 'su__t' }, ${P('2 sign-ups wait for approval', 'strong')}, ${P('Oldest since today, 2:05 PM')}), h(U.Button, { size: 'sm', variant: 'outline', 'aria-label': 'Review 2 sign-ups' }, 'Review'))`),
  CARD('The code is wrong', CODE('K7M 4QY', 'That isn’t the code for this sign-up. 4 tries left.'), WARN('Check it with Casey', 'If this is the code Casey sees, someone else used the link. Decline this and share a new one.')),
  CARD('After 5 wrong codes', WARN('This sign-up can only be declined', 'The code was wrong 5 times. Decline it and share a new link.')),
  CARD('The email has an active account', `h(U.Input, { label: 'Email', value: 'taylor.brooks@example.test', width: 'full', error: 'Taylor Brooks already has an account with this email. Correct it, or decline.' })`),
  CARD('The email has an inactive account', `h(U.Input, { label: 'Email', value: 'sage.moreno@example.test', width: 'full', error: 'Sage Moreno has an inactive account with this email. Decline this, then make that account active again.' })`, BTN('Open their account', "variant: 'outline'")),
  CARD('You corrected the email', WARN('They typed casey.nguyn@example.test', 'They sign in with the email you save here. The message to send says which one.', 'info')),
  CARD('Approved, and another administrator shared the link', WARN('Sam Reed shared this link', 'If you can’t reach Casey, ask Sam to send the message.', 'info')),
  CARD('Another administrator was faster', WARN('Sam Reed already approved this', 'Nothing was changed. Reload to see it as it is now.', 'info'), RELOAD),
  CARD('Someone used the link while you cancelled it', WARN('Someone has just signed up with it', 'The link wasn’t cancelled. Reload to review the sign-up.', 'info'), RELOAD),
  CARD('The answer was lost while making a link', WARN('We don’t know if it worked', 'If a link was made, it can’t be shown again. Reload, cancel it, then share a new one.'), RELOAD),
  CARD('The answer was lost while approving', WARN('We don’t know if it worked', 'Reload. If Casey is in the list, tell them they can sign in.'), RELOAD),
  CARD('Closing before you copied it', WARN('Leave without copying this link?', 'It can’t be shown again.'), P('The browser asks, as it does for a password today.')),
].join(', ')})`;

// 4. What the person sees -----------------------------------------------------------------------------------------------------------
const FRAME = inner => `h('div', { className: 'signin' }, h('section', { className: 'signin__hero' }, h('div', { className: 'signin__brand' }, h(U.LogoMark, { size: 'lg' }), h('span', null, 'UGEM Consulting')),
  h('div', null, h('p', { className: 'signin__kicker' }, 'UGEM Workspace'), h('h2', { className: 'signin__headline' }, 'People. Processes.', h('br'), 'One workspace.')), h('p', { className: 'signin__foot' }, 'Internal staff workspace')),
  h('section', { className: 'signin__panel' }, h('div', { className: 'signin__form mfa' }, h('div', { className: 'signin__mbrand' }, h(U.LogoMark, null), h('span', null, 'UGEM Workspace')), ${inner})))`;
const ICON = name => `h('span', { className: 'mfa__icon', 'aria-hidden': 'true' }, h(U.Icon, { name: '${name}' }))`;
const FORM = (second = 'made-up-words-here', error = '', alert = '', send = 'Send for approval') => FRAME(`${ICON('user-plus')}, h('h1', { className: 'signin__title' }, 'Sign up for UGEM Workspace'), h('p', { className: 'muted' }, 'This link is for a dispatch manager. An administrator approves your sign-up before you can sign in.'),
  h('div', { className: 'stack', style: { marginTop: 'var(--space-5)' } }, ${TWO(IN('First name', 'Casey'), IN('Last name', 'Nguyen')).replace('two2', 'two3')}, h(U.Input, { label: 'Work email', value: 'casey.nguyen@example.test', width: 'full', hint: 'You’ll sign in with it. No work email yet? Ask the person who sent the link which one to use.' }),
  h(U.Input, { label: 'Password', type: 'password', value: 'made-up-words-here', width: 'full', hint: 'Use 12–128 characters. A passphrase of several unrelated words works well.' }), h(U.Input, { label: 'Confirm password', type: 'password', value: '${second}', width: 'full'${error ? `, error: '${error}'` : ''} }),
  ${alert ? `${alert}, ` : ''}h(U.Button, { size: 'lg', block: true }, '${send}'))`);
const BUSY = FORM(undefined, '', WARN('It wasn’t sent', 'The workspace can’t be reached. What you typed is still here. Try again in a few minutes.')), LOST = FORM(undefined, '', WARN('We don’t know if it was sent', 'The connection was lost. What you typed is still here.'), 'Check if it was sent');
const SENT = FRAME(`${ICON('clock')}, h('h1', { className: 'signin__title' }, 'Send your code'), h('p', { className: 'muted' }, 'You’re signed up and waiting for approval. Send this code to the person who gave you the link, so they know it’s you.'), h('div', { className: 'code' }, h('b', null, 'K7M 4QX'), h(U.Button, { variant: 'outline', size: 'sm', icon: 'copy' }, 'Copy code')), h('p', { className: 'small muted' }, 'The code is shown only now. Copy it before you close this page.'), h('div', { className: 'who' }, h('b', null, 'You signed up with'), h('span', null, 'casey.nguyen@example.test. If it’s wrong, tell the person who gave you the link.')), h('p', { className: 'small muted' }, 'They’ll tell you when you can sign in.')`);
const PG = (label, title, text, ...rest) => `h(U.Card, { title: ${T(label)} }, h('div', { className: 'pg' }, h('h2', null, ${T(title)}), ${P(text)}${rest.length ? `, ${rest.join(', ')}` : ''}))`;
const WIDE = (text, variant = 'primary') => `h(U.Button, { block: true, variant: '${variant}' }, ${T(text)})`;
const PAGES = `h('div', { className: 'sts' }, ${[
  PG('Opened again while it waits', 'Waiting for approval', 'Someone signed up with this link. If it was you, send your code to the person who gave you the link. If it wasn’t you, or you lost the code, tell them now: they can share a new link.'),
  PG('Pressed Send, but someone else already used the link', 'Someone already signed up with this link', 'What you just typed wasn’t sent. Tell the person who gave you the link now: they can share a new one.'),
  PG('Opened again after approval', 'This sign-up is approved', 'If you signed up, sign in with the email in your administrator’s message and the password you chose. If you didn’t, tell your administrator now.', WIDE('Go to sign in')),
  PG('Expired, cancelled, declined or unknown', 'This link doesn’t work any more', 'Ask the person who sent it for a new one.'),
  PG('Incomplete, or the page was refreshed', 'Open the whole link again', 'Go back to the message and open the link from there. If you already signed up, it says if you’re approved.'),
  PG('Too many tries, on opening', 'Too many tries', 'Try again in 15 minutes. This didn’t use up your link.', WIDE('Try again', 'outline')),
  PG('Being updated, or can’t be reached, on opening', 'Not ready yet', 'Try again in a few minutes. This didn’t use up your link.', WIDE('Try again', 'outline')),
  PG('While it checks', 'Checking your link…', 'This can take up to a minute.'),
].join(', ')})`;
const BACK = dialog => `h('div', { className: 'dlgbg', style: { padding: 'var(--space-4)' } }, ${dialog})`;
const FULL = [...PEOPLE.slice(0, 1), ['Casey Nguyen', 'Dispatch manager', 'Never'], ...PEOPLE.slice(1)];

module.exports = [
  page('SignUpLinkShareScreen', 1366, 1100, 'Share a sign-up link: choose the role, type nothing about the person', ACCOUNTS(SHARE)),
  page('SignUpLinkReadyScreen', 1366, 1150, 'The link, shown once, in a message ready to send', ACCOUNTS(READY)),
  page('SignUpLinkOpenScreen', 1366, 860, 'The person types their own name, email and password', FORM(), SIGN),
  page('SignUpLinkSentScreen', 1366, 760, 'Sent: a code to give the administrator, so they know it’s them', SENT, SIGN),
  page('SignUpLinkAccountsScreen', 1366, 900, 'Staff accounts: sign-ups to review, and links not used yet', ACCOUNTS()),
  page('SignUpLinkReviewScreen', 1366, 1250, 'Review: check the code, correct a detail, then approve or decline', ACCOUNTS(REVIEW_D)),
  page('SignUpLinkApprovedScreen', 1366, 1050, 'Approved: a message to send them', ACCOUNTS(APPROVED, [WAITS[1], ...LINKS], FULL)),
  page('SignUpLinkDeclineScreen', 1366, 950, 'Decline: what they typed is deleted', ACCOUNTS(DECLINE)),
  page('SignUpLinkCancelScreen', 1366, 950, 'Cancel a link that isn’t used yet', ACCOUNTS(CANCEL)),
  page('SignUpLinkStatesScreen', 1366, 900, 'What the administrator sees in every other case', STATES),
  page('SignUpLinkMismatchScreen', 1366, 880, 'The two passwords don’t match: said on the field, and the link isn’t used up', FORM('made-up-words', 'The passwords do not match.'), SIGN),
  page('SignUpLinkBusyScreen', 1366, 1000, 'Sending failed: what they typed stays', BUSY, SIGN),
  page('SignUpLinkPagesScreen', 1366, 800, 'The link’s page in every other case', PAGES, SIGN),
  page('SignUpLinkReadyPhoneScreen', 390, 900, 'The link on an administrator’s phone', BACK(READY)),
  page('SignUpLinkOpenPhoneScreen', 390, 960, 'The person signs up on their phone', FORM(), SIGN),
  page('SignUpLinkSentPhoneScreen', 390, 800, 'The code, on a phone', SENT, SIGN),
  page('SignUpLinkLostPhoneScreen', 390, 1100, 'The answer was lost: check, without typing it all again', LOST, SIGN),
  page('SignUpLinkAccountsPhoneScreen', 390, 1700, 'Staff accounts on a phone', ACCOUNTS()),
  page('SignUpLinkReviewPhoneScreen', 390, 1150, 'Review on a phone', BACK(REVIEW_D)),
  page('SignUpLinkPagesPhoneScreen', 390, 1900, 'The link’s page in every other case, on a phone', PAGES, SIGN),
];
