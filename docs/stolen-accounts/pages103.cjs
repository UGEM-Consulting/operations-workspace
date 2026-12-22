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
// 1. The page --------------------------------------------------------------------------------------------------------------------
const CODES = ['danger', 'Casey Morgan is locked out after wrong codes', 'Someone got past Casey’s password or Google sign-in, then typed 6 wrong codes. If it was Casey, unlock. If it wasn’t, secure the account: someone else can sign in as Casey. The lock ends at 10:42 AM.'];
const PASSWORDS = ['danger', 'Lee Carter is locked out after 20 wrong passwords', 'Even the right password is refused until 10:51 AM. If it was Lee, unlock. If it wasn’t, someone is guessing: secure the account to make a new password. Lee can still sign in with Google.'];
const MANY = ['warning', '12 wrong passwords for Avery Quinn since 10:20 AM', 'The computer they were typed on may be refused until 10:35 AM. If it was Avery, unlock. If it wasn’t, secure the account.'];
const MENU = `h('div', { className: 'uo-menu-root uo-menu-root--end' }, h(U.DropdownMenu, { triggerIcon: 'ellipsis', triggerVariant: 'ghost', size: 'sm', label: 'Actions for Riley Stone', align: 'end', defaultOpen: true, items: [
        { label: 'Secure account…', icon: 'shield-alert' }, { label: 'Sign out everywhere…', icon: 'log-out' }, { separator: true }, { label: 'Reset two-step verification…', danger: true }, { label: 'Unlink Google…', danger: true }, { separator: true }, { label: 'Open in Staff accounts', icon: 'external-link' }] }))`;
const DOTS = who => `h(U.DropdownMenu, { triggerIcon: 'ellipsis', triggerVariant: 'ghost', size: 'sm', label: ${T(`Actions for ${who}`)}, align: 'end', items: [] })`;
const ROWP = (name, role, state, two, google, last, action) => `{ n: h(U.Person, { name: '${name}', secondary: '${name.toLowerCase().replace(' ', '.')}@example.test' }), r: ${LINES(role, ...(state ? [state] : []))}, m: ${two}, g: ${google ? BADGE('success', 'Linked') : `h('span', { className: 'muted' }, 'Not linked')`}, l: '${last}', x: ${action} }`;
const TWO = (tone, label, devices) => devices ? LINES(BADGE(tone, label), `h('span', { className: 'small muted' }, '${devices} trusted device${devices > 1 ? 's' : ''}')`) : BADGE(tone, label);
const PEOPLE = `h(U.Card, { title: 'People', description: 'Each person’s second step, Google link and last sign-in. Never codes or passwords.', flush: true },
    h(U.Table, { caption: 'Staff security', columns: [{ key: 'n', label: 'Person' }, { key: 'r', label: 'Role' }, { key: 'm', label: 'Two-step' }, { key: 'g', label: 'Google' }, { key: 'l', label: 'Last sign-in', muted: true }, { key: 'x', label: 'Actions', srOnly: true, align: 'right' }], rows: [
      ${[ROWP('Morgan Ellis', 'System administrator', 'You', TWO('success', 'Authenticator'), true, 'Dec 22', `h('span', null, h('a', { href: '#', className: 'link small' }, 'Account security'))`),
    ROWP('Riley Stone', 'Dispatch manager', null, TWO('success', 'Email codes', 2), true, 'Dec 22', MENU),
    ROWP('Casey Morgan', 'Dispatch manager', BADGE('danger', 'Locked out'), TWO('success', 'Email codes', 1), false, 'Dec 21', DOTS('Casey Morgan')),
    ROWP('Lee Carter', 'Team lead', BADGE('danger', 'Locked out'), TWO('neutral', 'Off'), true, 'Dec 21', DOTS('Lee Carter')),
    ROWP('Avery Quinn', 'General manager', null, TWO('success', 'Email codes'), false, 'Dec 19', DOTS('Avery Quinn')),
    ROWP('Taylor Brooks', 'IT specialist', null, TWO('success', 'Authenticator', 1), true, 'Dec 22', DOTS('Taylor Brooks'))].join(',\n      ')}] }))`;
const HISTORY = `h(U.Card, { title: 'Security history', description: 'The latest 100 events: what happened, to which account and who did it.', flush: true },
    h(U.Table, { caption: 'Security history', columns: [{ key: 'w', label: 'When', muted: true }, { key: 'e', label: 'What' }, { key: 'a', label: 'Account' }, { key: 'b', label: 'By', muted: true }], rows: [
      ${[['Dec 22, 10:31 AM', ['Many wrong passwords'], 'Lee Carter', '—'],
    ['Dec 22, 9:58 AM', ['Locked out after wrong codes'], 'Casey Morgan', '—'],
    ['Dec 21, 4:31 PM', ['Account secured', 'New password, signed out everywhere, Google unlinked, Telegram disconnected'], 'Jordan Vale', 'Morgan Ellis'],
    ['Dec 21, 2:10 PM', ['Signed out everywhere', '2 trusted devices forgotten'], 'Taylor Brooks', 'Morgan Ellis'],
    ['Dec 20, 11:04 AM', ['Role changed', 'From Dispatch manager to System administrator'], 'Sam Reed', 'Morgan Ellis'],
    ['Dec 20, 9:15 AM', ['Account turned off'], 'Robin Hayes', 'Morgan Ellis']].map(([w, e, a, b]) => `{ w: '${w}', e: ${LINES(...e)}, a: '${a}', b: '${b}' }`).join(',\n      ')}] }))`;
const HEAD = `h(U.PageHeader, { title: 'Security', description: 'Lockouts, two-step verification, sign-ins and the security history.' })`;
const PAGE = shell('security', ['Admin', 'Security'], `${HEAD},
  ${ALERT(...CODES, LOCK_ACTS('Casey Morgan'))},
  ${ALERT(...PASSWORDS, LOCK_ACTS('Lee Carter'))},
  ${ALERT(...MANY, LOCK_ACTS('Avery Quinn'))},
  ${PEOPLE},
  ${HISTORY}`);
// 2. Dialogs ---------------------------------------------------------------------------------------------------------------------
const DLG = ({ title, description, action, variant = 'primary', tone, size = 'md', cancel }, ...body) => `h(U.Dialog, { title: ${T(title)}, description: ${T(description)}, size: '${size}'${tone ? `, tone: '${tone}'` : ''}, cancelLabel: '${cancel || (action ? 'Cancel' : 'Close')}', actions: ${action ? `h(U.Button, { variant: '${variant}' }, ${T(action)})` : 'null'} },
    h('div', { className: 'dlgbody' }, ${body.filter(Boolean).join(',\n      ')}))`;
const ON = dialog => `h('div', { className: 'dlgbg' }, ${dialog})`;
const TICK = (label, description, checked) => `h(U.Checkbox, { label: ${T(label)}, description: ${T(description)}, checked: ${checked} })`;
const LIST = (title, items) => `h('div', { className: 'box' }, h('h3', null, ${T(title)}), h('ul', null, ${items.map(item => `h('li', null, ${T(item)})`).join(', ')}))`;
const CODE = (error, value) => `h(U.CodeInput, { label: 'Your authenticator code', length: 6, resend: false, hint: 'From your own app, not theirs. Asked for every change to an administrator’s account.'${error ? `, error: ${T(error)}` : ''}${value ? `, value: '${value}'` : ''} })`;
const ALWAYS = who => LIST('This always happens', ['A new password is made. You see it once.', `${who} is signed out everywhere, and their trusted devices are forgotten.`, 'A lock from wrong codes or passwords ends.']);
const SECURE = ({ who = 'Riley', full = 'Riley Stone', changed = ['Google linked, Dec 20, 8:12 PM', 'Telegram connected, Dec 20, 8:15 PM'], ticks = true, extra = [], error } = {}) => DLG({ title: `Secure ${full}’s account?`, description: `Use this when someone else may be in it. ${who} can’t work until you give them the new password.`, action: error ? error.action : 'Secure account', variant: 'danger', tone: 'danger' },
  error && `h(U.Alert, { tone: 'danger', title: ${T(error.title)} }, ${T(error.text)})`,
  ALWAYS(who),
  changed.length ? LIST('Changed in the last 7 days', changed) : P('Nothing changed in the last 7 days.', true),
  ticks && `h('div', { className: 'ticks', role: 'group', 'aria-label': 'Also remove' }, h('h3', null, 'Also'), ${TICK('Unlink Google', 'Google signs in without the workspace password. They can link it again in Account security.', true)}, ${TICK('Disconnect Telegram', 'Whoever connected it gets the workspace’s alerts. They can connect it again.', true)}, ${TICK('Reset two-step verification', `Tick this if ${who} lost their phone, or didn’t set it up themselves.`, false)})`,
  P(`This doesn’t change ${who}’s Google password. If their email may be taken too, reset it in Google first.`),
  ...extra);
const COPY = (label, value) => `h('div', { className: 'copyrow' }, h('span', { className: 'uo-label' }, '${label}'), h('div', null, h('code', null, '${value}'), h(U.Button, { size: 'sm', variant: 'outline', icon: 'copy', 'aria-label': 'Copy ${label.toLowerCase()}' }, 'Copy')))`;
const READY = DLG({ title: 'Riley Stone’s account is secured', description: 'Give Riley this password by phone or in person.', action: 'I’ve copied it', cancel: 'Close' },
  COPY('Sign-in page', 'https://workspace.example.test/login'), COPY('Email', 'riley.stone@example.test'), COPY('New password', 'Example-Only-0000'),
  ALERT('warning', 'You won’t see this password again', 'Don’t send it to their email or Telegram: those may be taken too. They choose their own password when they sign in.'),
  P('Done: signed out everywhere, 2 trusted devices forgotten, Google unlinked, Telegram disconnected.', true));
const SIGNOUT = DLG({ title: 'Sign Riley Stone out everywhere?', description: 'Use this for a lost or stolen laptop or phone.', action: 'Sign out everywhere', size: 'sm' },
  P('Every computer and phone is signed out, and 2 trusted devices are forgotten. Riley signs in again with the same password.'),
  P('If someone may know the password, use Secure account instead.'));
const CHECKED = who => `h(U.Checkbox, { checked: true, label: 'I checked with ${who} by phone or in person' })`;
const UNLOCK = DLG({ title: 'Unlock Lee Carter?', description: 'Locked after 20 wrong passwords. The lock ends by itself at 10:51 AM.', action: 'Unlock', size: 'sm' },
  P('Lee can try again at once, from any computer. The history keeps that there were many wrong passwords.'), CHECKED('Lee'),
  P('If the tries weren’t Lee’s, use Secure account instead.', true));
const RESET = (on, required = false) => DLG({ title: 'Reset two-step verification?', description: required ? 'Riley sets it up again at the next sign-in.' : 'It’s optional for Riley, so they sign in without a code until they turn it on again.', action: 'Reset two-step verification', variant: 'danger', tone: 'danger' },
  P('For someone who lost their phone and recovery codes. Riley is signed out everywhere.'),
  TICK('Also make a new password', 'You see it once and give it to Riley by phone or in person.', on),
  !on && ALERT('warning', 'The current password keeps working', required ? 'Anyone who knows it can sign in and set up their own phone.' : 'Anyone who knows it can sign in, with no code.'),
  CHECKED('Riley'));
// 3. Administrators --------------------------------------------------------------------------------------------------------------
const ADMIN = error => DLG({ title: 'Make Sam Reed an administrator?', description: 'Administrators can change every account and setting.', action: 'Make administrator', size: 'sm' },
  P('Sam is signed out and sets up an authenticator app at the next sign-in. Administrators are told on Telegram, you included.'), CODE(error, error ? '482913' : ''));
const MESSAGE = `h('div', { className: 'msg' }, 'An administrator account in UGEM Workspace was just added or changed. If you didn’t expect that, check Security now.', h('br'), h('a', { href: '#', className: 'link' }, 'Open Security'))`;
const S = (title, body) => `h('div', null, h('h3', null, ${T(title)}), ${body})`;
const NEED = (icon, cls, title, text, button) => `h('li', null, h('span', { className: '${cls}' }, h(U.Icon, { name: '${icon}' })), h('div', null, h('b', null, ${T(title)}), h('span', null, ${T(text)})), ${BTN(button, 'outline', title)})`;
const STATES = shell('security', ['Admin', 'Security', 'States'], `h(U.PageHeader, { title: 'Section 92: other states and refusals', meta: ['A design page'] }),
  h('div', { className: 'states' },
    ${S('Another administrator secured it in the last 10 minutes', DLG({ title: 'Secure Riley Stone’s account?', description: 'Use this when someone else may be in it.', action: 'Secure again', variant: 'danger', tone: 'danger' }, `h(U.Alert, { tone: 'warning', title: 'Taylor Hart secured this account at 4:31 PM' }, 'Ask Taylor for the new password. If you secure it again, that password stops working.')`))},
    ${S('No answer came back', DLG({ title: 'Secure Riley Stone’s account?', description: 'Use this when someone else may be in it.', action: 'Secure again', variant: 'danger', tone: 'danger' }, `h(U.Alert, { tone: 'danger', title: 'We don’t know if it worked' }, 'The connection was lost. The password may already be changed, and it can’t be shown again. Secure the account again to get one that works.')`))},
    ${S('The account was turned off meanwhile', DLG({ title: 'Secure Riley Stone’s account?', description: 'Use this when someone else may be in it.', action: 'Reload', tone: 'danger' }, `h(U.Alert, { tone: 'danger', title: 'This account is off, so nobody can sign in to it' }, 'Reload to see it as it is now.')`))},
    ${S('Unlock, when the lock has ended', DLG({ title: 'Unlock Lee Carter?', description: 'Locked after 20 wrong passwords.', action: 'Reload', size: 'sm' }, `h(U.Alert, { tone: 'info', title: 'They aren’t locked out any more' }, 'The alert goes when the page reloads.')`))},
    ${S('Your code is wrong, or used already', ADMIN('That code didn’t work. Enter the one your app shows now.'))},
    ${S('Too many wrong codes of yours', DLG({ title: 'Make Sam Reed an administrator?', description: 'Administrators can change every account and setting.', size: 'sm' }, `h(U.Alert, { tone: 'danger', title: 'Too many incorrect codes' }, 'Try again in 15 minutes. Nothing was changed for Sam Reed.')`))},
    ${S('Reset two-step with the new password unticked, when two-step is required', RESET(false, true))},
    ${S('Your own account is locked', ALERT('danger', 'Your account is locked out after wrong codes', 'Someone got past your password or Google sign-in, then typed wrong codes. If it wasn’t you, change your password in Account security now: that signs out everyone else. You can’t unlock yourself. The lock ends at 10:42 AM.', BTN('Change my password')))},
    ${S('No administrator has Telegram connected', ALERT('warning', 'Nobody is told when an administrator is added', 'Connect Telegram in Account security to get the message.', BTN('Open Account security')))},
    ${S('The Telegram message to administrators', MESSAGE)},
    ${S('Needs you, on the administrator’s home page', `h(U.Card, { flush: true }, h('ul', { className: 'urg' }, ${NEED('lock', 'd', 'Locked out after wrong codes: Casey Morgan', 'Someone got past the password · ends 10:42 AM', 'Open Security')}, ${NEED('lock', 'd', 'Locked out after wrong passwords: Lee Carter', '20 tries · ends 10:51 AM', 'Open Security')}))`)},
    ${S('An account that is off: its menu has only this', `h(U.Card, null, h('a', { href: '#', className: 'link small' }, 'Open in Staff accounts'))`)})`);
// 4. Phones ----------------------------------------------------------------------------------------------------------------------
const CARD = (name, role, two, last, state) => `h('li', null, h(U.Person, { name: '${name}', secondary: '${role}' }), ${DOTS(name)}, h('span', { className: 'full acts' }, ${state ? `${BADGE('danger', state)}, ` : ''}${two}), h('span', { className: 'full small muted' }, 'Last sign-in ${last}'))`;
const PHONE = shell('security', ['Security'], `h(U.PageHeader, { title: 'Security' }),
  ${ALERT(...CODES, PHONE_ACTS('Casey Morgan'))},
  ${ALERT(...MANY, PHONE_ACTS('Avery Quinn'))},
  h(U.Card, { title: 'People', flush: true }, h('ul', { className: 'cards' }, ${CARD('Riley Stone', 'Dispatch manager', BADGE('success', 'Email codes'), 'Dec 22')}, ${CARD('Casey Morgan', 'Dispatch manager', BADGE('success', 'Email codes'), 'Dec 21', 'Locked out')}, ${CARD('Avery Quinn', 'General manager', BADGE('success', 'Email codes'), 'Dec 19')}))`);
module.exports = [
  page('SecureAttentionScreen', 1366, 1750, 'Slices 1 and 2 · Security: each lock says what happened and has Secure account and Unlock; wrong passwords show for the first time; the table fits at 1366px with its menu in view', PAGE),
  page('SecureAccountScreen', 1366, 900, 'Slice 1 · Secure account: one action that closes every way in; what changed this week helps choose the ticks', ON(SECURE())),
  page('SecurePasswordScreen', 1366, 760, 'Slice 1 · The new password, shown once, to give by phone or in person; what was done is listed', ON(READY)),
  page('SecureSignOutScreen', 1366, 460, 'Slice 1 · Sign out everywhere, for a lost laptop: the password stays; it replaces Forget devices', ON(SIGNOUT)),
  page('SecureResetTwoStepScreen', 1366, 560, 'Slice 1 · Reset two-step verification also makes a new password unless unticked', ON(RESET(true))),
  page('SecureUnlockScreen', 1366, 520, 'Slice 2 · Unlock ends both kinds of lock, after checking with the person', ON(UNLOCK)),
  page('SecureMakeAdminScreen', 1366, 560, 'Slice 3 · Making an administrator asks for your own authenticator code, and says who is told', ON(ADMIN())),
  page('SecureAdminAccountScreen', 1366, 1120, 'Slice 3 · Secure account on an administrator: the same dialog, with your code last', ON(SECURE({ who: 'Sam', full: 'Sam Reed', changed: [], extra: [P('Sam is an administrator, so administrators are told on Telegram, you included.'), CODE()] }))),
  page('SecureStatesScreen', 1440, 2600, 'Refusals, your own account, the Telegram message and the home page rows', STATES),
  page('SecurePhoneScreen', 390, 1500, 'Phone: Security with full-width buttons on each lock and one card per person', PHONE),
  page('SecureAccountPhoneScreen', 390, 1200, 'Phone: Secure account full screen', ON(SECURE())),
];
