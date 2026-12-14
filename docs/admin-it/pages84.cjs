// Section 74 (drawn Dec 11, 2026, for approval; revised the same day after a review): IT keywords in group messages. Asked for
// by the user on Dec 11 after testing section 73 on staging: problems written in a group without /it or a mention of IT get
// lost, so the bot should look for IT words, Claude should judge them, and IT should be told. The user's choices (Dec 11): a
// possible request IT confirms, the bot says nothing about the messages it reads, department and team groups with help on, alerts to IT
// people as other help alerts. Revised again after the second review (Dec 14): passwords checked only on messages already read,
// a seat problem is IT's, no product list (Claude names the topic, help-words.ts when it can't), password notices batched, an
// urgent one keeps its first due time, possible requests outside perHour, and the bot posts one notice in each group when the switch is turned on (the user's decision, Dec 14). Fictional people only; the signed-in IT person is Morgan Ellis throughout.
const sec69 = require('./pages78.cjs')[0];
const G = 'IT keywords in group messages';
const KW_STYLE = ''
  + '.trylist{display:grid;gap:var(--space-2)}.tryrow{display:grid;grid-template-columns:minmax(0,1fr) 300px;gap:var(--space-3);align-items:start;padding:var(--space-3) var(--space-4);border:1px solid var(--border);border-radius:var(--radius-md);background:var(--card)}'
  + '.tryrow p{margin:0;font:400 14px/20px var(--font-sans)}.tryrow small{display:block;margin-top:2px;font:400 12px/18px var(--font-sans);color:var(--muted-foreground)}'
  + '.tryres{display:grid;gap:4px;justify-items:start}.tryres span{font:400 12px/18px var(--font-sans);color:var(--muted-foreground)}'
  + '.mark{background:color-mix(in srgb,var(--warning) 28%,transparent);border-radius:3px;padding:0 2px}.mark.prod{background:color-mix(in srgb,var(--info) 22%,transparent)}'
  + '.grid2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:var(--space-4);align-items:start}'
  + '.poss{display:grid;grid-template-columns:minmax(0,1fr);gap:var(--space-3)}.pcard{grid-template-columns:minmax(0,1fr);min-width:0;max-width:100%;box-sizing:border-box;overflow-wrap:anywhere;border:1px solid var(--border);border-radius:var(--radius-md);background:var(--card);padding:var(--space-3) var(--space-4);display:grid;gap:8px}'
  + '.pcard .top{display:flex;justify-content:space-between;gap:12px;align-items:start;flex-wrap:wrap}.pcard .top b{font:600 14px/20px var(--font-sans)}.pcard .top span{font:400 12px/18px var(--font-sans);color:var(--muted-foreground)}'
  + '.pcard blockquote{margin:0;padding:6px 10px;border-left:3px solid var(--border);font:400 14px/20px var(--font-sans);background:var(--muted);border-radius:0 var(--radius-sm) var(--radius-sm) 0}'
  + '.pcard .meta{display:flex;flex-wrap:wrap;gap:6px;align-items:center}.pcard .acts{display:flex;flex-wrap:wrap;gap:8px}.pcard .sent{margin:0;font:400 12px/18px var(--font-sans);color:var(--muted-foreground)}'
  + '.silent{display:flex;align-items:center;gap:6px;margin:4px 0 0 8px;font:400 12px/16px var(--font-sans);color:var(--muted-foreground)}'
  + '.pstack{display:flex;flex-direction:column;gap:var(--space-3);padding:var(--space-4);min-width:0;max-width:100%;box-sizing:border-box}'
  + '.dnote{margin:0;font:400 13px/18px var(--font-sans);color:var(--muted-foreground)}';
const STYLE = sec69.style + KW_STYLE;
const page = (name, width, height, subtitle, body) => ({ name, group: G, width, height, subtitle, body, style: STYLE, pre: sec69.pre });
// A straight apostrophe stays straight (people type can't), escaped for the string it goes into.
const esc = text => String(text).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
const crumbs = (...labels) => `[${labels.map(label => `{ label: '${esc(label)}' }`).join(', ')}]`;
const shell = (active, crumb, body) => `h(Shell, { active: '${active}', sections: ADM_NAV, user: BEKA, crumbs: ${crumb} },
  ${body})`;
const BADGE = (tone, label) => `h(U.Badge, { tone: '${tone}', dot: true }, '${esc(label)}')`;
const NOTE = (title, text) => `h('div', { className: 'stack-sm' }, h('h3', null, '${esc(title)}'), h('p', { className: 'small muted' }, '${esc(text)}'))`;

// Telegram pieces, as sections 69 and 73 draw them.
const BOT = 'UGEM Workspace';
const TXT = text => `h('p', { className: 'tgl' }, '${esc(text)}')`;
const KB = buttons => `h('div', { className: 'tgkb' }, ${buttons.map(label => `h('span', { className: 'wide' }, '${esc(label)}')`).join(', ')})`;
const MSG = (from, parts, time, { buttons, silent } = {}) => `h('div', null, h('div', { className: 'uo-tg__msg' }, h('p', { className: 'uo-tg__from' }, '${esc(from)}'), ${parts}, h('p', { className: 'uo-tg__time' }, '${time}')),
  ${buttons ? KB(buttons) : 'null'}, ${silent ? `h('p', { className: 'silent' }, h(U.Icon, { name: 'eye-off' }), '${esc(silent)}')` : 'null'})`;
const CHAT = (title, meta, icon, messages) => `h('div', { className: 'uo-tg tgw' }, h('div', { className: 'uo-tg__head' }, h('span', { className: 'uo-tg__avatar' }, h(U.Icon, { name: '${icon}' })), h('div', null, h('p', { className: 'uo-tg__title' }, '${esc(title)}'), h('p', { className: 'uo-tg__meta' }, '${esc(meta)}'))),
  h('div', { className: 'uo-tg__body' }, ${messages.join(', ')}))`;
const EACH = (chat, note) => `h('div', { className: 'each' }, ${chat}, ${note})`;
const SCREEN = rows => `h('div', { className: 'stack', style: { padding: 24 } }, ${rows.join(', ')})`;
const GROUP = (title, messages) => CHAT(title, 'Telegram group · preview', 'users', messages);

// 1. In the group: the bot reads, says nothing; IT is told privately -----------------------------------------------------------
const GROUP_SCREEN = SCREEN([
  EACH(GROUP('Blue team', [
    MSG('Casey Morgan', TXT('почта не открывается с утра, пишет неверный пароль'), '9:14', { silent: 'A problem word (не открывается): Claude reads the masked text. Nothing is said about it in the group.' }),
    MSG('Jordan Avery', TXT('posted the Dallas load on DAT, rate con sent to your email'), '9:16', { silent: 'No problem word: not kept, not sent to Claude.' })]),
    NOTE('1. A problem written in the group, with no /it and no mention', 'The bot reads every message in department and team groups where help is on (the groups /it works in). Only a message with a problem word (не работает, не открывается, ошибка, error, can’t log in, кире албай…) is kept for a moment and its masked text sent to Claude; DAT, email or RingCentral alone never are, since they come up all day in dispatch chat. Claude says Casey’s is a problem for IT and what it’s about, so it becomes a possible request. The bot says nothing about the messages it reads: nobody wrote to it. Jordan’s message has DAT and email but no problem word, so nothing of it is kept.')),
  EACH(CHAT(BOT, 'Morgan Ellis’s private chat with the bot · preview', 'bot', [
    MSG(BOT, TXT('🔎 A possible request for IT is waiting (1). Open it to create a request or mark it not IT’s.'), '9:14', { buttons: ['Open possible requests'] }),
    MSG(BOT, TXT('⚠️ 2 messages in Dispatch managers looked like passwords. The bot didn’t keep them. Ask a group admin to delete them and have the passwords changed.'), '10:14')]),
    NOTE('2. IT is told, as for other help requests', 'IT people (every IT specialist, and administrators while none is on Telegram) and IT’s group, by the help alerts’ route (IT_HELP_POSSIBLE). Like every help alert it names no one and says nothing of what was written; several within a few minutes go as one alert with a count. One Claude or section 69’s words call broken is urgent: alerted at once in IT’s hours, else at 8 AM. Only messages already read (with a problem word) are checked for passwords; one that looks like a password is never kept or sent to Claude, and IT is told which group it’s in (never who or what), so the password gets changed. Several within a few minutes go as one notice per group with a count (IT_HELP_PASSWORD). The bot doesn’t delete it, by choice: it deletes only messages people sent to it (/it), not someone’s ordinary group message.')),
  EACH(GROUP('Dispatch managers', [
    MSG('Riley Santos', TXT('thanks, the DAT error is gone 👍'), '10:02', { silent: 'Problem word, but Claude: not a problem for IT, highly sure. Not kept, only counted.' }),
    MSG('Lee Carter', TXT('the rate con from the broker has an error in the pickup date'), '10:05', { silent: 'Problem word (error), but Claude: a load paperwork question for dispatch, not IT’s, highly sure. Not kept.' }),
    MSG('Sam Lee', TXT("can't log in, my password is Summer2026!"), '10:09', { silent: "Problem word (can't log in, typed with a straight apostrophe, matches can’t), but" + ' it looks like a password: never kept or sent to Claude; IT is told the group.' })]),
    NOTE('3. What doesn’t become a possible request', 'Claude reads the masked text with the same few context lines as for claims (the sender’s role, whether it was forwarded, the one message it replies to): thanks, news, things already handled and load paperwork are ignored like any other message, nothing kept, only counted. Load board seats are IT’s, so “her DAT seat is not working yet” is a possible request. The message it replies to is checked for a password too; one holding a password is left out of what Claude reads, and IT is told the group. When Claude can’t answer, isn’t connected, or a limit is reached (the month’s, or 3 checks per person and 12 per group an hour), the words decide, stricter than for messages to IT: something broken, or a request that names something IT handles; “can you resend the rate con, there’s an error” is dropped. A group on for claims is never read for IT words: its pinned how-to says nothing else is saved. /it, mentions and replies to the bot work as before and are never read twice.')),
  EACH(GROUP('Blue team', [
    MSG(BOT, TXT('ℹ️ IT now reads messages in this group that mention a problem (like “не работает” or “can’t log in”), so IT can help without being asked. IT’s assistant, an AI service outside the company, may read them first, with numbers and emails hidden. Nothing else is saved or sent. Never post passwords here. To ask IT straight away, write /it and your problem.'), '8:00'), MSG(BOT, TXT('ℹ️ IT теперь читает сообщения в этой группе, где говорится о проблеме (например, «не работает» или «не могу войти»), чтобы помочь, даже если вы не просили. Сначала их может прочитать помощник IT — сервис ИИ вне компании, со скрытыми номерами и email. Ничего другого не сохраняется и не отправляется. Никогда не пишите здесь пароли. Чтобы сразу обратиться в IT, напишите /it и опишите проблему.'), '8:00')]),
    NOTE('4. Telling the groups (decided Dec 14)', 'Until now the help bot only read /it, mentions and replies to it, so people may not expect it to read ordinary group messages, and a casual message can now bring a private message from the bot. When an administrator turns Look for IT problems on, the bot posts this once in each group with help on, and in any group linked, or whose help is turned on, while the switch is on (a newly linked group has help on, including a team group that replaces an earlier one). It is never posted twice in a group, even if the switch is turned off and on again; the record that it was posted moves with the group when Telegram upgrades it to a supergroup, as telegram_groups does. Nothing else is ever posted. It says that an AI service outside the company reads these messages first, masked (the user’s decision, Dec 14), unlike the claims how-to. The bot learns no language in team and department groups, so the notice is English with Russian, as two messages, and Kyrgyz is added once the Kyrgyz words are checked (KYRGYZ_CHECKED).')),
]);

// 2. IT tasks › Help: Possible requests ----------------------------------------------------------------------------------------
const POSS = ({ who, role, group, time, text, found, claude, tone, urgent, add, overdue }) => `h('div', { className: 'pcard' },
  h('div', { className: 'top' }, h('div', null, h('b', null, '${esc(who)}'), h('span', null, ' · ${esc(role)}')), h('span', null, '${esc(group)} · ${esc(time)}')),
  h('blockquote', null, '${esc(text)}'),
  h('div', { className: 'meta' }, ${BADGE('neutral', 'Found by: ' + found)}, ${BADGE(tone, 'Claude: ' + claude)}${urgent ? `, ${BADGE('danger', 'Urgent')}` : ''}${overdue ? `, ${BADGE('danger', overdue)}` : ''}),
  h('div', { className: 'acts' }, h(U.Button, { size: 'sm' }, 'Create request'), h(U.Button, { size: 'sm', variant: 'outline' }, 'Not IT’s')${add ? `, h(U.Button, { size: 'sm', variant: 'ghost' }, 'Add to ${add}')` : ''}, h(U.Button, { size: 'sm', variant: 'ghost' }, 'What Claude read')))`;
const CARDS = {
  casey: { who: 'Casey Morgan', role: 'Dispatcher', group: 'Blue team', time: 'Today 9:14 AM', text: 'почта не открывается с утра, пишет неверный пароль', found: 'не открывается', claude: 'an email sign-in problem · sure', tone: 'info', add: 'H-0021' },
  avery: { who: 'Avery Quinn', role: 'Team lead', group: 'Red team', time: 'Today 9:40 AM', text: 'RingCentral не звонит вообще, клиенты не могут дозвониться', found: 'не звонит', claude: 'RingCentral is down · sure', tone: 'info', urgent: true, overdue: 'Overdue 20 min' },
  dana: { who: 'Dana Reyes', role: 'Support', group: 'Dispatch managers', time: 'Yesterday 4:52 PM', text: 'DAT keeps crashing on my second screen', found: 'keeps crashing', claude: 'a DAT display problem · not sure', tone: 'warning' },
};
const POSSIBLE = shell('it', crumbs('IT', 'IT tasks', 'Help'), `h(U.PageHeader, { title: 'IT tasks', description: 'Accounts to set up, suspend, restore and remove, and help requests.' }),
  h(U.Card, { title: 'Possible requests (3)', description: 'Group messages with a problem word that Claude thinks are problems for IT. Nobody was told anything. Create a request, add it to their open one, or mark it not IT’s.' },
    h('div', { className: 'poss' }, ${POSS(CARDS.avery)}, ${POSS(CARDS.casey)}, ${POSS(CARDS.dana)})),
  h('div', { className: 'grid2' },
    ${NOTE('Create request: IT answers them directly', 'Opens a help request for whoever wrote it, waiting for IT, with their message as the request (it came from: an IT word in a group; asked when they wrote it). They never wrote to the bot, so nothing is posted in the group, ever. Staff who connected Telegram get it in their private chat with the bot, not quiet: Send, Send and wait with Fixed and Still broken, the 3-business-day close and the first-answer numbers work as for /it there. Anyone else’s is quiet, as one added by hand: Send is refused, IT answers them directly (a call, a message, in person) and notes it, and that note or the close is the first answer. Who asked is matched as usual. An ordinary one’s due time starts when IT creates it; an urgent one keeps the due time it had as a possible request (1 of IT’s hours from the message), so creating it late never gives it a fresh hour. The numbers also show how long it waited to be decided.')},
    ${NOTE('Not IT’s, Add to, and forgetting', 'Not IT’s forgets it: its words are deleted and only a count stays. Add to joins it to the same person’s open request, offered only when the writer is matched by their Telegram account (staff with Telegram connected, or an account IT remembered), never by a username alone. An ordinary one nobody acts on is forgotten after 3 business days. An urgent one is never forgotten by itself: it is due within 1 of IT’s hours, shows as overdue and stays in Needs you until IT decides. Possible requests don’t count toward the hourly limit (perHour), since the person never asked; more from the same person in the same group within 30 minutes join their card.')}),
  ${NOTE('What is kept, and for how long', 'For each possible request: their words as written (shown on the card, since IT needs them to help), the masked text Claude read (What Claude read), the word that found it, Claude’s answer, the group, the time and who wrote it. Nothing else from the group. All of it is deleted with Not IT’s, by forgetting, or moved into the request IT creates. Possible requests show at the top of IT tasks › Help, as cards marked Possible in the board’s To do column, in the sidebar count and in Needs you; the GM sees them read only.')}`);

// 3. Settings › IT › Help requests: the words, the switch, Try a message --------------------------------------------------------
const PROBLEM = ['не работает', 'не открывается', 'не звонит', 'не грузит', 'ошибка', 'не могу войти', 'error', 'not working', 'can’t log in', 'won’t load', 'keeps crashing', 'кире албай', 'иштебей жатат', 'ачылбай жатат'];
const ROW = (text, sub, tone, badge, why) => `h('div', { className: 'tryrow' }, h('div', null, h('p', null, ${text}), h('small', null, '${esc(sub)}')), h('div', { className: 'tryres' }, h(U.Badge, { tone: '${tone}', dot: true }, '${esc(badge)}'), h('span', null, '${esc(why)}')))`;
const M = (...parts) => parts.map(part => Array.isArray(part) ? `h('span', { className: 'mark' }, '${esc(part[0])}')` : `'${esc(part)}'`).join(', ');
const SETTINGS = shell('settings', crumbs('Admin', 'Settings', 'IT', 'Help requests'), `h(U.PageHeader, { title: 'Help requests from Telegram', description: 'Which groups may open help requests, how fast IT answers, and the words the bot looks for in group messages.' }),
  h('div', { className: 'grid2' },
    h(U.Card, { title: 'IT words in group messages', description: 'In groups where help is on, a message with a problem word is read by Claude and, if it’s a problem for IT, becomes a possible request. The bot says nothing about the messages it reads.', actions: h(U.Button, { size: 'sm', variant: 'outline' }, 'Add suggested words') },
      h('div', { className: 'stack' },
        h(U.Switch, { label: 'Look for IT problems in group messages', checked: false, description: 'Off to start: try the words below on real messages first. Off: only /it, mentions of IT and replies to the bot are read, as before.' }),
        h(U.Alert, { tone: 'info', title: 'Telling the groups' }, 'Turning this on posts one short notice, in English and Russian, in each group with help on and in any group linked or turned on later (once per group, ever), saying IT reads messages about problems, that an AI service outside the company reads them first with numbers and emails hidden, and to never post passwords.'),
        h(U.Textarea, { label: 'Problem words (one needed)', rows: 9, value: '${esc(PROBLEM.join('\\n'))}', hint: 'A message needs one of these to be read. Add * to find every ending. What it’s about is Claude’s answer (the fixed product lists of section 69 when Claude can’t answer), so there is no list of product words.' }))),
    h('div', { className: 'stack' },
      h(U.Card, { title: 'Try a message', description: 'Checks a message against the words above, saved or not, and asks Claude as the bot would. Nothing is kept; a try sent to Claude counts toward the keyword checks’ month.' },
        h('div', { className: 'stack' },
          h(U.Textarea, { label: 'Message', rows: 2, value: 'почта не открывается с утра' }),
          h('div', { className: 'tryres' }, ${BADGE('warning', 'A possible request for IT')}, h('span', null, 'Finds не открывается. Claude: an email sign-in problem, sure.')))),
      h(U.Card, { title: 'Claude for IT words' }, h('div', { className: 'stack' },
        h(U.Input, { label: 'Keyword checks a month', value: '300', hint: 'Its own limit, apart from sorting unclear mentions (Claude sorts unclear mentions above), so mentions people sent on purpose never run out.' }),
        h(U.DescriptionList, { layout: 'rows', items: [{ label: 'This month', value: '41 of 300 keyword checks · 12 of 300 mention sortings' }, { label: 'What became of them', value: '41 read: 18 ignored by Claude · 23 possible requests (14 created, 6 marked Not IT’s, 2 forgotten, 1 waiting)' }, { label: 'Reads', value: 'The masked text of a message with a problem word, with its role and reply lines' }, { label: 'Over the limit or unavailable', value: 'Section 69’s words decide: broken or a request for IT, else dropped' }] }))))),
  h(U.Card, { title: 'What different messages do', description: 'With the words above. Problem words are marked in yellow.' },
    h('div', { className: 'trylist' },
      ${ROW(M('почта ', ['не открывается'], ' с утра'), 'Russian · Blue team', 'warning', 'A possible request for IT', 'Problem word. Claude: an email problem.')},
      ${ROW(M('DAT ', ['won’t load'], ' since the update'), 'English · Dispatch managers', 'danger', 'A possible request, urgent', 'Problem word. Broken: urgent.')},
      ${ROW(M('posted the Dallas load on DAT, rate con sent to your email'), 'English · Blue team', 'neutral', 'Not kept', 'No problem word: never read by Claude, even with DAT and email in it.')},
      ${ROW(M('Pat starts Monday, her DAT seat is ', ['not working'], ' yet'), 'English · Dispatch managers', 'warning', 'A possible request for IT', 'Problem word. Claude: a load board seat problem; seats are IT’s.')},
      ${ROW(M('thanks, the DAT ', ['error'], ' is gone'), 'English', 'neutral', 'Ignored', 'Problem word. Claude: not a problem for IT, highly sure.')},
      ${ROW(M('the rate con has an ', ['error'], ' in the pickup date'), 'English', 'neutral', 'Ignored', 'Problem word. Claude: load paperwork for dispatch, not IT’s, highly sure.')},
      ${ROW(M(["can't log in"], ', my password is Summer2026!'), 'English · Dispatch managers', 'neutral', 'Not kept, IT told the group', 'Problem word, then it looks like a password: never kept or sent to Claude.')},
      ${ROW(M('/it почта ', ['не работает']), 'Russian', 'success', 'A request, as now', '/it opens a request at once; never read twice.')},
      ${ROW(M('когда будет зарплата?'), 'Russian', 'neutral', 'Not kept', 'No problem word.')})),
  h('div', { className: 'grid2' },
    ${NOTE('The words', 'One list of problem words, apart from the claims keywords, with the same rules (section 60): whole words or phrases, or * for every ending, any capitals, ё and е alike, and a straight apostrophe the same as a curly one (people usually type the straight one in can’t and won’t). A message must have one to be read, and only messages read are checked for passwords. What it’s about comes from Claude, or from section 69’s fixed product lists (help-words.ts) when Claude can’t answer; there is no second list to keep. Add suggested words offers common ones in English, Russian and Kyrgyz, never twice; the Kyrgyz ones should be checked by someone who writes it. The switch starts off, so IT can try the words on real messages first.')},
    ${NOTE('Groups and Claude', 'Only department and team groups with help on (the group switches on this page, as for /it). Never drivers’ truck groups, IT’s own group, private chats or a group on for claims. Keyword checks have their own monthly limit and count (claude_usage), apart from mention sorting, and at most 3 per person and 12 per group an hour; the Claude sorts unclear mentions switch covers mentions only.')})`);

// 4. On a phone ------------------------------------------------------------------------------------------------------------------
const PHONE = shell('it', crumbs('IT tasks', 'Help'), `h('div', { className: 'pstack' },
    h(U.PageHeader, { title: 'Possible requests', description: '3 waiting for IT to decide' }),
    ${POSS({ ...CARDS.avery, time: '9:40 AM' })},
    ${POSS({ ...CARDS.casey, time: '9:14 AM' })},
    h('p', { className: 'dnote' }, 'The same card as on a computer: who, role, group and time, their words, the word and Claude’s answer, Create request, Not IT’s and Add to.'))`);

module.exports = [
  page('TgHelpKeywordScreen', 1440, 1750, 'A problem written in a group with no /it or mention: a problem word is needed, Claude judges it, the bot stays silent and IT is told privately; the bot tells each group once when it is turned on', GROUP_SCREEN),
  page('HelpPossibleScreen', 1440, 1300, 'IT tasks › Help: possible requests from group messages; IT answers them directly; urgent ones never drop off', POSSIBLE),
  page('HelpKeywordsSettingsScreen', 1440, 2200, 'Settings › IT › Help requests: problem words, starting off, their own Claude limit and what became of the checks, Try a message', SETTINGS),
  page('HelpPossiblePhoneScreen', 390, 1000, 'Possible requests on a phone: the same card', PHONE),
];
