// Section 92 (drawn Dec 22, 2026, for approval; rules sheet docs/workflow/sheets/section-92-stolen-accounts.md): stolen accounts,
// lost laptops and new administrators. Admin › Security gets Secure account and Sign out everywhere, shows wrong passwords, and
// asks for a code before an administrator's account changes. Built page kept otherwise. Fictional people, example.test only.
const base = require('./pages76.cjs')[0];
const G = 'Stolen accounts and new administrators';
const EXTRA = '.ticks{display:grid;gap:var(--space-3);padding:var(--space-4);border:1px solid var(--border);border-radius:var(--radius-md)}.ticks h3,.box h3{margin:0;font:600 14px/20px var(--font-sans)}'
  + '.box{display:grid;gap:var(--space-2);padding:var(--space-4);border-radius:var(--radius-md);background:var(--muted)}.box ul,.plain{margin:0;padding-left:18px;display:grid;gap:4px;font:400 14px/20px var(--font-sans)}'
  + '.p{margin:0;font:400 14px/20px var(--font-sans)}.lines{display:grid;gap:2px;justify-items:start}.lines>span:not(.uo-badge){display:block}.link{color:var(--foreground);text-decoration:underline;text-underline-offset:3px}'
  + '.acts{display:flex;flex-wrap:wrap;gap:var(--space-2)}.dlgbody{display:grid;gap:var(--space-4)}.states{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:var(--space-6)}.states>div{display:grid;gap:var(--space-3);align-content:start;min-width:0}.states h3{margin:0;font:600 14px/20px var(--font-sans)}.states .uo-overlay{background:none;padding:0;min-height:0}'
  + '.cards{list-style:none;margin:0;padding:0}.cards>li{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:var(--space-2) var(--space-3);padding:var(--space-4);border-top:1px solid var(--border)}.cards>li:first-child{border-top:0}.cards .full{grid-column:1/-1}.cards .big{font:500 14px/20px var(--font-sans)}'
  + '.phoneacts{display:grid;gap:var(--space-2);width:100%}.uo-alert__actions:has(.phoneacts){width:100%;display:block}.uo-menu{min-width:250px}.phoneacts>button{width:100%;min-height:44px}.msg{max-width:420px;padding:var(--space-3) var(--space-4);border-radius:var(--radius-lg);background:var(--info-background,var(--muted));font:400 14px/20px var(--font-sans)}.copyrow{display:grid;gap:4px}.copyrow>div{display:flex;gap:var(--space-2);align-items:center}.copyrow code{flex:1;min-width:0;padding:8px 12px;border-radius:var(--radius-md);background:var(--muted);font:400 13px/20px var(--font-mono);overflow-wrap:anywhere}'
  + '@media (max-width:639px){.states{grid-template-columns:minmax(0,1fr)}.dlgbg{padding:0;place-items:start stretch}}';
const page = (name, width, height, subtitle, body) => ({ name, group: G, width, height, subtitle, body, style: base.style + EXTRA, pre: base.pre });
const T = text => `'${String(text).replace(/'/g, '’')}'`;
const shell = (active, crumbs, body) => `h(Shell, { active: '${active}', sections: ADM_NAV, user: BEKA, crumbs: [${crumbs.map(label => `{ label: ${T(label)} }`).join(', ')}] },
  ${body})`;
const BADGE = (tone, label) => `h(U.Badge, { tone: '${tone}', dot: true }, ${T(label)})`;
const BTN = (label, variant = 'outline', about) => `h(U.Button, { size: 'sm', variant: '${variant}'${about ? `, 'aria-label': ${T(`${label}: ${about}`)}` : ''} }, ${T(label)})`;
const P = (text, muted) => `h('p', { className: 'p${muted ? ' muted' : ''}' }, ${T(text)})`;
const LINES = (...lines) => `h('span', { className: 'lines' }, ${lines.map((line, i) => line.startsWith('h(') ? line : `h('span'${i ? ", { className: 'small muted' }" : ', null'}, ${T(line)})`).join(', ')})`;
const ALERT = (tone, title, text, actions) => `h(U.Alert, { tone: '${tone}', title: ${T(title)}${actions ? `, actions: ${actions}` : ''} }, ${T(text)})`;
const LOCK_ACTS = who => `h('div', { className: 'acts' }, ${BTN('Secure account', 'outline', who)}, ${BTN('Unlock', 'outline', who)})`;
const PHONE_ACTS = who => `h('div', { className: 'phoneacts' }, ${BTN('Secure account', 'outline', who)}, ${BTN('Unlock', 'outline', who)})`;
const UNLOCK_ONLY = who => `h('div', { className: 'acts' }, ${BTN('Unlock', 'outline', who)})`;
const UNLOCK_PHONE = who => `h('div', { className: 'phoneacts' }, ${BTN('Unlock', 'outline', who)})`;
// 1. The page --------------------------------------------------------------------------------------------------------------------
const CODES = ['danger', 'Casey Morgan is locked out after wrong codes', 'Someone typed 6 wrong codes. They had already signed in with Casey’s password or Google, or were at a browser where Casey was signed in. If it was Casey, unlock. If it wasn’t, secure the account now. The lock ends at 10:42 AM.'];
const PASSWORDS = ['danger', 'Lee Carter is locked out after 20 wrong passwords', 'Nobody got in. If it was Lee, unlock. If it wasn’t, leave the lock: it ends at 10:51 AM, and Lee can sign in with Google meanwhile.'];
const MANY = ['warning', '12 wrong passwords for Avery Quinn since 10:20 AM', 'Nobody got in. Avery’s password may be refused until 10:35 AM on every computer using the same internet connection. If it was Avery, unlock.'];
const MENU_ITEMS = `[{ label: 'Secure account…', icon: 'shield-alert' }, { label: 'Sign out everywhere…', icon: 'log-out' }, { separator: true }, { label: 'Reset two-step verification…', danger: true }, { label: 'Unlink Google…', danger: true }, { separator: true }, { label: 'Open in Staff accounts', icon: 'external-link' }]`;
const DOTS = (who, open) => `h(U.DropdownMenu, { triggerIcon: 'ellipsis', triggerVariant: 'ghost', size: 'sm', label: ${T(`Actions for ${who}`)}, align: 'end', defaultOpen: ${!!open}, items: ${MENU_ITEMS} })`;
const ROWP = (name, role, state, two, google, last, action) => `{ n: h(U.Person, { name: '${name}', secondary: '${name.toLowerCase().replace(' ', '.')}@example.test' }), r: ${LINES(role, ...(state ? [state] : []))}, m: ${two}, g: ${google ? BADGE('success', 'Linked') : `h('span', { className: 'muted' }, 'Not linked')`}, l: '${last}', x: ${action} }`;
const TWO = (tone, label, devices) => devices ? LINES(BADGE(tone, label), `h('span', { className: 'small muted' }, '${devices} trusted device${devices > 1 ? 's' : ''}')`) : BADGE(tone, label);
const PEOPLE = open => `h(U.Card, { title: 'People', description: 'Each person’s two-step verification, Google link and last sign-in. Never codes or passwords.', flush: true },
    h(U.Table, { caption: 'Staff security', columns: [{ key: 'n', label: 'Person' }, { key: 'r', label: 'Role' }, { key: 'm', label: 'Two-step' }, { key: 'g', label: 'Google' }, { key: 'l', label: 'Last sign-in', muted: true }, { key: 'x', label: 'Actions', srOnly: true, align: 'right' }], rows: [
      ${[ROWP('Morgan Ellis', 'System administrator', 'You', TWO('success', 'Authenticator'), true, 'Dec 22', `h('a', { href: '#', className: 'link small' }, 'Account security')`),
    ROWP('Riley Stone', 'Dispatch manager', null, TWO('success', 'Email codes', 2), true, 'Dec 22', DOTS('Riley Stone', open)),
    ROWP('Casey Morgan', 'Dispatch manager', BADGE('danger', 'Locked out'), TWO('success', 'Email codes', 1), false, 'Dec 21', DOTS('Casey Morgan')),
    ROWP('Lee Carter', 'Team lead', BADGE('danger', 'Locked out'), TWO('neutral', 'Off'), true, 'Dec 21', DOTS('Lee Carter')),
    ROWP('Avery Quinn', 'General manager', null, TWO('success', 'Email codes'), false, 'Dec 19', DOTS('Avery Quinn')),
    ROWP('Sam Reed', 'System administrator', null, TWO('success', 'Authenticator'), false, 'Dec 21', DOTS('Sam Reed')),
    ROWP('Taylor Brooks', 'IT specialist', null, TWO('success', 'Authenticator', 1), true, 'Dec 22', DOTS('Taylor Brooks'))].join(',\n      ')}] }))`;
const HISTORY = `h(U.Card, { title: 'Security history', description: 'The latest 100 events: what happened, to which account and who did it.', flush: true },
    h(U.Table, { caption: 'Security history', columns: [{ key: 'w', label: 'When', muted: true }, { key: 'e', label: 'What' }, { key: 'a', label: 'Account' }, { key: 'b', label: 'By', muted: true }], rows: [
      ${[['Dec 22, 10:31 AM', ['Many wrong passwords'], 'Lee Carter', '—'],
    ['Dec 22, 9:58 AM', ['Locked out after wrong codes'], 'Casey Morgan', '—'],
    ['Dec 21, 4:31 PM', ['Account secured', 'New password, signed out everywhere, Google unlinked, Telegram disconnected'], 'Jordan Vale', 'Sam Reed'],
    ['Dec 21, 2:10 PM', ['Signed out everywhere', '2 trusted devices forgotten'], 'Taylor Brooks', 'Morgan Ellis'],
    ['Dec 20, 11:04 AM', ['Role changed', 'From Dispatch manager to System administrator'], 'Sam Reed', 'Morgan Ellis'],
    ['Dec 20, 9:15 AM', ['Account turned off'], 'Robin Hayes', 'Morgan Ellis']].map(([w, e, a, b]) => `{ w: '${w}', e: ${LINES(...e)}, a: '${a}', b: '${b}' }`).join(',\n      ')}] }))`;
const HEAD = `h(U.PageHeader, { title: 'Security', description: 'Lockouts, two-step verification, sign-ins and the security history.' })`;
const PAGE = shell('security', ['Admin', 'Security'], `${HEAD},
  ${ALERT(...CODES, LOCK_ACTS('Casey Morgan'))},
  ${ALERT(...PASSWORDS, UNLOCK_ONLY('Lee Carter'))},
  ${ALERT(...MANY, UNLOCK_ONLY('Avery Quinn'))},
  ${PEOPLE(true)},
  ${HISTORY}`);
const LOCKROW = (name, tone, badge, text, acts) => `{ n: h(U.Person, { name: '${name}', secondary: '${name.toLowerCase().replace(' ', '.')}@example.test' }), s: ${LINES(BADGE(tone, badge), `h('span', { className: 'small muted' }, ${T(text)})`)}, x: ${acts} }`;
const LOCKCARD = `h(U.Card, { title: '5 people have locks or many wrong passwords', description: 'After wrong codes, someone may be in the account: check with the person now. After wrong passwords nobody got in: unlock if the tries were theirs, or leave the lock.', flush: true },
    h(U.Table, { caption: 'Locks', columns: [{ key: 'n', label: 'Person' }, { key: 's', label: 'What happened' }, { key: 'x', label: 'Actions' }], rows: [
      ${[LOCKROW('Casey Morgan', 'danger', 'Locked out · wrong codes', 'Also 14 wrong passwords · ends 10:42 AM', LOCK_ACTS('Casey Morgan')),
    LOCKROW('Lee Carter', 'danger', 'Locked out · 20 wrong passwords', 'Ends 10:51 AM · can sign in with Google', UNLOCK_ONLY('Lee Carter')),
    LOCKROW('Taylor Brooks', 'danger', 'Locked out · 20 wrong passwords', 'Ends 10:52 AM · can sign in with Google', UNLOCK_ONLY('Taylor Brooks')),
    LOCKROW('Avery Quinn', 'warning', '12 wrong passwords', 'Since 10:20 AM · until 10:35 AM', UNLOCK_ONLY('Avery Quinn')),
    LOCKROW('Riley Stone', 'warning', '10 wrong passwords', 'Since 10:24 AM · until 10:39 AM', UNLOCK_ONLY('Riley Stone'))].join(',\n      ')}] }))`;
const MANYPAGE = shell('security', ['Admin', 'Security'], `${HEAD},\n  ${LOCKCARD},\n  ${PEOPLE(false)}`);
// 2. Dialogs ---------------------------------------------------------------------------------------------------------------------
const DLG = ({ title, description, action, variant = 'primary', tone, size = 'md', cancel, off }, ...body) => `h(U.Dialog, { title: ${T(title)}, description: ${T(description)}, size: '${size}'${tone ? `, tone: '${tone}'` : ''}, cancelLabel: '${cancel || (action ? 'Cancel' : 'Close')}', actions: ${action ? `h(U.Button, { variant: '${variant}', disabled: ${!!off} }, ${T(action)})` : 'null'} },
    h('div', { className: 'dlgbody' }, ${body.filter(Boolean).join(',\n      ')}))`;
const ON = dialog => `h('div', { className: 'dlgbg' }, ${dialog})`;
const TICK = (label, description, checked) => `h(U.Checkbox, { label: ${T(label)}, description: ${T(description)}, checked: ${checked} })`;
const LIST = (title, items) => `h('div', { className: 'box' }, h('h3', null, ${T(title)}), h('ul', null, ${items.map(item => `h('li', null, ${T(item)})`).join(', ')}))`;
const CODE = error => `h(U.CodeInput, { label: 'Your authenticator code', length: 6, resend: false, hint: 'From your own app, not theirs. A recovery code doesn’t work here.'${error ? `, error: ${T(error)}, value: '000000'` : ''} }), h('p', { className: 'p small' }, 'Lost your app? ', h('a', { href: '#', className: 'link' }, 'Replace it in Account security'))`;
const TOLD = P('Administrators who connected Telegram get a message.');
const TICKS = (who, reset, google = 'Dec 20', telegram = 'Dec 20') => `h('div', { className: 'ticks', role: 'group', 'aria-label': 'Also remove' }, h('h3', null, 'Also'), ${[
  google && TICK('Unlink Google', `Linked ${google}. Google signs in without the workspace password. They can link it again.`, true),
  telegram && TICK('Disconnect Telegram', `Connected ${telegram}. Whoever connected it gets the workspace’s alerts. They can connect it again.`, true),
  TICK('Reset two-step verification', reset ? `Set up ${reset}. Someone else may have set it up, or have the recovery codes.` : `Tick this if ${who} lost their phone, or someone may have their recovery codes.`, !!reset)].filter(Boolean).join(', ')})`;
const SECURE = ({ who = 'Riley', full = 'Riley Stone', changed = ['Google linked, Dec 20, 8:12 PM', 'Telegram connected, Dec 20, 8:15 PM'], ticks = TICKS('Riley'), signature = true, extra = [] } = {}) => DLG({ title: `Secure ${full}’s account?`, description: `Use this when someone else may be in it. ${who} can’t work until you give them the new password.`, action: 'Secure account', variant: 'danger', tone: 'danger' },
  LIST('This always happens', ['A new password is made. You see it once.', `${who} is signed out everywhere, and trusted devices are forgotten.`, 'Locks from wrong codes or passwords end.', ...(signature ? ['Their saved signature is deleted. They can save it again.'] : [])]),
  changed.length ? LIST('Google, Telegram and two-step changes in the last 7 days', changed) : P('No Google, Telegram or two-step changes in the last 7 days.', true),
  ticks,
  P(`This doesn’t change ${who}’s Google password. Secure the account now. Then reset their Google password before you give them the new one.`),
  ...extra);
const COPY = (label, value) => `h('div', { className: 'copyrow' }, h('span', { className: 'uo-label' }, '${label}'), h('div', null, h('code', null, '${value}'), h(U.Button, { size: 'sm', variant: 'outline', icon: 'copy', 'aria-label': 'Copy ${label.toLowerCase()}' }, 'Copy')))`;
const READY = DLG({ title: 'Riley Stone’s account is secured', description: 'One more step, then give Riley the new password.', action: 'I’ve given it to Riley', cancel: 'Close' },
  `h('div', { className: 'box' }, h('h3', null, 'Next'), h('ol', { className: 'plain' }, h('li', null, 'Reset Riley’s Google password in Google Admin, in case their email is taken too.'), h('li', null, 'Give Riley the password below by phone or in person.')))`,
  COPY('Sign-in page', 'https://workspace.example.test/login'), COPY('Email', 'riley.stone@example.test'), COPY('New password', 'Example-Only-0000'),
  ALERT('warning', 'You won’t see this password again', 'Don’t send it to their email or Telegram: those may be taken too. They choose their own password when they sign in.'),
  P('Done: signed out everywhere, 2 trusted devices forgotten, Google unlinked, Telegram disconnected, saved signature deleted.', true));
const READY_RESET = DLG({ title: 'Riley Stone’s two-step verification is reset', description: 'Give Riley the new password by phone or in person.', action: 'I’ve given it to Riley', cancel: 'Close' },
  COPY('Sign-in page', 'https://workspace.example.test/login'), COPY('Email', 'riley.stone@example.test'), COPY('New password', 'Example-Only-0000'),
  ALERT('warning', 'You won’t see this password again', 'They choose their own password when they sign in.'),
  P('Done: new password, signed out everywhere, 2 trusted devices forgotten, two-step verification reset, saved signature deleted.', true));
const SIGNOUT = risky => DLG({ title: 'Sign Riley Stone out everywhere?', description: 'Use this for a lost or stolen computer.', action: 'Sign out everywhere', size: 'sm' },
  P('Every computer and phone is signed out, and 2 trusted devices are forgotten. Riley signs in again with the same password.'),
  risky && ALERT('warning', 'That computer may still be signed in to their Google or email', 'If it is, whoever has it can get back in.', BTN('Secure account instead')),
  P('Lost the phone they get codes on? Use Reset two-step verification.', true));
const CHECK = label => `h(U.Checkbox, { checked: false, label: ${T(label)} })`;
const UNLOCK = (title, description, text, who) => DLG({ title, description, action: 'Unlock', size: 'sm', off: true }, P(text), CHECK(`I checked with ${who}: the tries were theirs`));
const UNLOCK_PASSWORDS = UNLOCK('Unlock Lee Carter?', 'Locked after 20 wrong passwords. The lock ends by itself at 10:51 AM.', 'Lee can try again at once, from any computer. The history keeps that there were many wrong passwords.', 'Lee');
const UNLOCK_CODES = UNLOCK('Unlock Casey Morgan?', 'Locked after 6 wrong codes. The lock ends by itself at 10:42 AM.', 'Casey can enter a code again at once. A new lock would last an hour.', 'Casey');
const UNLOCK_AMBER = UNLOCK('Clear Avery Quinn’s wrong passwords?', '12 wrong passwords since 10:20 AM. The count ends by itself at 10:35 AM.', 'Avery can try again at once, from any computer.', 'Avery');
const RESET = DLG({ title: 'Reset Riley Stone’s two-step verification?', description: 'For someone who lost the phone they get codes on, and their recovery codes.', action: 'Reset two-step verification', variant: 'danger', tone: 'danger', off: true },
  LIST('What happens', ['A new password is made. You see it once, and give it to Riley by phone or in person.', 'Riley is signed out everywhere, and trusted devices are forgotten.', 'It’s optional for Riley, so they sign in without a code until they turn it on again.', 'Their saved signature is deleted. They can save it again.']),
  CHECK('I checked with Riley by phone or in person'));
// 3. Administrators --------------------------------------------------------------------------------------------------------------
const CONFIRM = ({ title, description, changes, action, error }) => DLG({ title, description, action, size: 'sm' }, LIST('What changes', changes), TOLD, CODE(error));
const ADD_ADMIN = CONFIRM({ title: 'Add Drew Palmer as an administrator?', description: 'Administrators can change every account and setting.', changes: ['New account: drew.palmer@example.test', 'Role: System administrator'], action: 'Add administrator' });
const EDIT_ADMIN = error => CONFIRM({ title: 'Change Sam Reed’s administrator account?', description: 'Sam is signed out everywhere.', changes: ['Role: from System administrator to Dispatch manager', 'Email: from sam.reed@example.test to s.reed@example.test'], action: 'Save changes', error });
const MESSAGE = `h('div', { className: 'msg' }, 'An administrator account in UGEM Workspace was just added or changed. If you didn’t expect that, check Security now.', h('br'), h('a', { href: '#', className: 'link' }, 'Open Security'))`;
const S = (title, body) => `h('div', null, h('h3', null, ${T(title)}), ${body})`;
const NEED = (cls, title, text) => `h('li', null, h('span', { className: '${cls}' }, h(U.Icon, { name: 'lock' })), h('div', null, h('b', null, ${T(title)}), h('span', null, ${T(text)})), ${BTN('Open Security', 'outline', title)})`;
const REFUSED = (title, tone, alert, text, action, rest = {}, ...body) => DLG({ title, description: rest.description || 'Use this when someone else may be in it.', action, size: rest.size || 'md', variant: rest.variant, tone: rest.tone }, ALERT(tone, alert, text), ...body);
const RED = { variant: 'danger', tone: 'danger' };
const STATES = shell('security', ['Admin', 'Security', 'States'], `h(U.PageHeader, { title: 'Section 92: other states and refusals', meta: ['A design page'] }),
  h('div', { className: 'states' },
    ${S('Another administrator made a password in the last 10 minutes', REFUSED('Secure Riley Stone’s account?', 'warning', 'Sam Reed made a new password at 4:31 PM', 'Ask Sam for it. If you go on, that password stops working.', 'Secure again', RED, TICKS('Riley', null, null, null)))},
    ${S('No answer came back (an administrator’s account)', REFUSED('Secure Sam Reed’s account?', 'danger', 'We don’t know if it worked', 'The connection was lost. The password may already be changed, and it can’t be shown again. Secure the account again to get one that works.', 'Secure again', RED, TICKS('Sam', 'Dec 20', null, null), CODE()))},
    ${S('No answer came back, on Reset two-step', REFUSED('Reset Riley Stone’s two-step verification?', 'danger', 'We don’t know if it worked', 'The connection was lost. The password may already be changed, and it can’t be shown again. Reset again to get one that works.', 'Reset again', { ...RED, description: 'For someone who lost the phone they get codes on.' }))},
    ${S('The new password after Reset two-step', READY_RESET)},
    ${S('The account was turned off meanwhile', REFUSED('Secure Riley Stone’s account?', 'danger', 'This account is off, so nobody can sign in to it', 'Reload to see it as it is now.', 'Reload', { tone: 'danger' }))},
    ${S('Unlock, after wrong codes', UNLOCK_CODES)},
    ${S('Unlock, for many wrong passwords without a lock', UNLOCK_AMBER)},
    ${S('Unlock, when the lock has ended', REFUSED('Unlock Lee Carter?', 'info', 'There is nothing to unlock any more', 'Reload to see the page as it is now.', 'Reload', { size: 'sm', description: 'Locked after 20 wrong passwords.' }))},
    ${S('A lock that ends while you look: it stays in place until the page reloads', ALERT('info', 'Casey Morgan’s lock has ended', 'Someone typed 6 wrong codes. If it wasn’t Casey, secure the account now.', `h('div', { className: 'acts' }, ${BTN('Secure account', 'outline', 'Casey Morgan')})`))},
    ${S('Your code is wrong, or used already', EDIT_ADMIN('That code didn’t work. Wait for the next one in your app, then enter it.'))},
    ${S('Too many wrong codes of yours', REFUSED('Change Sam Reed’s administrator account?', 'danger', 'Too many incorrect codes', 'Try again after 10:42 AM. Nothing was changed for Sam Reed.', '', { size: 'sm', description: 'Sam is signed out everywhere.' }))},
    ${S('Your own account, after wrong codes', ALERT('danger', 'Your account is locked out after wrong codes', 'Someone typed 6 wrong codes. They had your password or Google, or a browser where you were signed in. If it wasn’t you, open Account security now: change your password, and unlink Google if it is linked. You can’t unlock yourself: wait until 10:42 AM, or ask another administrator.', BTN('Open Account security')))},
    ${S('Your own account, after wrong passwords', ALERT('danger', 'Your account is locked out after 20 wrong passwords', 'Nobody got in. You are still signed in here. The lock ends at 10:51 AM, or another administrator can unlock you.'))},
    ${S('No administrator has Telegram connected', ALERT('warning', 'Nobody is told when an administrator is added or changed', 'Connect Telegram in Account security to get the message.', BTN('Open Account security')))},
    ${S('The Telegram message to administrators', MESSAGE)},
    ${S('Needs you, on the administrator’s home page', `h(U.Card, { flush: true }, h('ul', { className: 'urg' }, ${NEED('d', 'Locked out after wrong codes: Casey Morgan', 'Check with them now · ends 10:42 AM')}, ${NEED('d', 'Locked out after wrong passwords: Lee Carter', 'Nobody got in · ends 10:51 AM')}))`)},
    ${S('Staff accounts › Reset password: one new line', DLG({ title: 'Reset Riley Stone’s password?', description: 'Riley is signed out everywhere.', action: 'Reset password', size: 'sm' }, `h('p', { className: 'p' }, 'If someone else may be in the account, use ', h('a', { href: '#', className: 'link' }, 'Secure account in Security'), ': this keeps Google and Telegram connected.')`))})`);
// 4. Phones ----------------------------------------------------------------------------------------------------------------------
const PHONE = shell('security', ['Security'], `${HEAD},
  ${ALERT(...CODES, PHONE_ACTS('Casey Morgan'))},
  ${ALERT(...PASSWORDS, UNLOCK_PHONE('Lee Carter'))},
  ${PEOPLE(false)},
  ${HISTORY}`);
module.exports = [
  page('SecureAttentionScreen', 1366, 1750, 'Slices 1 to 3 · Security: wrong codes offer Secure account and Unlock; wrong passwords show for the first time, with Unlock only; the table fits at 1366px with its menu in view', PAGE),
  page('SecureManyLocksScreen', 1366, 1250, 'Slice 3 · Above 3 people, one card with a row each, the most serious first', MANYPAGE),
  page('SecureAccountScreen', 1366, 1000, 'Slice 1 · Secure account: one action that closes every way in; what changed this week helps choose the ticks', ON(SECURE())),
  page('SecurePasswordScreen', 1366, 880, 'Slice 1 · The new password, shown once: Google first, then give it by phone or in person', ON(READY)),
  page('SecureSignOutScreen', 1366, 560, 'Slice 1 · Sign out everywhere, for a lost computer; it warns when that computer may still be signed in to Google or email', ON(SIGNOUT(true))),
  page('SecureResetTwoStepScreen', 1366, 600, 'Slice 2 · Reset two-step verification always makes a new password; the tick starts empty', ON(RESET)),
  page('SecureUnlockScreen', 1366, 460, 'Slice 3 · Unlock after wrong passwords; the tick starts empty', ON(UNLOCK_PASSWORDS)),
  page('SecureMakeAdminScreen', 1366, 660, 'Slice 4 · Adding an administrator in Staff accounts: Save asks for your own authenticator code', ON(ADD_ADMIN)),
  page('SecureEditAdminScreen', 1366, 700, 'Slice 4 · Changing an administrator’s account: the same dialog lists the changes; Cancel keeps what you typed', ON(EDIT_ADMIN())),
  page('SecureAdminAccountScreen', 1366, 1150, 'Slice 4 · Secure account on an administrator: your code last; Reset two-step starts ticked because it changed this week', ON(SECURE({ who: 'Sam', full: 'Sam Reed', signature: false, changed: ['Two-step verification set up, Dec 20, 11:20 AM'], ticks: TICKS('Sam', 'Dec 20', null, null), extra: [P('Sam is an administrator. Check in Security history what they changed.'), TOLD, CODE()] }))),
  page('SecureStatesScreen', 1440, 3700, 'Refusals, your own account, the Telegram message, the home page rows and the new line in Reset password', STATES),
  page('SecurePhoneScreen', 390, 2900, 'Phone: Security with full-width buttons on each alert, every person’s details and the history', PHONE),
  page('SecureAccountPhoneScreen', 390, 1300, 'Phone: Secure account full screen', ON(SECURE())),
];
