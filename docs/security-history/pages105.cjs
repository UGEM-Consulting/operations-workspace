// Section 94 (drawn Dec 24, 2026, for approval; rules sheet docs/workflow/sheets/section-94-security-search-and-history.md): Admin ›
// Security gets two tabs, People with search and who needs attention first, and a history that goes back to the first event.
// Built page (section 92) kept otherwise. Fictional people, example.test only.
const base = require('./pages76.cjs')[0];
const G = 'Security: finding people and older history';
const EXTRA = '.ticks{display:grid;gap:var(--space-3);padding:var(--space-4);border:1px solid var(--border);border-radius:var(--radius-md)}.ticks h3,.box h3{margin:0;font:600 14px/20px var(--font-sans)}'
  + '.box{display:grid;gap:var(--space-2);padding:var(--space-4);border-radius:var(--radius-md);background:var(--muted)}.box ul,.plain{margin:0;padding-left:18px;display:grid;gap:4px;font:400 14px/20px var(--font-sans)}'
  + '.p{margin:0;font:400 14px/20px var(--font-sans)}.lines{display:grid;gap:2px;justify-items:start}.lines>span:not(.uo-badge){display:block}.link{color:var(--foreground);text-decoration:underline;text-underline-offset:3px}'
  + '.acts{display:flex;flex-wrap:wrap;gap:var(--space-2)}.dlgbody{display:grid;gap:var(--space-4)}.states{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:var(--space-6)}.states>div{display:grid;gap:var(--space-3);align-content:start;min-width:0}.states h3{margin:0;font:600 14px/20px var(--font-sans)}.states .uo-overlay{background:none;padding:0;min-height:0}'
  + '.cards{list-style:none;margin:0;padding:0}.cards>li{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:var(--space-2) var(--space-3);padding:var(--space-4);border-top:1px solid var(--border)}.cards>li:first-child{border-top:0}.cards .full{grid-column:1/-1}.cards .big{font:500 14px/20px var(--font-sans)}'
  + '.phoneacts{display:grid;gap:var(--space-2);width:100%}.uo-alert__actions:has(.phoneacts){width:100%;display:block}.uo-menu{min-width:250px}.phoneacts>button{width:100%;min-height:44px}.msg{max-width:420px;padding:var(--space-3) var(--space-4);border-radius:var(--radius-lg);background:var(--info-background,var(--muted));font:400 14px/20px var(--font-sans)}.copyrow{display:grid;gap:4px}.copyrow>div{display:flex;gap:var(--space-2);align-items:center}.copyrow code{flex:1;min-width:0;padding:8px 12px;border-radius:var(--radius-md);background:var(--muted);font:400 13px/20px var(--font-mono);overflow-wrap:anywhere}'
  + '.fbar{display:grid;gap:var(--space-3);padding:var(--space-4) var(--space-5) var(--space-3)}.fbar .row{display:flex;flex-wrap:wrap;gap:var(--space-2);align-items:center}.fbar .uo-seg{justify-self:start}.menuopen,.menuopen .uo-table-wrap,.menuopen .uo-card__body{overflow:visible}.fbar .find{width:300px;max-width:100%}.fbar .uo-select-wrap{width:210px}.fbar .uo-choice{align-items:center}.only{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:var(--space-2) var(--space-3);padding:var(--space-2) var(--space-3);border-radius:var(--radius-md);background:var(--muted);font:400 14px/20px var(--font-sans)}.fbar .uo-choice{min-height:32px}.onlywrap{padding:0 var(--space-5) var(--space-3)}.only>span{flex:1 1 300px}.pagefoot{padding:var(--space-3) var(--space-5);border-top:1px solid var(--border)}.phoneshow{display:none}'
  + '@media (max-width:639px){.onlywrap{padding:0 0 var(--space-2)}.fbar .uo-choice{min-height:44px;width:100%}.only .uo-btn{min-height:44px;width:100%}.fbar{padding:0 0 var(--space-2)}.uo-card__body > .cards > li{padding-left:0;padding-right:0}.pagefoot{padding:var(--space-3) 0 0}.fbar .find,.fbar .row,.fbar .uo-select-wrap{width:100%}.fbar .uo-seg{display:none}.phoneshow{display:block}.states{grid-template-columns:minmax(0,1fr)}.dlgbg{padding:0;place-items:start stretch}}';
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

const HEAD = "h(U.PageHeader, { title: 'Security', description: 'Lockouts, two-step verification, sign-ins and the security history.' })";
const TABS = on => "h(U.Tabs, { label: 'Security', items: [{ key: 'p', label: 'People' }, { key: 'h', label: 'Security history' }], value: '" + on + "' })";
const SELECT = (label, options, value) => "h(U.Select, { 'aria-label': " + T(label) + ", size: 'sm', options: [" + options.map(T).join(', ') + "], value: " + T(value || options[0]) + " })";
const FIND = (label, value) => "h('div', { className: 'find' }, h(U.Input, { 'aria-label': " + T(label) + ", icon: 'search', size: 'sm', placeholder: " + T(label) + (value ? ", value: " + T(value) : '') + " }))";
/** The Staff accounts toolbar: tabs on a computer, the same choice as a Show list on a phone. */
const BAR = (items, on, ...rest) => "h('div', { className: 'fbar' }, h(U.Tabs, { variant: 'segmented', label: 'Show', items: [" + items.map(([k, l, c]) => "{ key: '" + k + "', label: " + T(l) + (c === undefined ? '' : ", count: " + c) + " }").join(', ') + "], value: '" + on + "' }),\n      h('div', { className: 'phoneshow' }, h(U.Select, { label: 'Show', size: 'sm', width: 'full', options: [" + items.map(([, l, c]) => T(c === undefined ? l : l + ' (' + c + ')')).join(', ') + "], value: " + T((([, l, c]) => c === undefined ? l : l + ' (' + c + ')')(items.find(i => i[0] === on))) + " })),\n      h('div', { className: 'row' }, " + rest.join(', ') + "))";
// 1. People ----------------------------------------------------------------------------------------------------------------------
const LOCK = ALERT('danger', 'Casey Morgan is locked out after wrong codes', 'Someone typed 6 wrong codes. They had already signed in with Casey’s password or Google, or were at a browser where Casey was signed in. If it was Casey, unlock. If it wasn’t, secure the account now. The lock ends at 10:42 AM.', LOCK_ACTS('Casey Morgan'));
const LOCK_PHONE = ALERT('danger', 'Casey Morgan is locked out after wrong codes', 'Someone typed 6 wrong codes. They had already signed in with Casey’s password or Google, or were at a browser where Casey was signed in. If it was Casey, unlock. If it wasn’t, secure the account now. The lock ends at 10:42 AM.', PHONE_ACTS('Casey Morgan'));
const TRIES = acts => ALERT('warning', '12 wrong passwords for Morgan Hart since 10:20 AM', 'Nobody got in. Morgan’s password may be refused until 10:35 AM on every computer using the same internet connection. If it was Morgan, clear the wrong passwords.', acts);
const CLEAR = BTN('Clear wrong passwords', 'outline', 'Morgan Hart'), PHONE = button => "h('div', { className: 'phoneacts' }, " + button + ")";
const MUST = acts => ALERT('warning', '6 people are required to use two-step verification and haven’t set it up', 'Avery Quinn, Jordan Vale, Taylor Brooks and 3 more. Their next sign-in asks them to set it up.', acts);
const OPEN_NEEDS = BTN('Open Needs attention');
const LOCKS = LOCK + ',\n  ' + TRIES(CLEAR), LOCKS_PHONE = LOCK_PHONE + ',\n  ' + TRIES(PHONE(CLEAR));
const ITEMS = "[{ label: 'Secure account…', icon: 'shield-alert' }, { label: 'Sign out everywhere…', icon: 'log-out' }, { label: 'See history', icon: 'clock' }, { separator: true }, { label: 'Reset two-step verification…', danger: true }, { label: 'Unlink Google…', danger: true }, { separator: true }, { label: 'Open in Staff accounts', icon: 'external-link' }]";
const DOTS = (who, open) => "h(U.DropdownMenu, { triggerIcon: 'ellipsis', triggerVariant: 'ghost', size: 'sm', label: " + T('Actions for ' + who) + ", align: 'end', defaultOpen: " + !!open + ", items: " + ITEMS + " })";
const TWO = (tone, label, devices) => devices ? LINES(BADGE(tone, label), "h('span', { className: 'small muted' }, '" + devices + " trusted device" + (devices > 1 ? 's' : '') + "')") : BADGE(tone, label);
const NEVER = "h('span', { className: 'muted' }, 'Not linked')", LINKED = BADGE('success', 'Linked');
const mail = name => name.toLowerCase().replace(' ', '.') + '@example.test';
const PEOPLE = [
  ['Casey Morgan', 'Dispatch manager', BADGE('danger', 'Locked out'), TWO('success', 'Email codes', 1), NEVER, 'Dec 23, 4:12 PM', 'need'],
  ['Morgan Hart', 'Team lead', BADGE('warning', '12 wrong passwords'), TWO('success', 'Email codes'), LINKED, 'Dec 22, 9:40 AM', 'need'],
  ['Avery Quinn', 'General manager', null, BADGE('danger', 'Required, not set up'), NEVER, 'Never', 'need'],
  ['Jordan Vale', 'Safety manager', null, BADGE('danger', 'Required, not set up'), NEVER, 'Dec 11, 8:03 AM', 'need'],
  ['Dana Whitfield', 'Claims manager', null, TWO('success', 'Authenticator'), LINKED, 'Dec 24, 8:51 AM'],
  ['Lee Carter', 'Team lead', null, TWO('success', 'Email codes'), LINKED, 'Dec 24, 7:58 AM'],
  ['Morgan Ellis', 'System administrator', 'You', TWO('success', 'Authenticator'), LINKED, 'Dec 24, 9:15 AM', 'you'],
  ['Riley Stone', 'Dispatch manager', null, TWO('success', 'Email codes', 2), LINKED, 'Dec 24, 8:30 AM'],
  ['Sam Reed', 'System administrator', BADGE('info', 'Emergency account'), TWO('success', 'Authenticator'), NEVER, 'Dec 23, 1:20 PM']];
const OWN = "h(U.DropdownMenu, { triggerIcon: 'ellipsis', triggerVariant: 'ghost', size: 'sm', label: 'Actions for your account', align: 'end', items: [{ label: 'See history', icon: 'clock' }, { label: 'Account security', icon: 'shield-check' }] })";
const TABLE = (rows, open) => "h(U.Table, { caption: 'Staff security', columns: [{ key: 'n', label: 'Person' }, { key: 'r', label: 'Role' }, { key: 'm', label: 'Two-step' }, { key: 'g', label: 'Google' }, { key: 'l', label: 'Last sign-in', muted: true, nowrap: true }, { key: 'x', label: 'Actions', srOnly: true, align: 'right' }], rows: [\n      "
  + rows.map(([n, r, s, m, g, l, k]) => "{ n: h(U.Person, { name: '" + n + "', secondary: '" + mail(n) + "' }), r: " + LINES(r, ...(s ? [s] : [])) + ", m: " + m + ", g: " + g + ", l: '" + l + "', x: " + (k === 'you' ? OWN : DOTS(n, n === open)) + " }").join(',\n      ') + "] })";
const WHO = [['n', 'Needs attention', 8], ['a', 'Active', 38], ['o', 'Inactive', 4], ['e', 'All', 42]];
const ROLES = SELECT('Role', ['Every role', 'System administrator', 'General manager', 'Dispatch manager', 'Team lead']);
const SORT = value => SELECT('Sort', ['Needs attention first', 'Name', 'Longest since last sign-in'], value);
const PEOPLE_CARD = (on, rows, search, open) => "h(U.Card, { title: 'People', description: 'Each person’s two-step verification, Google link and last sign-in. Never codes or passwords.', flush: true, className: '" + (open ? 'menuopen' : '') + "' },\n    "
  + BAR(WHO, on, FIND('Search name or email', search), ROLES, SORT()) + ",\n    " + TABLE(rows, open) + ")";
const PEOPLE_PAGE = shell('security', ['Admin', 'Security'], HEAD + ',\n  ' + LOCKS + ',\n  ' + TABS('p') + ',\n  ' + MUST(OPEN_NEEDS) + ',\n  ' + PEOPLE_CARD('a', PEOPLE, null, 'Riley Stone'));
const NEEDS_PAGE = shell('security', ['Admin', 'Security'], HEAD + ',\n  ' + LOCKS + ',\n  ' + TABS('p') + ',\n  ' + PEOPLE_CARD('n', PEOPLE.filter(p => p[6] === 'need')));
// 2. History ---------------------------------------------------------------------------------------------------------------------
const KINDS = [['all', 'All'], ['acc', 'Accounts'], ['way', 'Ways to sign in'], ['lock', 'Sign-ins and locks'], ['set', 'Settings']];
const EVENTS = [
  ['Dec 24, 10:24 AM', ['Many wrong passwords'], 'Morgan Hart', '—'],
  ['Dec 24, 9:42 AM', ['Locked out after wrong codes'], 'Casey Morgan', '—'],
  ['Dec 24, 8:20 AM', ['Google sign-in refused', 'Google isn’t linked to this account'], 'Avery Quinn', '—'],
  ['Dec 23, 4:31 PM', ['Account secured', 'New password, signed out everywhere, Google unlinked, Telegram disconnected'], 'Jordan Vale', 'Sam Reed'],
  ['Dec 23, 2:10 PM', ['Made the emergency account'], 'Sam Reed', 'Morgan Ellis'],
  ['Dec 22, 11:04 AM', ['Role changed', 'From Team lead to Dispatch manager'], 'Riley Stone', 'Morgan Ellis'],
  ['Dec 21, 3:26 PM', ['View-only access changed', 'Safety added'], 'Riley Stone', 'Morgan Ellis'],
  ['Dec 19, 10:02 AM', ['Two-step requirement changed', 'From administrators to all staff'], 'Whole workspace', 'Morgan Ellis'],
  ['Dec 18, 9:47 AM', ['MC Google settings changed', 'Sign in with Google turned on'], 'bluebird.example.test', 'Sam Reed'],
  ['Dec 17, 1:15 PM', ['MC RingCentral account connected'], 'Bluebird Freight', 'Sam Reed'],
  ['Dec 16, 9:15 AM', ['Account turned off'], 'Robin Hayes', 'Morgan Ellis']];
const LOG = events => "h(U.Table, { caption: 'Security history', columns: [{ key: 'w', label: 'When', muted: true, nowrap: true }, { key: 'e', label: 'What', primary: true }, { key: 'a', label: 'Account' }, { key: 'b', label: 'By', muted: true }], rows: [\n      "
  + events.map(([w, e, a, b]) => "{ w: '" + w + "', e: " + LINES(...e) + ", a: " + T(a) + ", b: " + T(b) + " }").join(',\n      ') + "] })";
const DEVICES = on => "h(U.Checkbox, { label: 'Show sign-ins on trusted devices', checked: " + !!on + " })";
const PAGES = (page, count, total) => "h('div', { className: 'pagefoot' }, h(U.Pagination, { page: " + page + ", pageCount: " + count + ", pageSize: 50, total: " + total + " }))";
const DESC = 'What happened, to which account and who did it. Newest first. Ordinary sign-ins aren’t kept here.';
const ONLY = (who, admin) => "h('div', { className: 'onlywrap' }, h('div', { className: 'only' }, h('span', null, 'Only ', h('strong', null, " + T(who) + "), " + T(': what happened to their account and what they did with accounts, sign-in, and Google and RingCentral settings.' + (admin ? ' Not in this history: Claude settings, Telegram, Keeping records, and Google actions on checklists or dispatchers. Check those on their own pages.' : '')) + "), " + BTN('Show everyone') + "))";
const HISTORY = (on, events, foot, { person, admin, devices, search } = {}) => "h(U.Card, { title: 'Security history', description: " + T(DESC) + ", flush: true },\n    "
  + BAR(KINDS, on, ...(person ? [] : [FIND('Search by name', search)]), ...(on === 'all' || on === 'lock' ? [DEVICES(devices)] : []))
  + (person ? ",\n    " + ONLY(person, admin) : '') + ",\n    " + LOG(events) + ",\n    " + foot + ")";
const HISTORY_PAGE = shell('security', ['Admin', 'Security'], HEAD + ',\n  ' + LOCKS + ',\n  ' + TABS('h') + ',\n  ' + HISTORY('all', EVENTS, PAGES(1, 5, 214)));
const SAM = [
  ['Dec 23, 4:31 PM', ['Account secured', 'New password, signed out everywhere, Google unlinked, Telegram disconnected'], 'Jordan Vale', 'Sam Reed'],
  ['Dec 23, 2:10 PM', ['Made the emergency account'], 'Sam Reed', 'Morgan Ellis'],
  ['Dec 18, 9:47 AM', ['MC Google settings changed', 'Sign in with Google turned on'], 'bluebird.example.test', 'Sam Reed'],
  ['Dec 17, 1:15 PM', ['MC RingCentral account connected'], 'Bluebird Freight', 'Sam Reed'],
  ['Nov 4, 11:41 AM', ['Two-step verification set up'], 'Sam Reed', 'Sam Reed'],
  ['Nov 4, 11:04 AM', ['Role changed', 'From Dispatch manager to System administrator'], 'Sam Reed', 'Morgan Ellis'],
  ['Mar 3, 10:12 AM', ['Account created', 'Dispatch manager'], 'Sam Reed', 'Morgan Ellis']];
const PERSON_PAGE = shell('security', ['Admin', 'Security'], HEAD + ',\n  ' + LOCKS + ',\n  ' + TABS('h') + ',\n  ' + HISTORY('all', SAM, PAGES(1, 1, 7), { person: 'Sam Reed', admin: true, devices: true }));
// 3. Other states ----------------------------------------------------------------------------------------------------------------
const S = (title, body) => "h('div', null, h('h3', null, " + T(title) + "), " + body + ")";
const EMPTY = (icon, title, description, action) => "h(U.Card, null, h(U.EmptyState, { compact: true, icon: '" + icon + "', title: " + T(title) + (description ? ", description: " + T(description) : '') + (action ? ", action: " + BTN(action) : '') + " }))";
const WORDS = [
  [['Made the emergency account'], 'Sam Reed'], [['No longer the emergency account'], 'Sam Reed'],
  [['View-only access changed', 'Safety added, Dispatch removed'], 'Riley Stone'], [['View-only access changed', 'Files allowed for Safety'], 'Riley Stone'],
  [['Google sign-in refused', 'Google isn’t linked to this account'], 'Lee Carter'], [['Google sign-in refused', 'The account is turned off'], 'Robin Hayes'],
  [['Linking Google refused', 'They chose a Google account with a different email'], 'Dana Whitfield'],
  [['Google account unlinked', 'Their Google email changed'], 'Morgan Hart'], [['Google account unlinked', 'Their workspace email changed'], 'Riley Stone'],
  [['Google Workspace settings changed', 'Read-only checks turned off'], 'Main company'], [['Google Workspace settings changed', 'Dispatch group’s address changed'], 'Main company'],
  [['MC RingCentral checks changed', 'Read-only checks turned on'], 'Bluebird Freight'], [['MC Google account removed', '3 people’s Google links removed'], 'bluebird.example.test'],
  [['Email changed'], 'Riley Stone']];
const STATES = shell('security', ['Admin', 'Security', 'States'], "h(U.PageHeader, { title: 'Section 94: other states and words', meta: ['A design page'] }),\n  h('div', { className: 'states' },\n    " + [
  S('Rows that now say what changed', "h(U.Card, { flush: true }, h(U.Table, { caption: 'New words', columns: [{ key: 'e', label: 'What' }, { key: 'a', label: 'Account' }], rows: [" + WORDS.map(([e, a]) => "{ e: " + LINES(...e) + ", a: " + T(a) + " }").join(', ') + "] }))"),
  "h('div', { style: { display: 'grid', gridTemplateColumns: 'minmax(0,1fr)', minWidth: 0, gap: 'var(--space-6)', alignContent: 'start' } }, " + [
    S('Needs attention, with nobody in it', EMPTY('circle-check', 'Nobody needs attention', 'Nobody is locked out or has many wrong passwords, and everyone who must use two-step verification has set it up.')),
    S('People: nothing matches', EMPTY('search', 'No matching people', 'Try another name, email or role, or choose All.', 'Clear filters')),
    S('History: nothing matches', EMPTY('search', 'No events match', 'Try another name, or choose All.', 'Clear filters')),
    S('One person’s history: nothing matches', EMPTY('search', 'Nothing for Riley Stone here', 'Choose All to see every event about them.', 'Clear filters')),
    S('The history can’t be read', ALERT('danger', 'The history couldn’t be read', 'The locks above and People still work.', BTN('Try again'))),
    S('During a release: the API isn’t updated yet', ALERT('info', 'The workspace is being updated', 'The history will be here in a few minutes. Reload the page then.')),
    S('Secure account on an administrator: the new last line', P('Sam is an administrator. Afterwards, check what they changed: See history in their menu, the history of the checklists on IT tasks, and the Claude settings, Telegram and Keeping records pages.')),
    S('Your own menu', "h('div', { style: { minHeight: 120, display: 'flex', alignItems: 'flex-start' } }, " + OWN.replace("align: 'end'", "align: 'start', defaultOpen: true") + ")")].join(',\n      ') + ")"].join(',\n    ') + "),\n  " + S('An account that is off, under Inactive', "h(U.Card, { flush: true }, " + TABLE([['Robin Hayes', 'Dispatch manager', BADGE('neutral', 'Inactive'), TWO('neutral', 'Off'), LINKED, 'Dec 15, 5:02 PM']]) + ")"));
// 4. Phones ----------------------------------------------------------------------------------------------------------------------
const CARDS = rows => "h('ul', { className: 'cards' }, " + rows.map(([n, r, s, m, g, l, k]) => {
  const must = m.includes('Required'), notes = [...(s && s !== 'You' ? [s] : []), ...(must ? [BADGE('danger', 'Two-step required, not set up')] : [])];
  const two = m.includes('Authenticator') ? 'Authenticator · ' : m.includes('Email codes') ? 'Email codes · ' : '';
  return "h('li', null, h(U.Person, { name: " + T(n + (k === 'you' ? ' (you)' : '')) + ", secondary: '" + mail(n) + "' }), " + (k === 'you' ? OWN : DOTS(n)) + ", " + (notes.length ? "h('div', { className: 'full acts', style: { alignItems: 'center' } }, " + notes.join(', ') + "), " : '')
    + "h('p', { className: 'full small muted', style: { margin: 0 } }, " + T(r + ' · ' + two + (l === 'Never' ? 'never signed in' : 'last sign-in ' + l)) + "))";
}).join(',\n      ') + ")";
const PEOPLE_PHONE = shell('security', ['Security'], HEAD + ',\n  ' + LOCKS_PHONE + ',\n  ' + TABS('p') + ',\n  ' + MUST(PHONE(OPEN_NEEDS)) + ',\n  ' + "h(U.Card, { title: 'People', flush: true },\n    " + BAR(WHO, 'a', FIND('Search name or email'), ROLES, SORT()) + ",\n    " + CARDS(PEOPLE) + ")");
const LOG_CARDS = events => "h('ul', { className: 'cards' }, " + events.map(([w, e, a, b]) => "h('li', null, h('div', { className: 'full' }, " + LINES(...e) + "), h('p', { className: 'full p' }, " + T(a) + "), h('p', { className: 'full small muted', style: { margin: 0 } }, " + T(w + (b === '—' ? '' : ' · by ' + (b === a ? 'them' : b))) + "))").join(',\n      ') + ")";
const HISTORY_CARD = (events, foot, person) => "h(U.Card, { title: 'Security history', description: " + T(DESC) + ", flush: true },\n    " + BAR(KINDS, 'all', ...(person ? [] : [FIND('Search by name')]), DEVICES(!!person)) + (person ? ",\n    " + ONLY(person) : '') + ",\n    " + LOG_CARDS(events) + ",\n    " + foot + ")";
const HISTORY_PHONE = shell('security', ['Security'], HEAD + ',\n  ' + LOCKS_PHONE + ',\n  ' + TABS('h') + ',\n  ' + HISTORY_CARD(EVENTS, PAGES(1, 5, 214)));
const RILEY = [
  ['Dec 24, 8:30 AM', ['Signed in on a trusted device'], 'Riley Stone', 'Riley Stone'],
  ['Dec 23, 8:02 AM', ['Signed in on a trusted device'], 'Riley Stone', 'Riley Stone'],
  ['Dec 22, 11:04 AM', ['Role changed', 'From Team lead to Dispatch manager'], 'Riley Stone', 'Morgan Ellis'],
  ['Dec 21, 3:26 PM', ['View-only access changed', 'Safety added'], 'Riley Stone', 'Morgan Ellis'],
  ['Jun 8, 9:30 AM', ['Account created', 'Team lead'], 'Riley Stone', 'Morgan Ellis']];
const PERSON_PHONE = shell('security', ['Security'], HEAD + ',\n  ' + LOCKS_PHONE + ',\n  ' + TABS('h') + ',\n  ' + HISTORY_CARD(RILEY, PAGES(1, 1, 5), 'Riley Stone'));
module.exports = [
  page('SecurityFindHistoryScreen', 1366, 1500, 'Slice 1 · Security history: every event, 50 to a page, by kind and name; sign-ins on trusted devices only when ticked', HISTORY_PAGE),
  page('SecurityFindPersonScreen', 1366, 1200, 'Slice 1 · One person’s history, from See history; for an administrator it says what isn’t kept here', PERSON_PAGE),
  page('SecurityFindHistoryPhoneScreen', 390, 2400, 'Slice 1 · Phone: Security history as short rows', HISTORY_PHONE),
  page('SecurityFindPersonPhoneScreen', 390, 1900, 'Slice 1 · Phone: one person’s history, with their sign-ins on trusted devices', PERSON_PHONE),
  page('SecurityFindPeopleScreen', 1366, 1700, 'Slice 2 · People: 9 of the 38 active people drawn; who needs attention first; See history in the menu (slice 1)', PEOPLE_PAGE),
  page('SecurityFindNeedsScreen', 1366, 1100, 'Slice 2 · Needs attention: 4 of the 8 drawn; locked out, 10 or more wrong passwords, or two-step required and not set up', NEEDS_PAGE),
  page('SecurityFindPeoplePhoneScreen', 390, 2600, 'Slice 2 · Phone: People as short rows; trusted devices and Google are left to a computer', PEOPLE_PHONE),
  page('SecurityFindStatesScreen', 1366, 2000, 'Rows that now say what changed, empty and failed states, a release, and the new line in Secure account', STATES),
];
