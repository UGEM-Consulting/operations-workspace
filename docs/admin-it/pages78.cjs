// Section 69 (drawn Dec 9, 2026, for approval): IT help requests from Telegram. Asked for by the user on Dec 9: add the bot to
// groups so anyone who needs help can open a ticket. The bot keeps only messages addressed to it (/help, a reply to its ticket
// message, the buttons); every other message in the group is never read or kept. Fictional people only.
const tg = require('./pages62.cjs')[0], adm = require('./pages76.cjs')[0];
const PRE = adm.pre;
const STYLE = tg.style + adm.style;
const G = 'IT help requests from Telegram';
const page = (name, width, height, subtitle, body) => ({ name, group: G, width, height, subtitle, body, style: STYLE, pre: PRE });
const crumbs = (...labels) => `[${labels.map(label => `{ label: '${label}' }`).join(', ')}]`;
const esc = text => text.replace(/'/g, '’');
const BOT = 'UGEM Workspace';
const TXT = text => `h('p', { className: 'tgl' }, '${esc(text)}')`;
const BOLD = (bold, rest) => `h('p', { className: 'tgl' }, h('b', null, '${esc(bold)}'), '${esc(rest || '')}')`;
const LIST = items => `h('ul', { className: 'tgli' }, ${items.map(i => `h('li', null, '${esc(i)}')`).join(', ')})`;
const FOOT = text => `h('p', { className: 'tgfoot' }, '${esc(text)}')`;
const QUOTE = (who, text) => `h('div', { className: 'tgq' }, h('b', null, '${esc(who)}'), h('div', null, '${esc(text)}'))`;
const PH = `h('div', { className: 'tgph' }, h(U.Icon, { name: 'image' }))`;
const PH2 = `h('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4, maxWidth: 220 } }, ${PH}, ${PH})`;
const KB = buttons => `h('div', { className: 'tgkb' }, ${buttons.map(([label, wide, pressed]) => `h('span', { className: '${[wide && 'wide', pressed && 'pressed'].filter(Boolean).join(' ')}' }, '${esc(label)}')`).join(', ')})`;
const MSG = (from, parts, time, { buttons, edited } = {}) => `h('div', null, h('div', { className: 'uo-tg__msg' }, h('p', { className: 'uo-tg__from' }, '${esc(from)}'), ${parts}, h('p', { className: 'uo-tg__time' }, ${edited ? `h('span', { className: 'tgedit' }, 'edited '), ` : ''}'${time}')),
  ${buttons ? KB(buttons) : 'null'})`;
const CHAT = (title, messages, pinned) => `h('div', { className: 'uo-tg tgw' }, h('div', { className: 'uo-tg__head' }, h('span', { className: 'uo-tg__avatar' }, h(U.Icon, { name: 'truck' })), h('div', null, h('p', { className: 'uo-tg__chat' }, '${esc(title)}'), h('p', { className: 'uo-tg__meta' }, 'Telegram group · preview'))),
  ${pinned ? `h('div', { className: 'tgpin' }, h('span', { 'aria-hidden': true }, '📌'), h('div', null, h('b', null, 'Pinned message'), h('span', null, '${esc(pinned)}'))), ` : ''}h('div', { className: 'uo-tg__body' }, ${messages.join(', ')}))`;
const SYS = text => `h('p', { className: 'tgsys' }, '${esc(text)}')`;
const NOTE = (title, text, extra) => `h('div', { className: 'stack-sm' }, h('h3', null, '${esc(title)}'), h('p', { className: 'small muted' }, '${esc(text)}')${extra ? ', ' + extra : ''})`;
const BULLETS = items => `h('ul', { className: 'bullets small muted' }, ${items.map(i => `h('li', null, '${esc(i)}')`).join(', ')})`;
const EACH = (chat, note) => `h('div', { className: 'each' }, ${chat}, ${note})`;
const SCREEN = rows => `h('div', { className: 'stack', style: { padding: 24 } }, ${rows.join(', ')})`;
const shell = (active, crumb, body) => `h(Shell, { active: '${active}', sections: ADM_NAV, user: BEKA, crumbs: ${crumb} },
  ${body})`;
const BADGE = (tone, label) => `h(U.Badge, { tone: '${tone}', dot: true }, '${esc(label)}')`;
const BTN = (label, variant = 'outline', icon) => `h(U.Button, { size: 'sm', variant: '${variant}'${icon ? `, icon: '${icon}'` : ''} }, '${esc(label)}')`;
const DECIDE = (title, text) => `h('div', { className: 'decide stack-sm' }, h('div', { className: 'row' }, ${BADGE('warning', 'Needs your decision')}, h('b', null, '${esc(title)}')), h('p', { className: 'small', style: { margin: 0 } }, '${esc(text)}'))`;
const KINDS = [['📧 Email'], ['☎️ RingCentral'], ['🚚 Load board'], ['💻 Computer or phone'], ['🔑 Sign-in or password'], ['Something else']];

// 1. Asking in a group -------------------------------------------------------------------------------------------------------
const ASK = SCREEN([
  EACH(CHAT('Blue team', [
    MSG('Riley Santos', TXT('/help RingCentral app won’t sign me in since this morning, says account locked'), '9:14'),
    MSG(BOT, `${QUOTE('Riley Santos', '/help RingCentral app won’t sign me in…')}, ${BOLD('Ticket H-0012 opened. ', 'What is it about?')}`, '9:14', { buttons: KINDS.map(([l], i) => [l, false, i === 1]) })]),
    NOTE('1. Anyone in a group with help turned on writes /help', 'With what’s wrong on the same line, or /help alone and the bot asks. The bot answers with a ticket number and a choice of what it’s about; one tap sets it. Only /help, replies to the bot’s ticket message and the buttons are read; everything else said in the group is never read or kept.')),
  EACH(CHAT('Blue team', [
    MSG(BOT, `${QUOTE('Riley Santos', '/help RingCentral app won’t sign me in…')}, ${BOLD('H-0012 · ☎️ RingCentral')}, ${TXT('Reply to this message to add a screenshot or more details.')}, ${FOOT('Waiting for IT')}`, '9:14', { edited: true }),
    MSG('Riley Santos', `${PH}, ${TXT('this is the error')}`, '9:15'),
    MSG(BOT, `${FOOT('👍 Added to H-0012')}`, '9:15')]),
    NOTE('2. Adding to the ticket', 'A reply to the bot’s ticket message (text, screenshot or a PDF) is added to the ticket. The last line says where it is: Waiting for IT, IT is working on it, Waiting for you, Done.')),
]);

// 2. IT answers; the group sees it --------------------------------------------------------------------------------------------
const REPLY = SCREEN([
  EACH(CHAT('Blue team', [
    MSG(BOT, `${BOLD('H-0012 · IT is working on it')}, ${TXT('IT: I unlocked your RingCentral user. Sign out of the app, then sign in again. Did that fix it?')}`, '9:31', { buttons: [['✅ Fixed'], ['Still broken']] }),
    MSG('Riley Santos', TXT('fixed, thanks!'), '9:33'),
    MSG(BOT, `${BOLD('H-0012 · Done ✅')}, ${FOOT('Closed by Riley Santos. Reply here within 3 days to open it again.')}`, '9:33')]),
    NOTE('3. IT’s answer goes to the same place', 'What IT types on the ticket page as Reply in Telegram is posted by the bot, as a reply to the ticket, in the group or private chat it came from. Internal notes never go to Telegram. The person can tap Fixed (the ticket is done) or Still broken (back to IT).')),
  EACH(CHAT('UGEM Workspace (private)', [
    MSG('Riley Santos', TXT('/help'), '18:02'),
    MSG(BOT, `${BOLD('What do you need help with?')}, ${TXT('Choose one, then write what’s wrong. You can add a screenshot.')}`, '18:02', { buttons: KINDS.map(([l]) => [l]) })]),
    NOTE('4. Private chat with the bot', 'Anyone can also write to the bot directly, for something they’d rather not say in the group (a password reset, a lost phone). The ticket and IT’s answers stay in that private chat.')),
]);

// 3. IT's list -------------------------------------------------------------------------------------------------------------
const ROW = (id, who, from, kind, status, due) => `{ t: '${id}', p: h(U.Person, { name: '${esc(who)}', secondary: '${esc(from)}' }), k: '${esc(kind)}', s: ${status}, d: ${due} }`;
const HELP_LIST = shell('it', crumbs('IT', 'Help requests'), `h(U.PageHeader, { title: 'Help requests', description: 'Tickets people opened with /help in Telegram. Answer here; the bot posts your reply where they asked.' }),
  h('div', { className: 'tiles4' },
    h(U.StatCard, { label: 'Waiting for IT', value: 3, hint: 'Oldest 2 hours', tone: 'warning', href: '#' }),
    h(U.StatCard, { label: 'Overdue', value: 1, hint: 'Past 4 business hours', tone: 'danger', href: '#' }),
    h(U.StatCard, { label: 'Waiting for them', value: 2, tone: 'info', href: '#' }),
    h(U.StatCard, { label: 'Done this week', value: 14, hint: 'Median 38 minutes', tone: 'success' })),
  h(U.Card, { flush: true },
    h(U.FilterBar, { statuses: [{ key: 'o', label: 'Open', count: 5 }, { key: 'w', label: 'Waiting for IT', count: 3 }, { key: 'y', label: 'Waiting for them', count: 2 }, { key: 'd', label: 'Done', count: 52 }], status: 'o', searchLabel: 'Search ticket, person or group', query: '' }),
    h(U.Table, { caption: 'Open help requests', columns: [{ key: 't', label: 'Ticket' }, { key: 'p', label: 'Who' }, { key: 'k', label: 'About' }, { key: 's', label: 'Status' }, { key: 'd', label: 'Due' }],
      rows: [${[
        ROW('H-0009', 'Casey Morgan', 'Private chat · Dispatch manager', 'Email', BADGE('warning', 'Waiting for IT'), BADGE('danger', 'Overdue 1 hour')),
        ROW('H-0012', 'Riley Santos', 'Blue team · Dispatcher', 'RingCentral', BADGE('info', 'IT is working on it'), `h('span', null, 'Today 1:14 PM')`),
        ROW('H-0013', 'Unknown Telegram user @jw_truck', 'Truck 412 · not matched', 'Load board', BADGE('warning', 'Waiting for IT'), `h('span', null, 'Today 2:40 PM')`),
        ROW('H-0011', 'Avery Quinn', 'Dispatch managers · GM', 'Computer or phone', BADGE('neutral', 'Waiting for them'), `h('span', null, '—')`)].join(', ')}] })),
  ${NOTE('Who asked', 'The sender is matched to a person here: a staff member who connected Telegram, or a dispatcher whose Telegram username is recorded. Someone not matched shows as the Telegram user, and IT can link them to a person once.')},
  ${NOTE('In IT tasks too', 'Open help requests also show in IT tasks (a Help view), the sidebar count and the Admin and IT home (section 67), with their due time.')}`);

// 4. One ticket ------------------------------------------------------------------------------------------------------------
const TICKET = shell('it', crumbs('IT', 'Help requests', 'H-0012'), `h(U.PageHeader, { title: 'H-0012 · RingCentral app won’t sign in', badge: ${BADGE('info', 'IT is working on it')},
    actions: [h(U.Button, { key: 'd', icon: 'circle-check' }, 'Mark done'), h(U.DropdownMenu, { key: 'm', triggerIcon: 'ellipsis', label: 'More actions', align: 'end', items: [{ label: 'Change what it’s about', icon: 'pen-line' }, { label: 'Make it an IT task (setup, account, seat)', icon: 'monitor' }, { separator: true }, { label: 'Close as not IT’s', icon: 'circle-x' }] })] }),
  h('div', { className: 'two' },
    h('div', { className: 'stack' },
      h(U.Card, { title: 'Conversation', description: 'Everything that went through the bot for this ticket.' },
        h(U.Timeline, { items: [
          { title: 'Riley Santos in Blue team', body: '/help RingCentral app won’t sign me in since this morning, says account locked', time: '9:14 AM' },
          { title: 'Riley Santos', body: 'Screenshot · “this is the error”', time: '9:15 AM' },
          { title: 'Morgan Ellis · internal note', body: 'User locked after 5 wrong passwords in RingCentral admin.', time: '9:29 AM' },
          { title: 'Morgan Ellis · sent to Blue team', body: 'I unlocked your RingCentral user. Sign out of the app, then sign in again. Did that fix it?', time: '9:31 AM' }] })),
      h(U.Card, { title: 'Reply' },
        h('div', { className: 'stack' }, h(U.Textarea, { label: 'Message', rows: 3, value: '' }),
          h(U.RadioGroup, { label: 'Where', value: 'tg', options: [{ value: 'tg', label: 'Reply in Telegram (Blue team)', description: 'Everyone in the group sees it. Never put passwords here.' }, { value: 'note', label: 'Internal note', description: 'Only IT and administrators see it.' }] }),
          h('div', { className: 'row' }, h(U.Button, { icon: 'send' }, 'Send'), h(U.Button, { variant: 'outline' }, 'Send and wait for them'))))),
    h('div', { className: 'stack' },
      h(U.Card, { title: 'Who' }, h(U.Person, { name: 'Riley Santos', secondary: 'Dispatcher · Blue team · Northwind Freight' }), h(U.Button, { size: 'sm', variant: 'ghost', iconRight: 'arrow-right' }, 'Open their page')),
      h(U.Card, { title: 'Ticket' }, h(U.DescriptionList, { layout: 'rows', items: [{ label: 'Asked', value: 'Today 9:14 AM in Blue team' }, { label: 'About', value: 'RingCentral' }, { label: 'Due', value: 'Today 1:14 PM (4 business hours)' }, { label: 'Screenshots', value: '1' }] })))),
  ${NOTE('Passwords', 'A password or code never goes in a Telegram reply: the page warns when a reply looks like one and offers to send it in a private chat instead, or for IT to share it by phone.')}`);
const TICKET_PHONE = shell('it', crumbs('Help requests'), `h(U.PageHeader, { title: 'H-0012', badge: ${BADGE('info', 'Working on it')} }),
  h(U.Card, { title: 'Riley Santos · Blue team' }, h('p', { className: 'small', style: { margin: 0 } }, 'RingCentral app won’t sign me in since this morning, says account locked')),
  h(U.Textarea, { label: 'Reply in Telegram', rows: 3, value: '' }), h(U.Button, { icon: 'send' }, 'Send')`);

// 5. Turning it on per group -------------------------------------------------------------------------------------------------
const GROUPS = shell('telegram', crumbs('Admin', 'Telegram', 'Help requests'), `h(U.PageHeader, { title: 'Help requests in Telegram', description: 'Which groups may open IT tickets with /help, and how fast IT answers.' }),
  h(U.Card, { title: 'Groups', description: 'Groups the bot is in. Turn help on where people should be able to ask.', flush: true },
    h(U.Table, { caption: 'Groups and help requests', columns: [{ key: 'g', label: 'Group' }, { key: 'k', label: 'Kind' }, { key: 'o', label: '/help', align: 'right' }],
      rows: [
        { g: 'Blue team', k: 'Team group', o: h(U.Switch, { label: 'Help in Blue team', hideLabel: true, checked: true }) },
        { g: 'Dispatch managers', k: 'Department group', o: h(U.Switch, { label: 'Help in Dispatch managers', hideLabel: true, checked: true }) },
        { g: 'Truck 412 · Arman Seitov', k: 'Driver’s claims group', o: h(U.Switch, { label: 'Help in Truck 412', hideLabel: true, checked: false }) },
        { g: 'UGEM IT', k: 'IT’s group', o: h(U.Badge, { tone: 'neutral' }, 'Alerts only') }] })),
  h('div', { className: 'half' },
    h(U.Card, { title: 'Answer within' }, h(U.Select, { label: 'Target', value: '4', options: [{ value: '1', label: '1 business hour' }, { value: '4', label: '4 business hours' }, { value: '8', label: '1 business day' }] }), h('p', { className: 'small muted' }, 'Business hours: Monday to Friday, 8 AM to 6 PM Eastern.')),
    h(U.Card, { title: 'Alerts' }, h(U.DescriptionList, { layout: 'rows', items: [{ label: 'New ticket', value: 'IT people and IT’s group (IT_HELP_WAITING)' }, { label: 'Overdue', value: 'In the morning overdue count' }, { label: 'Private chat', value: 'Always on' }] }))),
  ${DECIDE('Which groups, and drivers?', 'Suggested: team and department groups on, drivers’ claims groups off (drivers’ IT questions usually go to their dispatcher). Drivers could use it later for the driver app or ELD; IT here is for staff.')}`);

module.exports = [
  page('TgHelpAskScreen', 1440, 1000, 'In a group: /help opens ticket H-0012, one tap says what it’s about, a reply adds a screenshot', ASK),
  page('TgHelpReplyScreen', 1440, 1000, 'IT’s answer appears in the same chat; Fixed or Still broken; asking in a private chat', REPLY),
  page('HelpRequestsScreen', 1440, 1050, 'IT’s list of help requests, waiting for IT first, with due times', HELP_LIST),
  page('HelpTicketScreen', 1440, 1150, 'One ticket: the conversation, a reply to Telegram or an internal note, who asked', TICKET),
  page('HelpTicketPhoneScreen', 390, 750, 'Answering a ticket from a phone', TICKET_PHONE),
  page('HelpGroupsSettingsScreen', 1440, 1000, 'Admin › Telegram: turn /help on per group, the answer target and alerts', GROUPS),
];
