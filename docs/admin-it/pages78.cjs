// Section 69 (drawn Dec 9, 2026, revised after review the same day, for approval): IT help requests from Telegram.
// Asked for by the user on Dec 9. The bot keeps only messages addressed to it (/it, a reply to its question or ticket
// message, the buttons); everything else the bot receives is dropped before anything is saved. Fictional people only.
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


// 1. Asking in a group ---------------------------------------------------------------------------------------------------------
const ASK = SCREEN([
  EACH(CHAT('Dispatch managers', [
    MSG('Casey Morgan', TXT('/it DAT won’t load since this morning, “session expired”'), '9:14'),
    MSG(BOT, `${QUOTE('Casey Morgan', '/it DAT won’t load since this morning…')}, ${BOLD('Ticket H-0012 opened. ', 'What is it about?')}`, '9:14', { buttons: KINDS.map(([l], i) => [l, false, i === 2]) })]),
    NOTE('1. /it with what’s wrong', 'In a group with help turned on, /it and the problem on one line opens a ticket (the command name is your decision: /it or /ticket; /help is suggested by Telegram in every chat and reaches every bot). Where other bots are in the group, only /it@ugem_workspace_bot counts, as /claim@name does. One tap says what it’s about.')),
  EACH(CHAT('Dispatch managers', [
    MSG('Avery Quinn', TXT('/it'), '10:02'),
    MSG(BOT, `${BOLD('What’s wrong? ', 'Reply to this message with what happened and a screenshot if you have one.')}`, '10:02'),
    MSG('Avery Quinn', `${QUOTE('UGEM Workspace', 'What’s wrong? Reply to this message…')}, ${TXT('laptop won’t connect to the office wifi')}`, '10:03'),
    MSG(BOT, `${BOLD('Ticket H-0013 opened. ', 'What is it about?')}`, '10:03', { buttons: KINDS.map(([l]) => [l]) })]),
    NOTE('2. /it on its own', 'The bot’s question opens a reply box in their app (Telegram’s reply prompt), and says Reply to this message, so the answer is a reply the bot reads. A message that isn’t a reply is never read.')),
  EACH(CHAT('Dispatch managers', [
    MSG('Casey Morgan', TXT('/it still locked, my password is Summer2026! if that helps'), '11:40'),
    MSG(BOT, `${BOLD('Don’t send passwords in Telegram. ', 'I deleted your message. H-0014 is open; change that password now. IT will call you.')}`, '11:40')]),
    NOTE('3. A password or SSN in a message', 'Everything people send is checked with the same password-or-code and SSN checks used elsewhere. When one is found, a clear password (password, пароль or сыр сөз next to one) is deleted from the group; weaker words like code or код only hide it on the ticket. The text is never stored, only a note that it was hidden. Where the bot can’t delete, it never points at the message in the group: it tells the sender privately if they started a chat with it, and tells IT on the ticket. IT never asks for one in Telegram.')),
]);

// 2. Answers: privately in team groups, in the chat elsewhere -------------------------------------------------------------------
const REPLY = SCREEN([
  EACH(CHAT('Blue team', [
    MSG('Riley Santos', TXT('/it RingCentral app says account locked'), '9:20'),
    MSG(BOT, `${BOLD('H-0015 opened. ', 'IT will answer you privately.')}, ${FOOT('Waiting for IT')}`, '9:20', { buttons: [['Open a private chat with the bot', true]] }),
    MSG(BOT, `${BOLD('H-0015 · Done ✅')}`, '9:41', { edited: true })]),
    NOTE('4. Team groups: the answer goes privately (your decision)', 'Team groups get only announcements today, and everyone there (drivers too) would see IT’s answers. Suggested: in a team group the bot posts only the ticket number and its status; IT’s answers go to the person in a private chat. The bot can only write to someone who started a chat with it, so the message has Open a private chat with the bot: a one-time start link stored only as a hash, like the Telegram connect links, that works only for the asker’s Telegram account (anyone else who presses it is told it isn’t theirs). Until they press it the answer waits on the ticket. Department groups (Dispatch managers, Safety) keep answers in the group.')),
  EACH(CHAT('UGEM Workspace (private)', [
    MSG(BOT, `${BOLD('H-0015 · IT')}, ${TXT('I unlocked your RingCentral user. Sign out of the app and sign in again. Did that fix it?')}`, '9:31', { buttons: [['✅ Fixed'], ['Still broken']] }),
    MSG('Riley Santos', TXT('yes works'), '9:33'),
    MSG(BOT, `${FOOT('Thanks. H-0015 is done. Reply here within 3 business days if it comes back.')}`, '9:41')]),
    NOTE('5. Fixed, Still broken, and quiet tickets', 'Only the person who asked and IT can press Fixed or Still broken, or reopen; anyone else gets a short notice and nothing changes. Answers are signed “IT”, not the IT person’s name. A ticket Waiting for you with no answer for 3 business days closes by itself, and the bot says so.')),
  EACH(CHAT('UGEM Workspace (private)', [
    MSG('jw_truck', TXT('/it hi need help with my eld'), '18:02'),
    MSG(BOT, TXT('This help desk is for UGEM staff. Please ask your dispatcher or manager.'), '18:02')]),
    NOTE('6. Private chats: people the workspace knows (your decision)', 'Suggested: a private /it opens a ticket only for a staff member who connected Telegram in Account security, or a dispatcher whose Telegram account IT linked. Anyone else is told to ask their manager and nothing is kept. At most 5 tickets per person per hour.')),
]);

// 2b. Russian and Kyrgyz: understood, answered in English -------------------------------------------------------------------
const LANGS = SCREEN([
  EACH(CHAT('Dispatch managers', [
    MSG('Casey Morgan', TXT('/it не могу зайти в почту, пишет неверный пароль'), '9:14'),
    MSG(BOT, `${QUOTE('Casey Morgan', '/it не могу зайти в почту…')}, ${BOLD('Ticket H-0016 opened. ', 'What is it about?')}`, '9:14', { buttons: KINDS.map(([l], i) => [l, false, i === 4]) })]),
    NOTE('1. Russian: understood, answered in English', 'People may write in English, Russian or Kyrgyz, in Cyrillic or Latin letters. The bot reads the words itself (no Claude): “почта” and “пароль” suggest Sign-in or password, so that button is marked; the person still taps to confirm. The bot, its buttons and IT’s answers are always in English, the language dispatchers work in.')),
  EACH(CHAT('Blue team', [
    MSG('Aibek Toktogulov', TXT('/it RingCentral иштебей жатат, кирүү мүмкүн эмес'), '10:05'),
    MSG(BOT, `${BOLD('H-0017 opened. ', 'IT will answer you privately.')}, ${FOOT('Waiting for IT')}`, '10:05', { buttons: [['Open a private chat with the bot', true]] })]),
    NOTE('2. Kyrgyz the same way', 'Kyrgyz words (иштебей, кирүү, сыр сөз) are on the same word lists, and “RingCentral” names the topic directly. The password and code check knows the words in all three languages: пароль, код, сыр сөз, сырсөз.')),
]);

// 3. IT's list ----------------------------------------------------------------------------------------------------------------
const ROW = (id, who, from, kind, status, due) => `{ t: '${id}', p: h(U.Person, { name: '${esc(who)}', secondary: '${esc(from)}' }), k: '${esc(kind)}', s: ${status}, d: ${due} }`;
const HELP_LIST = shell('it', crumbs('IT', 'IT tasks', 'Help'), `h(U.PageHeader, { title: 'IT tasks · Help', description: 'Tickets people opened with /it, or by mentioning IT, in Telegram: one view in IT tasks, also counted in Needs you. Answer here; the bot sends your answer as the group’s setting says.' }),
  h('div', { className: 'tiles4' },
    h(U.StatCard, { label: 'Waiting for IT', value: 3, hint: 'Oldest 2 hours', tone: 'warning', href: '#' }),
    h(U.StatCard, { label: 'Overdue', value: 1, hint: 'Past 4 business hours', tone: 'danger', href: '#' }),
    h(U.StatCard, { label: 'Waiting for them', value: 2, hint: 'Close by themselves after 3 business days', tone: 'info', href: '#' }),
    h(U.StatCard, { label: 'Done this week', value: 14, hint: 'Median 38 minutes', tone: 'success' })),
  h(U.Card, { flush: true },
    h(U.FilterBar, { statuses: [{ key: 'o', label: 'Open', count: 5 }, { key: 'w', label: 'Waiting for IT', count: 3 }, { key: 'y', label: 'Waiting for them', count: 2 }, { key: 'd', label: 'Done', count: 52 }], status: 'o', searchLabel: 'Search ticket, person or group', query: '' }),
    h(U.Table, { caption: 'Open help requests', columns: [{ key: 't', label: 'Ticket' }, { key: 'p', label: 'Who' }, { key: 'k', label: 'About' }, { key: 's', label: 'Status' }, { key: 'd', label: 'Due' }],
      rows: [${[
        ROW('H-0014', 'Casey Morgan', 'Dispatch managers · staff, connected Telegram', 'Sign-in or password', BADGE('warning', 'Waiting for IT'), BADGE('danger', 'Overdue 1 hour')),
        ROW('H-0015', 'Riley Santos', 'Blue team · answered privately · linked by IT', 'RingCentral', BADGE('info', 'IT is working on it'), `h('span', null, 'Today 1:20 PM')`),
        ROW('H-0013', 'Avery Quinn', 'Dispatch managers · staff, connected Telegram', 'Computer or phone', BADGE('warning', 'Waiting for IT'), `h('span', null, 'Today 2:03 PM')`),
        ROW('H-0011', 'Lee Carter', 'Private chat · staff, connected Telegram', 'Email', BADGE('neutral', 'Waiting for them'), `h('span', null, '—')`)].join(', ')}] })),
  ${NOTE('Who asked, and how sure', 'A sender is matched by their Telegram account number, never by username alone: Staff, connected Telegram (sure), Linked by IT (sure), Username match only (not sure: someone can take a username), Not matched. Only staff and people IT linked can open private tickets.')}`);

// 4. One ticket --------------------------------------------------------------------------------------------------------------
const TICKET = shell('it', crumbs('IT', 'IT tasks', 'H-0014'), `h(U.PageHeader, { title: 'H-0014 · Still locked out', badge: ${BADGE('warning', 'Waiting for IT')},
    actions: [h(U.Button, { key: 'd', icon: 'circle-check' }, 'Mark done'), h(U.DropdownMenu, { key: 'm', triggerIcon: 'ellipsis', label: 'More actions', align: 'end', items: [{ label: 'Change what it’s about', icon: 'pen-line' }, { label: 'Link to an IT task', icon: 'monitor' }, { label: 'Tell them to ask their manager', icon: 'users' }, { separator: true }, { label: 'Close as not IT’s', icon: 'circle-x' }] })] }),
  h(U.Alert, { tone: 'warning', title: 'Check who it is before you reset anything' }, 'A ticket never leads straight to a password reset, an unlock or a two-step reset. Call Casey on the number in their record, or ask in person, first.'),
  h('div', { className: 'two' },
    h('div', { className: 'stack' },
      h(U.Card, { title: 'Conversation', description: 'Everything that went through the bot for this ticket.' },
        h(U.Timeline, { items: [
          { title: 'Casey Morgan in Dispatch managers', body: 'Hidden: looked like a password. The bot told them not to send passwords and to change it.', time: '11:40 AM' },
          { title: 'Casey Morgan', body: 'Screenshot', time: '11:41 AM' },
          { title: 'Morgan Ellis · internal note', body: 'Called Casey at 11:50, confirmed it was them.', time: '11:50 AM' }] }),
        h('div', { style: { maxWidth: 220 } }, h(U.PhotoCard, { label: 'Screenshot · 11:41 AM', caption: 'Opens the photo viewer' }))),
      h(U.Card, { title: 'Answer' },
        h('div', { className: 'stack' }, h(U.Textarea, { label: 'Message', rows: 3, value: '' }),
          h(U.RadioGroup, { label: 'Where', value: 'tg', options: [{ value: 'tg', label: 'Send to Casey in Dispatch managers', description: 'Everyone in that group sees it. Never put passwords or codes here.' }, { value: 'note', label: 'Internal note', description: 'Only IT and administrators see it.' }] }),
          h('div', { className: 'row' }, h(U.Button, { icon: 'send' }, 'Send'), h(U.Button, { variant: 'outline' }, 'Send and wait for them')),
          h('p', { className: 'small muted', style: { margin: 0 } }, 'Send keeps it with IT (IT is working on it). Send and wait for them asks them something; it closes by itself after 3 business days with no answer.')))),
    h('div', { className: 'stack' },
      h(U.Card, { title: 'Who' }, h(U.Person, { name: 'Casey Morgan', secondary: 'Dispatch manager' }), h('div', { style: { marginTop: 8 } }, ${BADGE('success', 'Staff, connected Telegram')}), h(U.Button, { size: 'sm', variant: 'ghost', iconRight: 'arrow-right' }, 'Open in Staff accounts')),
      h(U.Card, { title: 'Ticket' }, h(U.DescriptionList, { layout: 'rows', items: [{ label: 'Asked', value: 'Today 11:40 AM in Dispatch managers' }, { label: 'About', value: 'Sign-in or password' }, { label: 'Due', value: 'Today 3:40 PM (4 business hours)' }, { label: 'Kept until', value: '1 year after it closes' }] })))),
  ${NOTE('Link, don’t create', 'Link to an IT task joins the ticket to an existing setup, removal, account or seat request. A new seat or account still comes from the person’s manager: Tell them to ask their manager sends that answer and closes the ticket.')}`);
const TICKET_PHONE = shell('it', crumbs('IT tasks', 'Help'), `h(U.PageHeader, { title: 'H-0014', badge: ${BADGE('warning', 'Waiting for IT')}, actions: h(U.Button, { size: 'sm', icon: 'circle-check' }, 'Mark done') }),
  h(U.Card, { title: 'Casey Morgan · Dispatch managers' }, h('p', { className: 'small', style: { margin: 0 } }, 'Hidden: looked like a password.'), h('div', { style: { maxWidth: 160, marginTop: 8 } }, h(U.PhotoCard, { label: 'Screenshot' }))),
  h(U.Textarea, { label: 'Message', rows: 3, value: '' }),
  h(U.RadioGroup, { label: 'Where', value: 'tg', options: [{ value: 'tg', label: 'Send in Telegram' }, { value: 'note', label: 'Internal note' }] }),
  h(U.Button, { icon: 'send' }, 'Send')`);

// 5. Turning it on per group -------------------------------------------------------------------------------------------------
const GROUPS = shell('telegram', crumbs('Admin', 'Telegram', 'Help requests'), `h(U.PageHeader, { title: 'Help requests in Telegram', description: 'Which groups may open IT tickets with /it, where answers go, and how fast IT answers.' }),
  h(U.Card, { title: 'Groups', description: 'Groups the bot is in. Turn help on where people should be able to ask.', flush: true },
    h(U.Table, { caption: 'Groups and help requests', columns: [{ key: 'g', label: 'Group' }, { key: 'k', label: 'Kind' }, { key: 'a', label: 'Answers go' }, { key: 'o', label: '/it', align: 'right' }],
      rows: [
        { g: 'Dispatch managers', k: 'Department group', a: 'In the group', o: h(U.Switch, { label: 'Help in Dispatch managers', hideLabel: true, checked: true }) },
        { g: 'Blue team', k: 'Team group', a: 'Privately to the person', o: h(U.Switch, { label: 'Help in Blue team', hideLabel: true, checked: true }) },
        { g: 'Truck 412 · Arman Seitov', k: 'Driver’s claims group', a: '—', o: h(U.Switch, { label: 'Help in Truck 412', hideLabel: true, checked: false }) },
        { g: 'UGEM IT', k: 'IT’s group', a: '—', o: h(U.Badge, { tone: 'neutral' }, 'Alerts only') }] })),
  h('div', { className: 'half' },
    h(U.Card, { title: 'Answer within' }, h(U.Select, { label: 'Target', value: '4', options: [{ value: '1', label: '1 business hour' }, { value: '4', label: '4 business hours' }, { value: '8', label: '1 business day' }] }), h('p', { className: 'small muted' }, 'Business hours: Monday to Friday, 8 AM to 6 PM Eastern.')),
    h(U.Card, { title: 'Mentions of IT' }, h('div', { className: 'stack' }, h(U.Switch, { label: 'Read @mentions of IT in groups where /it is on', description: 'Only explicit @mentions; replies aren’t read. Follows each group’s /it switch.', checked: true }), h(U.Switch, { label: 'Let Claude sort unclear mentions', description: 'Masked text of that one message; approved Dec 9. Off: unclear mentions become ordinary tickets.', checked: true }))),
    h(U.Card, { title: 'Private chats and limits' }, h(U.DescriptionList, { layout: 'rows', items: [{ label: 'Private tickets', value: 'Staff who connected Telegram, and people IT linked' }, { label: 'Everyone else', value: 'Told to ask their manager; nothing kept' }, { label: 'Limit', value: '5 tickets per person per hour' }, { label: 'New ticket alert', value: 'IT people and IT’s group (IT_HELP_WAITING)' }] })),
    h(U.Card, { title: 'Languages' }, h(U.DescriptionList, { layout: 'rows', items: [{ label: 'People may write in', value: 'English, Russian, Kyrgyz' }, { label: 'The bot answers in', value: 'English, always' }, { label: 'English line for IT', value: 'Off (Claude; your decision)' }] }))),
  ${DECIDE('Your decisions', 'Mentions follow each group’s /it switch (decided: Claude sorts unclear ones). The command (/it or /ticket); the English line for IT; answers in team groups (suggested: privately, with only the number and status in the group, since team groups get announcements only today); who may open private tickets (suggested: people the workspace knows); which groups (suggested: department and team groups on, drivers’ claims groups off) and whether drivers may use it later (then in their language, as section 66).')}`);

// 2c. Mentions of IT -------------------------------------------------------------------------------------------------------
const MENTIONS = SCREEN([
  EACH(CHAT('Dispatch managers', [
    MSG('Casey Morgan', TXT('@morgan_it email won’t open since this morning'), '9:05'),
    MSG(BOT, `${BOLD('IT has been notified (H-0018).')}`, '9:05'),
    MSG('Avery Quinn', TXT('@morgan_it thanks for yesterday 👍'), '9:20'),
    MSG('Casey Morgan', `${QUOTE('Morgan Ellis', 'Done, try again now')}, ${TXT('works now')}`, '9:31')]),
    NOTE('Only an explicit @mention counts', 'A message that @mentions an IT person by the Telegram account they connected is read to see what it needs; a reply to an IT person’s message doesn’t count (people answer you all day). Casey’s first message needs help: an urgent ticket, H-0018. Avery’s thanks needs nothing: nothing is kept, the bot says nothing. Casey’s reply to Morgan is never read. This widens “only messages to the bot” to messages that mention IT, in groups with help on, which is why it is drawn here.')),
  EACH(CHAT('UGEM Workspace (private, to Morgan)', [
    MSG(BOT, `${BOLD('Urgent: someone needs IT help. ')}, ${TXT('H-0018 · Dispatch managers')}`, '9:05', { buttons: [['Open ticket', true]] }),
    MSG(BOT, `${BOLD('Waiting since last night (outside business hours): ')}, ${TXT('2 tickets from mentions, 1 urgent')}`, 'Thu 8:00', { buttons: [['Open IT tasks', true]] })]),
    NOTE('Alerts, and outside business hours', 'Telegram already notifies you when you’re @mentioned, so the bot’s alert adds the ticket link and that it was judged urgent. A mention outside business hours (Monday to Friday, 8 AM to 6 PM Eastern) still opens its ticket, but the alert waits for 8 AM and comes as one morning message.')),
]);
const TRANSLATED = shell('it', crumbs('IT', 'IT tasks', 'H-0016'), `h(U.PageHeader, { title: 'H-0016 · Can’t sign in to email', badge: ${BADGE('warning', 'Waiting for IT')} }),
  h('div', { className: 'two' },
    h(U.Card, { title: 'Conversation' },
      h(U.Timeline, { items: [
        { title: 'Casey Morgan in Dispatch managers · Russian', body: '/it не могу зайти в почту, пишет неверный пароль', time: '9:14 AM' },
        { title: 'English (Claude, from the masked text)', body: 'I can’t get into my email, it says wrong password.', time: '9:14 AM' }] }),
      h('p', { className: 'small muted', style: { margin: 0 } }, 'Your answer goes to Telegram in English.')),
    h(U.Card, { title: 'Ticket' }, h(U.DescriptionList, { layout: 'rows', items: [{ label: 'Written in', value: 'Russian' }, { label: 'About', value: 'Sign-in or password (suggested from their words, confirmed by them)' }, { label: 'English line', value: 'Claude · counts under IT and admin' }] }))),
  ${NOTE('English line (optional, needs your approval)', 'A ticket message in Russian or Kyrgyz can get an English line under it for IT, as section 66 does for claims: Claude translates the masked text (numbers and emails masked; a message hidden as a password is never sent). It counts under the IT and admin limit on Settings › Claude, with its own switch, and needs your written approval like sections 61 and 66. Without it, IT reads the original.')}`);

module.exports = [
  page('TgHelpAskScreen', 1440, 1250, 'In a group: /it with the problem opens a ticket; /it alone asks for a reply; a password in a message is hidden and the bot warns', ASK),
  page('TgHelpReplyScreen', 1440, 1250, 'Answers: privately for team groups (your decision), Fixed or Still broken for the asker only, quiet tickets close, unknown people are sent to their manager', REPLY),
  page('TgHelpLanguagesScreen', 1440, 900, 'People write in Russian or Kyrgyz; the bot understands the topic from their words and answers in English', LANGS),
  page('TgHelpMentionScreen', 1440, 1000, 'An explicit @mention of IT: help needed opens an urgent ticket, thanks opens nothing, replies aren’t read; alerts wait for the morning outside business hours', MENTIONS),
  page('HelpTicketTranslatedScreen', 1440, 800, 'A Russian ticket with an optional English line for IT (Claude, masked text)', TRANSLATED),
  page('HelpRequestsScreen', 1440, 1050, 'The Help view in IT tasks: tickets with how sure each sender match is', HELP_LIST),
  page('HelpTicketScreen', 1440, 1250, 'One ticket: check who it is first, the conversation with a screenshot, Send or Send and wait for them, link to an IT task', TICKET),
  page('HelpTicketPhoneScreen', 390, 900, 'Answering a ticket from a phone: Mark done, the note choice and the screenshot', TICKET_PHONE),
  page('HelpGroupsSettingsScreen', 1440, 1050, 'Admin › Telegram: /it per group, where answers go, private chats and limits, the answer target', GROUPS),
];
