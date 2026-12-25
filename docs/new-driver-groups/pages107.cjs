// Section 96 (drawn Dec 25, 2026, for approval; rules sheet docs/workflow/sheets/section-96-new-driver-groups.md): a new Telegram
// group named like a driver group waits for a person instead of turning on by itself. Fictional people only.
const base = require('./pages75.cjs')[0];
const G = 'New driver groups wait for a person';
const STYLE = base.style
  + '.over{position:fixed;inset:0;z-index:50;display:grid;grid-template-columns:minmax(0,1fr);place-items:center;padding:var(--space-6);background:rgb(0 0 0 / .45)}.over>.uo-overlay{background:transparent;padding:0;width:100%}'
  + '.gsub{display:block;font:400 13px/20px var(--font-sans);color:var(--muted-foreground)}.hint{display:flex;gap:6px;align-items:flex-start;font:400 13px/20px var(--font-sans)}.hint .uo-icon{width:16px;height:16px;margin-top:2px;flex:none;color:var(--warning)}'
  + '.wl{list-style:none;margin:0;padding:0}.wl li{display:grid;gap:var(--space-2);padding:var(--space-4);border-top:1px solid var(--border)}.wl b{font:600 14px/20px var(--font-sans);overflow-wrap:anywhere}.wl .uo-btn{width:100%;min-height:44px}'
  + '.more{display:flex;justify-content:space-between;align-items:center;gap:var(--space-3);padding:var(--space-3) var(--space-4);border-top:1px solid var(--border);font:400 14px/20px var(--font-sans)}'
  + '.foot{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:var(--space-2)}'
  + '.st{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:var(--space-6);align-items:start}.st>section{display:grid;gap:var(--space-3);align-content:start}.st h3{margin:0;font:600 14px/20px var(--font-sans)}'
  + '.tg2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:var(--space-6);align-items:start}.tg2>div{display:grid;gap:var(--space-3);align-content:start}';
// The menu count is 3 groups waiting and no reports.
const PRE = base.pre + `\nconst NAV = JSON.parse(JSON.stringify(INS_NAV)); for (const s of NAV) for (const i of s.items || []) if (i.key === 'inbox' || i.label === 'From Telegram') { if ('badge' in i) i.badge = 3; if ('count' in i) i.count = 3; }`;
const page = (name, width, height, subtitle, body) => ({ name, group: G, width, height, subtitle, body, style: STYLE, pre: PRE });
const T = text => `'${String(text).replace(/'/g, '’')}'`;
const crumbs = (...labels) => `[${labels.map(label => `{ label: ${T(label)} }`).join(', ')}]`;
const NOTE = (title, text) => `h('div', { className: 'stack-sm' }, h('h3', null, ${T(title)}), h('p', { className: 'small muted' }, ${T(text)}))`;
const BTN = (label, about, variant = 'outline') => `h(U.Button, { size: 'sm', variant: '${variant}'${about ? `, 'aria-label': ${T(`${label}: ${about}`)}` : ''} }, ${T(label)})`;
const SUB = text => `h('span', { className: 'gsub' }, ${T(text)})`;
const HINT = text => `h('span', { className: 'hint' }, h(U.Icon, { name: 'triangle-alert' }), h('span', null, ${T(text)}))`;
const SHELL = `h(Shell, { active: 'inbox', sections: NAV, user: INS, crumbs: ${crumbs('Insurance', 'From Telegram', 'Groups and keywords')} }`;
const HEAD = `h(U.PageHeader, { title: 'Groups and keywords', description: 'Where the bot looks for claim reports, whose group each one is, and the words that make a message a possible claim.' })`;

const WAITING = [
  { title: 'Truck 415 · Sam Stage (Stage Freight)', added: 'Bot added today, 9:12 AM', who: 'Sam Stage', truck: 'Truck 415 · Stage Freight', hints: [] },
  { title: 'Truck 77 · Alex Vale', added: 'Bot added yesterday, 6:40 PM', who: 'Alex Vale', truck: 'Truck 77 · no MC in the name', hints: ['No driver with this name in Safety'] },
  { title: 'Truck 61 · Kai Lund', added: 'Bot added Dec 23, 11:05 AM', who: 'Kai Lund', truck: 'Truck 61 · no MC in the name', hints: ['Truck 61 already has a group that is on'] },
];
const WHY = 'Their names look like driver groups. Nothing sent there is saved until you turn a group on.';
const CARD = `h(U.Card, { title: 'New groups waiting (3)', description: ${T(WHY)}, flush: true },
  h(U.Table, { caption: 'New groups waiting', columns: [{ key: 'g', label: 'Group' }, { key: 'd', label: 'Driver and truck, from the name' }, { key: 'h', label: 'What the workspace found' }, { key: 'x', label: 'Actions', srOnly: true, align: 'right' }], rows: [
    ${WAITING.map(w => `{ g: h('div', null, h('b', null, ${T(w.title)}), ${SUB(w.added)}), d: h('div', null, ${T(w.who)}, ${SUB(w.truck)}), h: ${w.hints.length ? w.hints.map(HINT).join(', ') : `h('span', { className: 'small muted' }, 'Driver found in Safety')`}, x: ${BTN('Check', w.title)} }`).join(', ')}] }))`;
const ON = `h(U.Badge, { tone: 'success', dot: true }, 'On')`, OFF = `h(U.Badge, { tone: 'neutral', dot: true }, 'Off')`, PINNED = `h(U.Badge, { tone: 'success', dot: true }, 'Pinned')`, DASH = `h('span', { className: 'muted' }, '—')`;
const COLS = `[{ key: 'g', label: 'Group' }, { key: 'd', label: 'Driver and truck' }, { key: 'r', label: 'Claim reports' }, { key: 'p', label: 'Pinned message' }, { key: 'x', label: 'Actions', srOnly: true, align: 'right' }]`;
const ROW = (title, sub, who, truck, on, pin, button) => `{ g: h('div', null, h('b', null, ${T(title)}), ${SUB(sub)}), d: h('div', null, ${T(who)}, ${truck ? SUB(truck) : 'null'}), r: ${on ? ON : OFF}, p: ${pin ? PINNED : DASH}, x: ${button || BTN('Edit', title)} }`;
const LIST = rows => `h(U.Card, { title: 'Groups the bot is in', description: 'One group per driver. Reports from a driver’s group start with that driver and truck. A group shows here once someone adds the bot.', flush: true },
  h(U.Table, { caption: 'Groups the bot is in', columns: ${COLS}, rows: [${rows.join(', ')}] }))`;
const SETTING = on => `h(U.Card, { title: 'New driver groups' }, h('div', { className: 'stack' },
  h(U.Checkbox, { checked: ${on}, label: 'Watch for new driver groups', description: 'A new group with a name like this waits for you to turn it on, and you get a Telegram message. Unticked: it stays off with the other groups, and nobody is told.' }),
  h(U.Input, { label: 'A driver group’s name looks like', value: 'Truck <number> · <driver>', hint: 'Use <number> for the truck and <driver> for the driver. An MC in brackets at the end sets the group’s MC when it’s on the list.' })))`;

// 1. The page
const PAGE = `${SHELL},
  ${HEAD},
  h('div', { className: 'stack' },
    ${CARD},
    ${LIST([ROW('Truck 112 · Lee Marsh', '8 reports', 'Lee Marsh', 'Truck 112 · Stage Freight', 1, 1), ROW('Truck 61 · Kai Lund (old)', '7 reports', 'Kai Lund', 'Truck 61 · Stage Freight', 1, 1), ROW('Weekend chat', 'No reports', 'Not a driver’s group', '', 0, 0)])},
    ${SETTING(true)}, h(U.Card, { title: 'Pinned message' }, h('p', { className: 'small muted' }, 'As today: posted and pinned once a group is turned on.'))))`;

// 2. The window: today's group window, filled in from the name
const DIALOG = (size, hint) => `h(U.Dialog, { title: 'Truck 77 · Alex Vale', size: '${size}', description: 'Turn this group on for claims?', cancelLabel: 'Cancel', actions: [h(U.Button, { key: 'l', variant: 'outline' }, 'Leave off'), h(U.Button, { key: 't' }, 'Turn on')] },
  h('div', { className: 'stack' },
    h(U.Alert, { tone: 'warning', title: ${T(hint)} }, h('p', null, 'Anyone on Telegram can add the bot to a group and give it a driver’s name. If you don’t know this group, ask the driver’s dispatcher first.')),
    h(U.RadioGroup, { label: 'This group is for', value: 'd', options: [{ value: 'd', label: 'One driver' }, { value: 'o', label: 'Something else', description: 'A team or office group: reports from it name no driver.' }] }),
    h(U.Input, { label: 'Driver', value: 'Alex Vale', hint: 'From the group’s name. Not linked to Safety yet.' }),
    h(U.Button, { variant: 'link', size: 'sm' }, 'Choose from Safety’s drivers instead'),
    h(U.Input, { label: 'Truck number', value: '77', hint: 'From the group’s name.' }),
    h(U.Select, { label: 'MC (optional)', value: 'Not set', options: ['Not set', 'Stage Freight'] }),
    h('p', { className: 'small muted' }, 'Turn on: the bot posts its how-to there and saves claims sent from then on. Leave off: nothing changes in the group, and you can turn it on later with Edit.')))`;
const WINDOW = `h('div', { className: 'dlgbg' }, ${DIALOG('md', 'No driver with this name in Safety')})`;

// 3. From Telegram: the line that brings them here
const INBOX = `h(Shell, { active: 'inbox', sections: NAV, user: INS, crumbs: ${crumbs('Insurance', 'From Telegram')} },
  h(U.PageHeader, { title: 'From Telegram', description: 'Reports from truck and team groups. The bot reads the groups turned on for claims; anything that isn’t a report is never kept.', actions: [h(U.Button, { key: 'c', variant: 'outline' }, 'Check now'), h(U.Button, { key: 'g', variant: 'outline' }, 'Groups and keywords')] }),
  h('div', { className: 'stack' },
    h(U.Alert, { tone: 'info', title: '3 new driver groups are waiting', actions: h(U.Button, { size: 'sm', variant: 'outline' }, 'Open them') }, h('p', null, 'Claims sent there aren’t saved until you turn the group on.')),
    h(U.EmptyState, { title: 'No reports waiting', description: 'Drivers and dispatchers send /claim or #claim in their group, or reply /claim to a message.' }),
    ${NOTE('The menu count', 'From Telegram in the menu counts reports waiting and groups waiting together, so 0 reports and 3 groups shows 3. The Waiting tab here still counts reports only.')}))`;

// 4. Telegram
const MSG = (from, lines, time, button) => `h('div', null, h('div', { className: 'uo-tg__msg' }, h('p', { className: 'uo-tg__from' }, ${T(from)}), ${lines.map(l => `h('p', { className: 'tgl' }, ${T(l)})`).join(', ')}, h('p', { className: 'uo-tg__time' }, '${time}')), ${button ? `h('div', { className: 'tgkb' }, h('span', { className: 'wide' }, ${T(button)}))` : 'null'})`;
const CHAT = (title, meta, messages) => `h('div', { className: 'uo-tg tgw' }, h('div', { className: 'uo-tg__head' }, h('span', { className: 'uo-tg__avatar' }, h(U.Icon, { name: 'truck' })), h('div', null, h('p', { className: 'uo-tg__chat' }, ${T(title)}), h('p', { className: 'uo-tg__meta' }, ${T(meta)}))), h('div', { className: 'uo-tg__body' }, ${messages.join(', ')}))`;
const SYS = text => `h('p', { className: 'tgsys' }, ${T(text)})`;
const ANSWER = ['This group isn’t turned on for claims yet, so nothing was saved. Ask your dispatcher to tell the claims manager, then send it again.', 'Эта группа ещё не включена для страховых случаев, поэтому ничего не сохранено. Попросите диспетчера сообщить менеджеру по страховым случаям, затем отправьте ещё раз.'];
const TELEGRAM = `h('div', { className: 'tg2', style: { padding: 24 } },
  h('div', null, ${CHAT('Truck 415 · Sam Stage', 'Telegram group · preview', [SYS('Lee Marsh added UGEM Workspace'), MSG('Sam Stage', ['Pallet is crushed on the left side'], '9:20 AM'), MSG('Sam Stage', ['/claim pallet crushed at the receiver'], '9:21 AM'), MSG('UGEM Workspace', ANSWER, '9:21 AM'), SYS('The claims manager turns the group on'), MSG('UGEM Workspace', ['📸 Damage, accident or a claim?', 'Write /claim and what happened, with the photos in the same message.'], '9:34 AM'), SYS('UGEM Workspace pinned a message')])},
    ${NOTE('In the group', 'While it waits the bot says nothing and saves nothing. Only /claim and #claim get an answer. The pinned how-to is the sign that the group is on. The Russian is to be checked by someone who writes it.')}),
  h('div', null, ${CHAT('UGEM Workspace', 'To the claims manager, or the GM while there is none', [MSG('UGEM Workspace', ['New driver groups are waiting', '2 Telegram groups with a driver’s name are waiting to be turned on for claims. Claims sent there aren’t saved until then.'], '9:12 AM', 'Open Groups and keywords')])},
    ${NOTE('To the claims manager', 'The first message goes at once. After that at most one an hour, and only when another group was added since. It never repeats a group’s name, because a stranger can choose it.')}))`;

// 5. Every other case
const STATES = `h('div', { className: 'st', style: { padding: 24 } },
  h('section', null, h('h3', null, 'Groups that turned themselves on before this change'), h(U.Alert, { tone: 'warning', title: '1 group turned itself on and nobody checked it' }, h('p', null, 'Press Confirm to check the driver and truck. If you don’t know the group, untick Take claim reports in this group in that window.')),
    h(U.Table, { caption: 'On, not confirmed', columns: ${COLS}, rows: [${ROW('Truck 88 · Robin Cole', '2 reports', 'Robin Cole', 'Truck 88 · from the group name, not confirmed', 1, 1, BTN('Confirm', 'Truck 88 · Robin Cole'))}] })),
  h('section', null, h('h3', null, 'It looks like a group the bot left (section 65)'), h(U.Card, { title: 'New groups waiting (1)', description: ${T(WHY)}, flush: true }, h('ul', { className: 'wl' }, h('li', null, h('b', null, 'Truck 61 · Kai Lund'), ${SUB('Looks like the earlier group · left Dec 8')}, h('div', { className: 'row-actions' }, ${BTN('Continue it', 'Truck 61 · Kai Lund')}, ${BTN('Not the same', 'Truck 61 · Kai Lund', 'ghost')}, ${BTN('Check', 'Truck 61 · Kai Lund')})))),
    h('p', { className: 'small muted' }, 'Continue it takes over the earlier group’s settings and ends the wait. After Not the same it still waits for Check.')),
  h('section', null, h('h3', null, 'More than 10 waiting'), h(U.Card, { title: 'New groups waiting (14)', flush: true }, h('div', { className: 'more' }, h('span', null, '10 of 14, newest first'), ${BTN('Show all', '', 'ghost')}))),
  h('section', null, h('h3', null, 'Someone else changed it meanwhile'), h(U.Alert, { tone: 'danger', title: 'This group changed since you opened it' }, h('p', null, 'Reload the page and try again.')), h('p', { className: 'small muted' }, 'The bot was removed meanwhile: “The bot isn’t in this group any more. Reload the page.”')),
  h('section', null, h('h3', null, 'After Turn on, and after Leave off'), h(U.Alert, { tone: 'success', title: 'Turned on for claims' }, h('p', null, 'The bot posts its how-to there now.')), h(U.Alert, { tone: 'neutral', title: 'Left off' }, h('p', null, 'It’s in the list below. Edit turns it on.')), h('p', { className: 'small muted' }, 'Short messages at the bottom of the page. The focus goes to the next group’s Check, or to the list’s heading after the last one.')),
  h('section', null, h('h3', null, 'Watching is off'), ${SETTING(false)}))`;

// 6 and 7. Phones
const PHONE = `h(Shell, { active: 'inbox', sections: NAV, user: INS, crumbs: ${crumbs('From Telegram', 'Groups and keywords')} },
  h(U.PageHeader, { title: 'Groups and keywords' }),
  h(U.Card, { title: 'New groups waiting (3)', description: ${T(WHY)}, flush: true }, h('ul', { className: 'wl' },
    ${WAITING.map(w => `h('li', null, h('b', null, ${T(w.title)}), ${SUB(`${w.who} · ${w.truck}`)}, ${SUB(w.added)}, ${w.hints.length ? w.hints.map(HINT).join(', ') : SUB('Driver found in Safety')}, ${BTN('Check', w.title)})`).join(', ')})))`;
const PHONE_WINDOW = `h('div', { className: 'dlgbg' }, ${DIALOG('md', 'No driver with this name in Safety')})`;

module.exports = [
  page('NewGroupWaitingScreen', 1440, 1240, 'Groups and keywords: new driver groups wait in the first card until someone turns them on', PAGE),
  page('NewGroupCheckScreen', 1440, 900, 'Check opens the group’s window, filled in from its name: Turn on or Leave off', WINDOW),
  page('NewGroupInboxScreen', 1440, 700, 'From Telegram says new groups are waiting, and the menu counts them', INBOX),
  page('NewGroupTelegramScreen', 1200, 900, 'What the bot says in a group that waits, and to the claims manager', TELEGRAM),
  page('NewGroupStatesScreen', 1440, 940, 'Every other case: groups already on, a returning group, a long list, a stale window, watching off', STATES),
  page('NewGroupWaitingPhoneScreen', 390, 1000, 'New groups waiting on a phone', PHONE),
  page('NewGroupCheckPhoneScreen', 390, 1160, 'The group’s window on a phone', PHONE_WINDOW),
];
