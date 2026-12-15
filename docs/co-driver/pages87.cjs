// Section 76 (drawn Dec 15, 2026, redrawn the same day as a floating chat, approved Dec 15 with every suggested default): Co-driver — a floating chat for IT
// and administrators, built together with section 68. Asked for by the user on Dec 15: suggestions, steps, where to look, what
// might be the issue, patterns, reading images; "something like a floating bot". It reads the ticket or step on the page (masked,
// no names), only the screenshots IT ticks or pastes, and never acts. Fictional people only; the signed-in IT person is Morgan Ellis.
const sec68 = require('./pages77.cjs')[0];
const PRE = sec68.pre;
const STYLE = sec68.style
  + '.fab{position:fixed;right:24px;bottom:24px;z-index:50;display:inline-flex;align-items:center;gap:8px;height:48px;padding:0 18px 0 14px;border-radius:999px;background:var(--primary);color:var(--primary-foreground);box-shadow:0 8px 24px rgba(0,0,0,.22);font:600 14px/20px var(--font-sans)}'
  + '.mark{flex:none;width:34px;height:34px;border-radius:50%;background:var(--primary);color:var(--primary-foreground);display:grid;place-items:center}.mark svg,.fab.round svg{width:22px;height:22px}.fab svg{width:20px;height:20px}'
  + '.fab.round{width:56px;height:56px;padding:0;justify-content:center}.fab .ctx{font-weight:400;opacity:.85}'
  + '.chat{position:fixed;right:24px;bottom:24px;z-index:50;width:440px;height:calc(100vh - 160px);max-height:820px;display:flex;flex-direction:column;background:var(--card);color:var(--card-foreground);border:1px solid var(--border);border-radius:16px;box-shadow:0 18px 48px rgba(0,0,0,.25);overflow:hidden}'
  + '.chat.phone{position:fixed;inset:0;width:auto;height:auto;max-height:none;border-radius:0;border:0;box-shadow:none}'
  + '.chat__head{display:flex;align-items:center;gap:10px;padding:12px 12px 12px 16px;border-bottom:1px solid var(--border)}.chat__head .t{flex:1;min-width:0}.chat__head b{display:block;font:600 15px/20px var(--font-sans)}.chat__head span{display:block;font:400 12px/16px var(--font-sans);color:var(--muted-foreground)}'
  + '.chat__ctx{display:grid;gap:8px;padding:10px 16px;border-bottom:1px solid var(--border);background:var(--muted)}.chip{display:inline-flex;align-items:center;gap:6px;max-width:100%;padding:4px 6px 4px 10px;border-radius:999px;border:1px solid var(--border);background:var(--card);font:500 13px/18px var(--font-sans)}.chip span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.chat__ctx p{margin:0;font:400 12px/17px var(--font-sans);color:var(--muted-foreground)}'
  + '.thumbs{display:flex;gap:8px;flex-wrap:wrap}.thumb{display:grid;grid-template-columns:44px minmax(0,1fr);gap:8px;align-items:center;padding:6px 8px;border:1px solid var(--border);border-radius:var(--radius-md);background:var(--card);font:400 12px/16px var(--font-sans);max-width:100%}.thumb .img,.me .img{height:34px;border-radius:6px;background:linear-gradient(135deg,var(--muted),color-mix(in srgb,var(--primary) 14%,var(--muted)));display:grid;place-items:center;color:var(--muted-foreground)}.thumb.off{opacity:.6}'
  + '.chat__body{flex:1;overflow:auto;padding:14px 16px;display:flex;flex-direction:column;gap:12px}'
  + '.me{align-self:flex-end;max-width:85%;display:grid;gap:6px;padding:8px 12px;border-radius:14px 14px 4px 14px;background:color-mix(in srgb,var(--primary) 14%,var(--card));font:400 14px/20px var(--font-sans)}.me .img{width:160px;height:90px}'
  + '.bot{display:grid;gap:10px;padding:12px;border:1px solid color-mix(in srgb,var(--primary) 22%,var(--border));border-radius:14px 14px 14px 4px;background:color-mix(in srgb,var(--primary) 4%,var(--card))}'
  + '.bot p{margin:0;font:400 14px/21px var(--font-sans)}.bot ol,.bot ul{margin:0;padding-left:20px;display:grid;gap:5px;font:400 14px/20px var(--font-sans)}.bot h4{margin:0;font:600 13px/18px var(--font-sans)}'
  + '.bot .sect{display:grid;gap:6px}.bot .cause{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px;align-items:start}'
  + '.bot .who{display:flex;align-items:center;gap:6px;padding:6px 10px;border-radius:var(--radius-sm);background:color-mix(in srgb,var(--warning) 14%,var(--card));font:500 13px/18px var(--font-sans)}'
  + '.bot .sim{display:grid;gap:2px;padding:6px 10px;border:1px solid var(--border);border-radius:var(--radius-sm);background:var(--card)}.bot .sim b{font:600 13px/18px var(--font-sans)}.bot .sim span{font:400 13px/18px var(--font-sans);color:var(--muted-foreground)}'
  + '.bot .acts{display:flex;flex-wrap:wrap;gap:2px;align-items:center;margin:0 -6px -4px}.bot .meta{font:400 12px/16px var(--font-sans);color:var(--muted-foreground)}'
  + '.sugg{display:flex;flex-wrap:wrap;gap:6px}.sugg span{padding:6px 12px;border:1px solid var(--border);border-radius:999px;background:var(--card);font:500 13px/18px var(--font-sans)}'
  + '.chat__foot{display:grid;gap:6px;padding:10px 12px 12px;border-top:1px solid var(--border)}.compose{display:flex;align-items:flex-end;gap:6px;padding:8px 8px 8px 12px;border:1px solid var(--input,var(--border));border-radius:12px;background:var(--background)}.compose .ph{flex:1;min-height:40px;font:400 14px/20px var(--font-sans);color:var(--muted-foreground)}.compose.off{opacity:.55}.chat__foot p{margin:0;font:400 12px/16px var(--font-sans);color:var(--muted-foreground)}'
  + '.pat{display:grid;gap:6px;padding:8px 10px;border:1px solid var(--border);border-radius:var(--radius-sm);background:var(--card)}.pat .top{display:flex;justify-content:space-between;gap:8px;align-items:center}.pat .top b{font:600 13px/18px var(--font-sans)}.pat .tix{display:flex;gap:6px;flex-wrap:wrap}'
  + '.states{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:var(--space-4);align-items:start}'
  + '.pstack{display:flex;flex-direction:column;gap:var(--space-3);padding:var(--space-4);min-width:0;max-width:100%;box-sizing:border-box}';
const G = 'Co-driver';
const page = (name, width, height, subtitle, body) => ({ name, group: G, width, height, subtitle, body, style: STYLE, pre: PRE });
const esc = text => String(text).replace(/'/g, '’');
const crumbs = (...labels) => `[${labels.map(label => `{ label: '${esc(label)}' }`).join(', ')}]`;
const shell = (active, crumb, body) => `h(Shell, { active: '${active}', sections: ADM_NAV, user: BEKA, crumbs: ${crumb} },
  ${body})`;
const NOTE = (title, text) => `h('div', { className: 'stack-sm' }, h('h3', null, '${esc(title)}'), h('p', { className: 'small muted' }, '${esc(text)}'))`;
const BADGE = (tone, label) => `h(U.Badge, { tone: '${tone}', dot: true }, '${esc(label)}')`;
const BTN = (label, variant = 'outline', icon) => `h(U.Button, { size: 'sm', variant: '${variant}'${icon ? `, icon: '${icon}'` : ''} }, '${esc(label)}')`;
const ICONBTN = (icon, label) => `h(U.Button, { size: 'sm', variant: 'ghost', icon: '${icon}', 'aria-label': '${esc(label)}', title: '${esc(label)}' })`;
const OL = items => `h('ol', null, ${items.map(i => `h('li', null, '${esc(i)}')`).join(', ')})`;
const UL = items => `h('ul', null, ${items.map(i => `h('li', null, '${esc(i)}')`).join(', ')})`;
const P = text => `h('p', null, '${esc(text)}')`;
const SECT = (title, body) => `h('div', { className: 'sect' }, h('h4', null, '${esc(title)}'), ${body})`;
const CAUSE = (text, tone, sure) => `h('div', { className: 'cause' }, h('p', null, '${esc(text)}'), ${BADGE(tone, sure)})`;
const WHO_FIRST = `h('div', { className: 'who' }, h(U.Icon, { name: 'shield-alert' }), 'Check who it is first: call them on the number in their record before you unlock or reset anything.')`;
const SIM = (num, when, first, closed) => `h('div', { className: 'sim' }, h('b', null, '${esc(num)} · ${esc(when)}'), h('span', null, '“${esc(first)}” · ${esc(closed)}'))`;

// The floating chat: head, what it reads from this page, the conversation and the box to type in.
const ME = (text, image) => `h('div', { className: 'me' }, ${image ? `h('div', { className: 'img' }, h(U.Icon, { name: 'image' })), ` : ''}'${esc(text)}')`;
const BOT = (body, { meta, acts = true, save } = {}) => `h('div', { className: 'bot' }, ${body}${meta ? `, h('span', { className: 'meta' }, '${esc(meta)}')` : ''}${acts ? `, h('div', { className: 'acts' }, ${save ? `${BTN(save, 'ghost', 'file-pen-line')}, ` : ''}${ICONBTN('check', 'Useful')}, ${ICONBTN('x', 'Not useful')}, ${BTN('What Claude read', 'ghost', 'eye')})` : ''})`;
const THUMB = (label, note, off) => `h('div', { className: 'thumb${off ? ' off' : ''}' }, h('div', { className: 'img' }, h(U.Icon, { name: '${off ? 'eye-off' : 'image'}' })), h(U.Checkbox, { label: '${esc(label)}', checked: ${!off && note.startsWith('Ticked')}${off ? ', disabled: true' : ''}, description: '${esc(note)}' }))`;
const CTX = (chip, note, extra) => `h('div', { className: 'chat__ctx' }, ${chip ? `h('div', null, h('span', { className: 'chip' }, h(U.Icon, { name: 'eye' }), h('span', null, '${esc(chip)}'), h('span', { className: 'chipx', role: 'button', tabIndex: 0, 'aria-label': 'Don’t read this page' }, h(U.Icon, { name: 'x' })))), ` : ''}h('p', null, '${esc(note)}')${extra ? ', ' + extra : ''})`;
const FOOT = (note, { off, placeholder = 'Ask about this ticket, or anything IT…' } = {}) => `h('div', { className: 'chat__foot' }, h('div', { className: 'compose${off ? ' off' : ''}' }, h('span', { className: 'ph' }, '${esc(placeholder)}'), ${ICONBTN('image', 'Paste or add a screenshot')}, h(U.Button, { size: 'sm', icon: 'send', 'aria-label': 'Ask', disabled: ${!!off} })), h('p', null, '${esc(note)}'))`;
const CHAT = (ctx, messages, foot, phone) => `h('section', { className: 'chat${phone ? ' phone' : ''}', 'aria-label': 'Co-driver' },
  h('div', { className: 'chat__head' }, h('span', { className: 'mark' }, h(U.Icon, { name: 'co-driver' })), h('div', { className: 't' }, h('b', null, 'Co-driver'), h('span', null, 'Claude · suggests, you decide')), ${ICONBTN('rotate-ccw', 'New conversation')}, ${phone ? '' : `${ICONBTN('chevron-down', 'Minimise')}, `}${ICONBTN('x', 'Close')}),
  ${ctx},
  h('div', { className: 'chat__body' }, ${messages.join(', ')}),
  ${foot})`;
const FAB = (ctx, round) => `h('button', { className: 'fab${round ? ' round' : ''}', type: 'button', 'aria-label': 'Co-driver' }, h(U.Icon, { name: 'co-driver' })${round ? '' : `, 'Co-driver'${ctx ? `, h('span', { className: 'ctx' }, '· ${esc(ctx)}')` : ''}`})`;

// The answer for H-0021, shared by the desktop and phone screens.
const ANSWER = `${SECT('What might be wrong', `h('div', { className: 'stack-sm' },
    ${CAUSE('Their RingCentral sign-in is locked after too many tries: the screenshot shows “Too many attempts. Try again later.”', 'warning', 'Most likely')},
    ${CAUSE('The app keeps the password from before they signed in with Google, so each start fails again.', 'neutral', 'Possible')},
    ${CAUSE('A RingCentral outage: no other ticket about RingCentral today.', 'neutral', 'Unlikely')})`)},
  ${SECT('Steps to try', `h('div', { className: 'stack-sm' }, ${WHO_FIRST}, ${OL([
    'RingCentral Admin › Users › the user › Security: if it says Locked, press Unlock.',
    'Ask them to quit the app, open it again and choose Sign in with Google (our guide “RingCentral · sign-in”).',
    'Still failing: Settings › Clear cache in the app, then sign in again.'])})`)},
  ${SECT('Where to look', UL(['RingCentral Admin › Users › the user › Security.', 'Accounts register › the person (RingCentral Assigned, Google Active).', 'If two more people report it within the hour: status.ringcentral.com.']))},
  ${SECT('Similar tickets IT closed', `h('div', { className: 'stack-sm' }, ${SIM('H-0009', 'Dec 3', 'rc app says too many attempts', 'Fixed: unlocked in Admin')}, ${SIM('H-0016', 'Dec 8', 'ringcentral wont open after update', 'Fixed: cleared the cache')})`)}`;

const TICKET_PAGE = (num, title, who, group, lines, about) => `h(U.PageHeader, { title: '${num} · ${esc(title)}', badge: ${BADGE('warning', 'Waiting for IT')}, actions: [h(U.Button, { key: 'd', icon: 'circle-check' }, 'Mark done')] }),
  h('div', { className: 'two', style: { paddingRight: 470 } },
    h(U.Card, { title: 'Conversation' }, h(U.Timeline, { items: [${lines.map(([t, b, time]) => `{ title: '${esc(t)}', body: '${esc(b)}', time: '${time}' }`).join(', ')}] })),
    h('div', { className: 'stack' }, h(U.Card, { title: 'Who' }, h(U.Person, { name: '${esc(who)}', secondary: 'Dispatcher · ${esc(group)}' })), h(U.Card, { title: 'Ticket' }, h(U.DescriptionList, { layout: 'rows', items: [{ label: 'About', value: '${esc(about)}' }, { label: 'Due', value: 'Today 1:12 PM' }] }))))`;
const H21 = TICKET_PAGE('H-0021', 'RingCentral app won’t sign in', 'Jordan Lee', 'Team Falcon', [['Jordan Lee in Team Falcon', 'ringcentral app wont let me in since morning, says too many attempts', '9:12 AM'], ['Jordan Lee', 'Screenshot', '9:13 AM'], ['Morgan Ellis · internal note', 'Called Jordan at 9:30, confirmed it was them.', '9:30 AM']], 'RingCentral');

// 1. The closed bubble on any page IT uses ----------------------------------------------------------------------------------
const BUBBLE = shell('it', crumbs('IT', 'IT tasks', 'Help'), `h(U.PageHeader, { title: 'IT tasks', description: 'Help · 9 open requests' }),
  h(U.Card, { flush: true }, h(U.Table, { caption: 'Help requests', columns: [{ key: 'n', label: 'Number' }, { key: 'w', label: 'Who' }, { key: 'a', label: 'About' }, { key: 's', label: 'Status' }],
    rows: [{ n: 'H-0026', w: 'Sam Rivera', a: 'Load board', s: ${BADGE('warning', 'Waiting for IT')} }, { n: 'H-0025', w: 'Drew Park', a: 'Load board', s: ${BADGE('warning', 'Waiting for IT')} }, { n: 'H-0022', w: 'Riley Shaw', a: 'Load board', s: ${BADGE('warning', 'Waiting for IT')} }, { n: 'H-0021', w: 'Jordan Lee', a: 'RingCentral', s: ${BADGE('warning', 'Waiting for IT')} }] })),
  ${NOTE('Always one click away', 'The Co-driver button floats in the bottom-right corner of every page an IT specialist or everyday administrator opens, and nowhere else: other roles, the emergency administrator, applicants and drivers never see it. It stays out of the way of a page’s own buttons, and pages leave room for it at the bottom. On a ticket or checklist page it says which one it will read.')},
  ${NOTE('Only when you ask', 'Nothing is read or sent until you type a question or press a suggestion. Opening the chat costs nothing.')},
  ${FAB()}`);

// 2. Opened on a ticket: what it reads, suggestions, the screenshots on the ticket ------------------------------------------
const OPEN = shell('it', crumbs('IT', 'IT tasks', 'H-0022'), `${TICKET_PAGE('H-0022', 'Can’t open load board', 'Riley Shaw', 'Team Hawk', [['Riley Shaw in Team Hawk', 'dat keeps logging me out, sent a pic', '10:02 AM'], ['Riley Shaw', 'Screenshot', '10:02 AM'], ['Riley Shaw', 'Hidden: looked like a password. The bot told them not to send passwords.', '10:04 AM'], ['Riley Shaw', 'Screenshot', '10:05 AM']], 'Load board')},
  ${CHAT(CTX('Reading H-0022 · Can’t open load board', 'Its messages and notes masked, names left out; account states only; checked guides; similar closed tickets. Never the message hidden as a password.',
    `h('div', { className: 'thumbs' }, ${THUMB('Screenshot · 10:02 AM', 'Ticked: read with your next question only')}, ${THUMB('Screenshot · 10:05 AM', 'Not offered: next to a hidden password', true)})`),
    [`h('div', { className: 'bot' }, ${P('Hi Morgan, I’m your Co-driver. Ask me about H-0022, or anything IT. I suggest; you keep the wheel.')}, h('div', { className: 'sugg' }, h('span', null, 'What might be wrong?'), h('span', null, 'Steps to fix it'), h('span', null, 'Similar tickets'), h('span', null, 'Any patterns this week?')))`],
    FOOT('Masked before sending · never type passwords · each question is 1 of your 40 today'))}`);

// 3. A ticket, answered ----------------------------------------------------------------------------------------------------
const TICKET = shell('it', crumbs('IT', 'IT tasks', 'H-0021'), `${H21},
  ${CHAT(CTX('Reading H-0021 · RingCentral app won’t sign in', 'Masked, no names · 1 screenshot ticked'),
    [ME('What might be wrong?'), BOT(ANSWER, { meta: 'Read the ticket, account states, 1 guide, 2 similar tickets and 1 screenshot · about $0.06', save: 'Save as a note on H-0021' }), ME('Unlocked it, still says too many attempts'),
     BOT(`${P('Then the lock is probably on their phone app’s old session, not the account. Ask them to sign out on the phone too, wait 15 minutes, then sign in with Google on the computer first.')}`, { meta: 'about $0.03' })],
    FOOT('Masked before sending · never type passwords · 4 of 40 today'))}`);

// 4. No ticket open: a how-to question and a pasted screenshot --------------------------------------------------------------
const GENERAL = shell('home', crumbs('Home'), `h(U.PageHeader, { title: 'Good morning, Morgan', description: 'Everything waiting for IT and administration, most urgent first.' }),
  h('div', { style: { paddingRight: 470 } }, h(U.Card, { title: 'Needs you', flush: true }, h(U.Table, { caption: 'Needs you', columns: [{ key: 'w', label: 'What' }, { key: 'd', label: 'Due' }], rows: [{ w: 'Removal: Taylor Brooks', d: '2 days overdue' }, { w: 'Setup: Alex Kim', d: 'Tomorrow' }, { w: 'H-0021 · RingCentral', d: 'Today 1:12 PM' }] }))),
  ${CHAT(CTX(null, 'No ticket or step on this page: only your words (masked), the checked IT guides and what you paste are read.'),
    [ME('How do I free a DAT seat when someone leaves?'),
     BOT(`${P('From our checked guide “DAT · removal”:')}, ${OL(['DAT account › Users › the person › Remove from seat (don’t delete the user: their history stays with the company).', 'Accounts register › DAT: the seat shows free once you mark the removal step Completed.', 'If a team lead asked for a seat, Lists › Load board accounts shows who is waiting.'])}`, { meta: 'Read your question and 1 guide · about $0.02' }),
     ME('What does this error mean?', true),
     BOT(`${P('The picture shows Google Admin saying “This user is suspended by an administrator”. They can’t sign in until someone restores the account: Admin console › Users › the user › Reactivate. If they left, it is suspended on purpose: check IT tasks › Removals first.')}`, { meta: 'Read your question and the pasted picture (not kept) · about $0.03' })],
    FOOT('Paste a screenshot with Ctrl V or the picture button: read for that question only, never kept · 6 of 40 today', { placeholder: 'Ask anything IT…' }))}`);

// 5. On a blocked checklist step ---------------------------------------------------------------------------------------------
const STEP = shell('it', crumbs('IT', 'IT tasks', 'Setup: Alex Kim'), `h(U.PageHeader, { title: 'Setup: Alex Kim', description: 'Starts Dec 16 · Dispatcher, Team Falcon' }),
  h('div', { className: 'stack', style: { paddingRight: 470 } },
    h(U.Card, { title: 'RingCentral', description: 'A user with a number and extension in the Dispatch site.' },
      h('div', { className: 'stack' }, h(U.Select, { label: 'Status', value: 'b', options: [{ value: 'b', label: 'Blocked' }] }), h(U.Textarea, { label: 'Why it’s blocked', rows: 2, value: 'cant pick a number, ext range shows full' }))),
    h(U.Card, { title: 'Checklist' }, h(U.Checklist, { items: [{ label: 'Google Workspace', done: true }, { label: 'RingCentral', done: false }, { label: 'Load board seat', done: false }] }))),
  ${CHAT(CTX('Reading Setup › RingCentral (blocked)', 'The step, the manager’s choice, your reason (masked), the checked guide and other open IT tasks as kinds only. The person being set up is never named to Claude.'),
    [ME('Why can’t I pick an extension?'),
     BOT(`${SECT('What might be wrong', `h('div', { className: 'stack-sm' }, ${CAUSE('The Dispatch site’s extension range is used up.', 'warning', 'Most likely')}, ${CAUSE('No unassigned number in the number pool.', 'neutral', 'Possible')})`)},
       ${SECT('Steps to try', OL(['RingCentral Admin › Phone System › Sites › Dispatch: widen the extension range, or free one from someone who left.', 'Phone Numbers › Unassigned: if none, buy one (an administrator approves the cost).', 'Back here: In progress, then Completed with the extension.']))},
       ${SECT('Where to look', UL(['IT tasks › Removals: a RingCentral removal step is still open, so that extension isn’t free yet.']))}`, { meta: 'Read the step, 1 guide and open tasks as kinds · about $0.04', save: 'Save as a note on the step' })],
    FOOT('Masked before sending · never type passwords · 7 of 40 today', { placeholder: 'Ask about this step, or anything IT…' }))}`);

// 6. Patterns, asked from the Help view -------------------------------------------------------------------------------------
const PAT = (title, sure, text, tix) => `h('div', { className: 'pat' }, h('div', { className: 'top' }, h('b', null, '${esc(title)}'), ${BADGE(sure === 'Likely' ? 'warning' : 'neutral', sure)}), h('p', null, '${esc(text)}'), h('div', { className: 'tix' }, ${tix.map(t => `h(U.Button, { size: 'sm', variant: 'outline' }, '${t}')`).join(', ')}))`;
const PATTERNS = shell('it', crumbs('IT', 'IT tasks', 'Help'), `h(U.PageHeader, { title: 'IT tasks', description: 'Help · 9 open requests' }),
  h('div', { style: { paddingRight: 470 } }, h(U.Card, { flush: true }, h(U.Table, { caption: 'Help requests', columns: [{ key: 'n', label: 'Number' }, { key: 'w', label: 'Who' }, { key: 'a', label: 'About' }],
    rows: [{ n: 'H-0026', w: 'Sam Rivera', a: 'Load board' }, { n: 'H-0025', w: 'Drew Park', a: 'Load board' }, { n: 'H-0023', w: 'Avery Quinn', a: 'Load board' }, { n: 'H-0022', w: 'Riley Shaw', a: 'Load board' }, { n: 'H-0021', w: 'Jordan Lee', a: 'RingCentral' }] }))),
  ${CHAT(CTX('Reading the Help list · last 7 days', 'Up to 60 requests as Ticket 1, 2…: what each is about, the kind of group, the time and the first line, masked. No names.'),
    [ME('Any patterns this week?'),
     BOT(`${PAT('DAT keeps signing people out', 'Likely', '4 requests since 8 AM from 3 team groups. One shared cause is likelier than four: DAT may sign out a seat used on two computers. Look at Accounts register › DAT seats.', ['H-0022', 'H-0023', 'H-0025', 'H-0026'])}, ${PAT('New starters ask about Google 2-step', 'Possible', '3 this week, each in someone’s first two days. The setup guide may need a line on it.', ['H-0012', 'H-0017', 'H-0020'])}`, { meta: 'Read 31 requests without names · about $0.04' })],
    FOOT('Claude answers with ticket numbers; the chat links the real tickets, so it can’t invent one · 8 of 40 today', { placeholder: 'Ask about these requests…' }))}`);

// 7. What Claude read -------------------------------------------------------------------------------------------------------
const SENT = `Ticket about: RingCentral · open 25 minutes · not urgent
Group: a team group
The person who asked (9:12 AM): ringcentral app wont let me in since morning, says too many attempts
The person who asked (9:13 AM): [screenshot 1]
IT note (9:30 AM): Called [the person] at 9:30, confirmed it was them.
Accounts: Google Active, 2-step on · RingCentral Assigned · Load board seat Yes (DAT)
Our checked guide “RingCentral · sign-in”: 1. Quit the app fully. 2. Choose Sign in with Google. 3. …
Similar closed tickets:
A (Dec 3): rc app says too many attempts · IT closed it: unlocked in Admin
B (Dec 8): ringcentral wont open after update · IT closed it: cleared the cache
Question: What might be wrong?
[screenshot 1: image, 412 KB]`;
const WHAT = `h('div', { className: 'dlgbg' }, h(U.Dialog, { title: 'What Claude read', description: 'Exactly what was sent for this answer. Not stored: it is gone when the conversation ends.', open: true, cancelLabel: 'Close' },
  h('pre', { className: 'sent' }, '${esc(SENT).replace(/\n/g, '\\n')}'),
  h('p', { className: 'small muted', style: { margin: 0 } }, 'No names, usernames, group names, emails, phone numbers or extensions. Names the workspace knows (Jordan, in the note) are replaced before sending.')))`;

// 8. Settings › Claude › Co-driver --------------------------------------------------------------------------------------------
const SETTINGS = shell('settings', crumbs('Admin', 'Settings', 'Claude'), `h(U.PageHeader, { title: 'Claude', description: 'Every use of Claude, what each sends and its monthly limit. Only administrators change this.' }),
  h(U.Card, { title: 'Co-driver', description: 'The floating assistant. For IT specialists and administrators now; other roles only with a future approval.' },
    h('div', { className: 'stack' },
      h(U.Switch, { label: 'Co-driver', description: 'Off to start. While off, the button doesn’t show.', checked: true }),
      h(U.Switch, { label: 'Screenshots', description: 'Lets IT tick a ticket’s screenshot or paste one into the chat, for one question. Masking can’t hide what a picture shows.', checked: false }),
      h('div', { className: 'half' }, h(U.Input, { label: 'Monthly limit', value: '300', description: 'Questions a month, apart from the other Claude limits.' }), h(U.Input, { label: 'Each person, each day', value: '40' })),
      h(U.DescriptionList, { layout: 'rows', items: [{ label: 'This month', value: '112 of 300 questions · 3 couldn’t answer · about $4.70' }, { label: 'Useful', value: '61 useful · 9 not useful · 42 not marked' }, { label: 'About each', value: 'question $0.03–0.06 · with a screenshot +$0.01 · patterns $0.04 (estimates until measured)' }] }),
      h('div', { className: 'row' }, h(U.Button, null, 'Save')))),
  h(U.Card, { title: 'What the Co-driver sends', description: 'Exactly this, and nothing else.' },
    h('ul', { className: 'bullets small' }, ${[
      'Your question, masked.',
      'On a ticket or step: its messages and notes masked, senders as roles, the group as a kind, account states only (Active, Suspended, Assigned, a seat).',
      'Checked IT guides, and up to 5 similar closed tickets without names.',
      'A screenshot only when IT ticks or pastes it and Screenshots is on.',
      'Never: names, usernames, group names, emails, phone numbers, extensions, passwords, codes, SSNs, test results, medical details, ID photos or anything from Dispatch, Safety, Insurance or Onboarding.'].map(i => `h('li', null, '${esc(i)}')`).join(', ')})),
  h(U.Card, { title: 'How Anthropic handles it' },
    h('p', { className: 'small', style: { margin: 0 } }, 'Claude is Anthropic’s service, outside the company. Under Anthropic’s commercial terms, what the workspace sends isn’t used to train its models and is deleted within 30 days (longer only if flagged for a safety review). The workspace keeps only the fact of each question: who, when, which page, the outcome and the cost.')),
  ${NOTE('Section 68 in the same table', 'The morning plan, note and vendor drafts and IT guides keep their own switches and the IT and admin limit, so Co-driver can’t use up the drafts.')}`);

// 9. Every state, as it shows in the chat -----------------------------------------------------------------------------------
const STATE = (badge, tone, body, acts) => `h('div', { className: 'bot' }, h('div', { className: 'row', style: { justifyContent: 'space-between' } }, h('b', { className: 'small' }, 'Co-driver'), ${BADGE(tone, badge)}), ${body}${acts ? `, h('div', { className: 'acts' }, ${acts})` : ''})`;
const STATES = shell('it', crumbs('IT', 'IT tasks', 'H-0021'), `h(U.PageHeader, { title: 'Co-driver’s states', description: 'Each as it shows in the chat.' }),
  h('div', { className: 'states' },
    ${STATE('Thinking', 'info', `h('div', { className: 'stack-sm' }, h(U.Skeleton, { width: '80%' }), h(U.Skeleton, { width: '60%' }), h('p', { className: 'small muted' }, 'Up to a minute. Stop gives the use back only if Claude hasn’t answered yet.'))`, BTN('Stop', 'ghost', 'x'))},
    ${STATE('Couldn’t answer', 'warning', P('Claude didn’t answer in time. Nothing was saved. Ask again; this try counts as a failed use.'), BTN('Ask again', 'outline', 'rotate-ccw'))},
    ${STATE('Month’s limit reached', 'warning', P('This month’s 300 Co-driver questions are used. Ask an administrator to raise the limit in Settings › Claude. Nothing was sent.'))},
    ${STATE('Your limit for today', 'warning', P('You’ve asked today’s 40. It resets at midnight US Eastern. Nothing was sent.'))},
    ${STATE('Not connected', 'neutral', P('Claude isn’t connected, so Co-driver can’t answer. Everything else works as before.'), BTN('Open Settings', 'ghost', 'settings'))},
    ${STATE('The ticket changed', 'info', P('Jordan wrote again while Claude was answering. This answer doesn’t include it.'), BTN('Ask again', 'outline', 'rotate-ccw'))},
    ${STATE('Password refused', 'warning', `h('div', { className: 'stack-sm' }, ${ME('tried with ••••••••, still locked')}, ${P('This looks like a password. Remove it first; nothing was sent.')})`)},
    ${STATE('Conversation is full', 'neutral', P('That was the 10th question here. Start a new conversation to ask more.'), BTN('New conversation', 'outline', 'rotate-ccw'))},
    ${STATE('Another ticket', 'info', P('You opened H-0022. This conversation is about H-0021. Start a new one to read H-0022.'), BTN('Ask about H-0022', 'outline', 'arrow-right'))},
    ${STATE('Picture refused', 'warning', P('Only JPEG or PNG up to 5 MB, and only while Screenshots is on. Nothing was sent.'))}),
  ${NOTE('When Co-driver is off', 'The button doesn’t show. An older page that still calls it gets “Co-driver is off” and nothing is sent. Every refusal above is decided before anything goes to Claude, except Couldn’t answer.')}`);

// 10–12. Phone: the button, the chat full screen, the limit -----------------------------------------------------------------
const PHONE_BUBBLE = shell('it', crumbs('IT tasks', 'Help'), `h('div', { className: 'pstack' },
  h(U.PageHeader, { title: 'H-0021', badge: ${BADGE('warning', 'Waiting for IT')}, actions: h(U.Button, { size: 'sm', icon: 'circle-check' }, 'Mark done') }),
  h(U.Card, { title: 'Jordan Lee · Team Falcon' }, h('p', { className: 'small', style: { margin: 0 } }, 'ringcentral app wont let me in since morning, says too many attempts'), h('div', { style: { maxWidth: 160, marginTop: 8 } }, h(U.PhotoCard, { label: 'Screenshot' }))),
  h(U.Textarea, { label: 'Message', rows: 3, value: '' }),
  h(U.Button, { icon: 'send' }, 'Send'),
  h('p', { className: 'small muted', style: { margin: '0 0 72px' } }, 'On a phone the button is a round icon above the page’s own buttons; the page leaves room for it at the bottom.')),
  ${FAB(null, true)}`);
const PHONE = CHAT(CTX('Reading H-0021', 'Masked, no names · 1 screenshot ticked'),
  [ME('What might be wrong?'), BOT(`${SECT('What might be wrong', `h('div', { className: 'stack-sm' }, ${CAUSE('Sign-in locked after too many tries (the screenshot shows it).', 'warning', 'Most likely')}, ${CAUSE('The app keeps an old password.', 'neutral', 'Possible')})`)},
    ${SECT('Steps to try', `h('div', { className: 'stack-sm' }, ${WHO_FIRST}, ${OL(['RingCentral Admin › Users › Security: Unlock.', 'They quit the app and choose Sign in with Google.', 'Still failing: clear the app’s cache.'])})`)},
    ${SECT('Similar tickets', SIM('H-0009', 'Dec 3', 'rc app says too many attempts', 'Fixed: unlocked'))}`, { meta: 'about $0.06', save: 'Save as a note' })],
  FOOT('Masked · never type passwords · 3 of 40 today'), true);
const PHONE_LIMIT = CHAT(CTX('Reading H-0021', 'Masked, no names'),
  [ME('What might be wrong?'), STATE('Month’s limit reached', 'warning', P('This month’s 300 Co-driver questions are used. Ask an administrator to raise the limit in Settings › Claude. Nothing was sent.'))],
  FOOT('The box stays off until the limit is raised or the month turns', { off: true }), true);

module.exports = [
  page('CoDriverBubbleScreen', 1440, 900, 'The Co-driver button floats in the corner of every page IT and administrators open; nothing is read until you ask', BUBBLE),
  page('CoDriverAskScreen', 1440, 1000, 'Opened on a ticket: what it will read, suggestions, and the ticket’s screenshots ticked one at a time', OPEN),
  page('CoDriverTicketScreen', 1440, 1000, 'Answered on a ticket: what might be wrong, steps (with Check who it is first), where to look, similar tickets, a follow-up', TICKET),
  page('CoDriverGeneralScreen', 1440, 1000, 'No ticket open: a how-to answered from the checked guides, and a pasted screenshot read for that question only', GENERAL),
  page('CoDriverStepScreen', 1440, 1000, 'On a blocked checklist step: reads the step and the masked reason, never the person’s name', STEP),
  page('CoDriverPatternsScreen', 1440, 1000, 'Any patterns this week? from requests numbered 1, 2… with no names, linked back to the real tickets', PATTERNS),
  page('CoDriverWhatReadScreen', 1440, 820, 'What Claude read: the exact masked text, no names, never stored', WHAT),
  page('CoDriverSettingsScreen', 1440, 1250, 'Settings › Claude › Co-driver: off to start, screenshots apart, monthly and daily limits, use, cost and how Anthropic handles it', SETTINGS),
  page('CoDriverStatesScreen', 1440, 1250, 'Every state in the chat: thinking, couldn’t answer, limits, not connected, the ticket changed, a password, full, another ticket, a picture refused', STATES),
  page('CoDriverPhoneBubbleScreen', 390, 900, 'On a phone: a round button above the page’s own buttons', PHONE_BUBBLE),
  page('CoDriverPhoneScreen', 390, 900, 'On a phone the chat opens full screen', PHONE),
  page('CoDriverPhoneLimitScreen', 390, 700, 'On a phone: the month’s limit reached, the box off', PHONE_LIMIT),
];
