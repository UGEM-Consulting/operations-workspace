// Section 81 (drawn Dec 17, 2026, revised after its design review the same day, for approval): Co-driver for IT, part 2 — what
// section 76 left for later: streaming, reasons for Not useful, guides per request kind and Save as a guide, tick-offs and Copy on
// steps, Quick or Careful thinking, reply drafts in the asker's language, live read-only checks, and Co-driver for staff ("Ask IT how").
// Rules sheet: docs/workflow/sheets/section-81-co-driver-part-2.md. Fictional people only; the signed-in IT person is Morgan Ellis.
// The user's decision of Dec 17 (section 80, M-8): no cost on an answer; cost shows only in Settings › Claude, for administrators.
const base = require('./pages87.cjs')[0];
const PRE = base.pre;
const STYLE = base.style
  + '.steps2{display:grid;gap:var(--space-1)}.step2{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:var(--space-2);align-items:start;padding:var(--space-1) var(--space-2);border-radius:var(--radius-sm)}.step2:hover{background:var(--muted)}'
  + '.step2.done .uo-checkbox__label,.step2.done label{text-decoration:line-through;color:var(--muted-foreground)}'
  + '.writing{display:flex;align-items:center;gap:var(--space-2);font:400 13px/18px var(--font-sans);color:var(--muted-foreground)}'
  + '.ghostsect{display:grid;gap:var(--space-2);opacity:.55}'
  + '.reasons{display:grid;gap:var(--space-2);padding:var(--space-3);border:1px solid var(--border);border-radius:var(--radius-md);background:var(--card)}.reasons .opts{display:flex;flex-wrap:wrap;gap:var(--space-2)}'
  + '.checks{display:grid;gap:var(--space-1);padding:var(--space-2) var(--space-3);border:1px solid var(--border);border-radius:var(--radius-md);background:var(--card)}.checks .r{display:grid;grid-template-columns:7rem minmax(0,1fr);gap:var(--space-2);font:400 12px/17px var(--font-sans)}.checks .hd{display:flex;justify-content:space-between;align-items:center;gap:var(--space-2);font:400 12px/17px var(--font-sans)}'
  + '.unfinished{display:flex;align-items:center;gap:var(--space-2);padding:var(--space-2) var(--space-3);border-radius:var(--radius-sm);background:var(--muted);font:500 13px/18px var(--font-sans)}'
  + '.replybox{display:grid;gap:var(--space-2)}.draftmark{display:inline-flex;align-items:center;gap:var(--space-2);font:500 12px/16px var(--font-sans);color:var(--primary)}'
  + '.grid2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:var(--space-4);align-items:start}'
  + '.bars{display:grid;gap:var(--space-2)}.bar{display:grid;grid-template-columns:minmax(10rem,14rem) minmax(0,1fr) 3rem;gap:var(--space-3);align-items:center;font:400 13px/18px var(--font-sans)}.bar .track{height:var(--space-2);border-radius:999px;background:var(--muted);overflow:hidden}.bar .fill{height:100%;background:var(--primary)}';
const G = 'Co-driver for IT, part 2';
const page = (name, width, height, subtitle, body) => ({ name, group: G, width, height, subtitle, body, style: STYLE, pre: PRE });
const esc = text => String(text).replace(/'/g, '’');
const crumbs = (...labels) => `[${labels.map(label => `{ label: '${esc(label)}' }`).join(', ')}]`;
const shell = (active, crumb, body, who = 'sections: ADM_NAV, user: BEKA') => `h(Shell, { active: '${active}', ${who}, crumbs: ${crumb} },
  ${body})`;
const NOTE = (title, text) => `h('div', { className: 'stack-sm' }, h('h3', null, '${esc(title)}'), h('p', { className: 'small muted' }, '${esc(text)}'))`;
const BADGE = (tone, label) => `h(U.Badge, { tone: '${tone}', dot: true }, '${esc(label)}')`;
const BTN = (label, variant = 'outline', icon) => `h(U.Button, { size: 'sm', variant: '${variant}'${icon ? `, icon: '${icon}'` : ''} }, '${esc(label)}')`;
const ICONBTN = (icon, label) => `h(U.Button, { size: 'sm', variant: 'ghost', icon: '${icon}', 'aria-label': '${esc(label)}', title: '${esc(label)}' })`;
const UL = items => `h('ul', null, ${items.map(i => `h('li', null, '${esc(i)}')`).join(', ')})`;
const P = text => `h('p', null, '${esc(text)}')`;
const SECT = (title, body, right) => `h('div', { className: 'sect' }, ${right ? `h('div', { className: 'row', style: { justifyContent: 'space-between' } }, h('h4', null, '${esc(title)}'), ${right})` : `h('h4', null, '${esc(title)}')`}, ${body})`;
const CAUSE = (text, tone, sure) => `h('div', { className: 'cause' }, h('p', null, '${esc(text)}'), ${BADGE(tone, sure)})`;
const WHO_FIRST = `h('div', { className: 'who' }, h(U.Icon, { name: 'shield-alert' }), 'Check who it is first: call them on the number in their record before you unlock or reset anything.')`;
// Part 4: each step a checkbox (the whole row; this tab only) with Copy.
const STEPS = (items, done = []) => `h('div', { className: 'steps2' }, ${items.map((text, i) => `h('div', { className: 'step2${done.includes(i) ? ' done' : ''}' }, h(U.Checkbox, { label: '${i + 1}. ${esc(text)}', checked: ${done.includes(i)} }), ${ICONBTN('copy', `Copy step ${i + 1}`)})`).join(', ')})`;
const ME = text => `h('div', { className: 'me' }, '${esc(text)}')`;
const MENU = `h(U.DropdownMenu, { triggerLabel: 'More', items: [{ label: 'Draft a reply', icon: 'message-circle' }, { label: 'Save as a guide', icon: 'file-text' }, { label: 'Ask again, more carefully', icon: 'rotate-ccw' }, { label: 'Copy steps', icon: 'copy' }] })`;
const ACTS = ({ save, more = true, useful = true, read = true, extra }) => `h('div', { className: 'acts' }, ${extra ? `${extra}, ` : ''}${save ? `${BTN(save, 'ghost', 'file-pen-line')}, ` : ''}${useful ? `${ICONBTN('check', 'Useful')}, ${ICONBTN('x', 'Not useful')}` : 'null'}${read ? `, ${BTN('What Claude read', 'ghost', 'eye')}` : ''}${more ? `, ${MENU}` : ''})`;
const BOT = (body, { meta, acts = {} } = {}) => `h('div', { className: 'bot' }, ${body}${meta ? `, h('span', { className: 'meta' }, '${esc(meta)}')` : ''}${acts ? `, ${ACTS(acts)}` : ''})`;
const CTX = (chip, note, extra) => `h('div', { className: 'chat__ctx' }, ${chip ? `h('div', null, h('span', { className: 'chip' }, h(U.Icon, { name: 'eye' }), h('span', null, '${esc(chip)}'), h('span', { className: 'chipx', role: 'button', tabIndex: 0, 'aria-label': 'Don’t read this page' }, h(U.Icon, { name: 'x' })))), ` : ''}h('p', null, '${esc(note)}')${extra ? ', ' + extra : ''})`;
const FOOT = (note, { off, placeholder = 'Ask about this ticket, or anything IT…', send = 'Ask', picture = true } = {}) => `h('div', { className: 'chat__foot' }, h('div', { className: 'compose${off ? ' off' : ''}' }, h('span', { className: 'ph' }, '${esc(placeholder)}'), ${picture ? `${ICONBTN('image', 'Paste or add a screenshot')}, ` : ''}h(U.Button, { size: 'sm', icon: 'send', 'aria-label': '${send}', disabled: ${!!off} })), h('p', null, '${esc(note)}'))`;
const CHAT = (ctx, messages, foot, { phone, sub = 'Claude · suggests, you decide' } = {}) => `h('section', { className: 'chat${phone ? ' phone' : ''}', 'aria-label': 'Co-driver' },
  h('div', { className: 'chat__head' }, h('span', { className: 'mark' }, h(U.Icon, { name: 'co-driver' })), h('div', { className: 't' }, h('b', null, 'Co-driver'), h('span', null, '${esc(sub)}')), ${ICONBTN('rotate-ccw', 'New conversation')}, ${phone ? '' : `${ICONBTN('chevron-down', 'Minimise')}, `}${ICONBTN('x', 'Close')}),
  ${ctx},
  h('div', { className: 'chat__body' }, ${messages.join(', ')}),
  ${foot})`;

const TICKET_PAGE = (num, title, who, group, lines, about, reply = '') => `h(U.PageHeader, { title: '${num} · ${esc(title)}', badge: ${BADGE('warning', 'Waiting for IT')}, actions: [h(U.Button, { key: 'd', icon: 'circle-check' }, 'Mark done')] }),
  h('div', { className: 'two', style: { paddingRight: 470 } },
    h('div', { className: 'stack' }, h(U.Card, { title: 'Conversation' }, h(U.Timeline, { items: [${lines.map(([t, b, time]) => `{ title: '${esc(t)}', body: '${esc(b)}', time: '${time}' }`).join(', ')}] }))${reply ? `, ${reply}` : ''}),
    h('div', { className: 'stack' }, h(U.Card, { title: 'Who' }, h(U.Person, { name: '${esc(who)}', secondary: 'Dispatcher · ${esc(group)}' })), h(U.Card, { title: 'Ticket' }, h(U.DescriptionList, { layout: 'rows', items: [{ label: 'About', value: '${esc(about)}' }, { label: 'Due', value: 'Today 1:12 PM' }] }))))`;
const H21_LINES = [['Jordan Lee in Team Falcon', 'ringcentral app wont let me in since morning, says too many attempts', '9:12 AM'], ['Jordan Lee', 'Screenshot', '9:13 AM'], ['Morgan Ellis · internal note', 'Called Jordan at 9:30, confirmed it was them.', '9:30 AM']];
const H21 = (reply, overlay) => TICKET_PAGE('H-0021', 'RingCentral app won’t sign in', 'Jordan Lee', 'Team Falcon', H21_LINES, 'RingCentral', reply) + (overlay ? `, ${overlay}` : '');
const H22 = TICKET_PAGE('H-0022', 'Can’t open load board', 'Riley Shaw', 'Team Hawk', [['Riley Shaw in Team Hawk', 'dat keeps logging me out', '10:02 AM'], ['Riley Shaw', 'Screenshot', '10:02 AM']], 'Load board');
const H27_LINES = [['Aziz Karimov in Team Hawk', 'не могу зайти в почту, пишет аккаунт заблокирован', '10:41 AM'], ['Aziz Karimov', 'с утра так, телефон новый', '10:43 AM']];
const H27 = reply => TICKET_PAGE('H-0027', 'Can’t sign in to email', 'Aziz Karimov', 'Team Hawk', H27_LINES, 'Email', reply);
const CAUSES = `${SECT('What might be wrong', `h('div', { className: 'stack-sm' },
    ${CAUSE('Their RingCentral sign-in is locked after too many tries: the screenshot shows “Too many attempts. Try again later.”', 'warning', 'Most likely')},
    ${CAUSE('The app keeps the password from before they signed in with Google, so each start fails again.', 'neutral', 'Possible')})`)}`;
const STEP_TEXT = ['RingCentral Admin › Users › the user › Security: if it says Locked, press Unlock.', 'Ask them to quit the app, open it again and choose Sign in with Google (our guide “RingCentral”).', 'Still failing: Settings › Clear cache in the app, then sign in again.'];
const READ = 'Read the ticket, account states, 1 guide, 2 similar tickets and 1 screenshot';

// 1. Streaming: each cause and each step shows once it is complete -------------------------------------------------------------
const STREAM = shell('it', crumbs('IT', 'IT tasks', 'H-0021'), `${H21()},
  ${CHAT(CTX('Reading H-0021 · RingCentral app won’t sign in', 'Masked, no names · 1 screenshot ticked'),
    [ME('What might be wrong?'), `h('div', { className: 'bot' }, ${CAUSES},
      ${SECT('Steps to try', `h('div', { className: 'stack-sm' }, ${WHO_FIRST}, ${STEPS(STEP_TEXT.slice(0, 2))})`)},
      h('div', { className: 'ghostsect', 'aria-hidden': true }, h(U.Skeleton, { width: '85%' }), h(U.Skeleton, { width: '55%' })),
      h('div', { className: 'writing', role: 'status' }, h(U.Spinner ? U.Spinner : 'span', null), 'Writing…'),
      h('div', { className: 'acts' }, ${BTN('Stop', 'ghost', 'x')}))`],
    FOOT('Masked before sending · never type passwords · 4 of 40 today', { off: true }))},
  h('div', { style: { position: 'fixed', left: 280, bottom: 24, width: 520 } }, ${NOTE('As it is written', 'Each cause and each step shows once it is complete, never half a sentence. Stop before anything showed gives the question back; Stop after keeps what showed, marked unfinished, and the question counts.')})`);

// 2. Answered, with a checkbox and Copy on each step, and the answer's More menu ----------------------------------------------
const TICKS = shell('it', crumbs('IT', 'IT tasks', 'H-0021'), `${H21()},
  ${CHAT(CTX('Reading H-0021 · RingCentral app won’t sign in', 'Masked, no names · 1 screenshot ticked'),
    [ME('What might be wrong?'), BOT(`${CAUSES},
      ${SECT('Steps to try · 1 of 3 done', `h('div', { className: 'stack-sm' }, ${WHO_FIRST}, ${STEPS(STEP_TEXT, [0])})`, BTN('Copy steps', 'ghost', 'copy'))},
      ${SECT('Where to look', UL(['RingCentral Admin › Users › the user › Security.', 'Accounts register › the person (RingCentral Assigned, Google Active).']))}`,
      { meta: READ, acts: { save: 'Save as a note on H-0021' } })],
    FOOT('Ticks show how far you got, in this tab only · 4 of 40 today'))},
  h('div', { style: { position: 'fixed', left: 280, bottom: 24, width: 520 } }, ${NOTE('The answer’s More menu', 'Draft a reply (on a ticket, while Reply drafts is on), Save as a guide, Ask again, more carefully, and Copy steps. Ticks live with the conversation in this tab: New conversation, sign-out or closing the tab clears them. Copy copies a step as shown; nothing is kept.')})`);

// 3. Not useful: the reason is noted on one tap, a note optional ------------------------------------------------------------------
const REASONS = (labels, on) => `h('div', { className: 'opts', role: 'group', 'aria-label': 'Why wasn’t it useful?' }, ${labels.map(l => `h(U.Button, { size: 'sm', variant: '${l === on ? 'default' : 'outline'}', 'aria-pressed': ${l === on}${l === on ? ", icon: 'check'" : ''} }, '${esc(l)}')`).join(', ')})`;
const NOTUSEFUL = shell('it', crumbs('IT', 'IT tasks', 'H-0021'), `${H21()},
  ${CHAT(CTX('Reading H-0021 · RingCentral app won’t sign in', 'Masked, no names'),
    [ME('What might be wrong?'), `h('div', { className: 'bot' }, ${CAUSES},
      ${SECT('Steps to try', STEPS(STEP_TEXT))},
      h('span', { className: 'meta' }, '${READ}'),
      h('div', { className: 'reasons' }, h('b', { className: 'small' }, 'Why wasn’t it useful?'), ${REASONS(['Wrong', 'Didn’t fix it', 'Missed what’s on the page', 'Unsafe step', 'Too long'], 'Didn’t fix it')},
        h('div', { className: 'row' }, h(U.Icon, { name: 'check' }), h('span', { className: 'small' }, 'Noted for Is Claude helping?. Tap another reason to change it.')),
        h(U.Textarea, { label: 'Anything to add? (optional)', rows: 2, value: 'Unlock didn’t help, the lock was on the phone app.', description: 'Kept with this question, never sent to Claude. Up to 200 characters.' }),
        h('div', { className: 'row' }, ${BTN('Add the note', 'outline')})))`],
    FOOT('4 of 40 today'))}`);

// 4. Save as a guide, over the ticket; and IT guides with a guide for each kind of request ------------------------------------
const SAVEGUIDE = shell('it', crumbs('IT', 'IT tasks', 'H-0022'), `${H22},
  h('div', { className: 'dlgbg' }, h(U.Dialog, { title: 'Save as a guide: Load board', description: 'From Co-driver’s answer on H-0022, for every Load board request. It reaches checklists and Co-driver only once someone marks it checked.', open: true, confirmLabel: 'Save, not checked', cancelLabel: 'Cancel' },
    h('div', { className: 'stack' },
      h(U.Alert, { tone: 'info', title: 'The Load board guide already has 3 steps' }, 'Add these below them, or replace them.'),
      h(U.RadioGroup, { label: 'These steps', value: 'below', options: [{ value: 'below', label: 'Add below the guide’s steps' }, { value: 'replace', label: 'Replace the guide’s steps' }] }),
      h(U.Textarea, { label: 'Guide', rows: 6, value: '1. DAT account › Users › the person: check how many computers the seat is signed in on.\\n2. Sign the seat out everywhere, then ask them to sign in on one computer only.\\n3. If two people share a seat, Lists › Load board accounts: give one of them a seat of their own.' }),
      h('p', { className: 'small muted', style: { margin: 0 } }, 'Taken from Claude’s own answer, before names were put back, so it holds no names. Marked “From the Co-driver” until someone edits and checks it.'))))`);
const GUIDEROW = (label, state, tone, extra) => `{ g: '${esc(label)}', s: ${BADGE(tone, state)}, e: '${esc(extra)}' }`;
const GUIDES = shell('it', crumbs('IT', 'IT guides'), `h(U.PageHeader, { title: 'IT guides', description: 'How IT does each checklist step and each kind of help request, and how-tos for staff. Only checked guides show on checklists and are read by Co-driver.' }),
  h(U.Tabs, { label: 'Guides', value: 'help', items: [{ key: 'setup', label: 'Setup · 9 of 12' }, { key: 'removal', label: 'Removal · 7 of 9' }, { key: 'help', label: 'Help requests · 3 of 6' }, { key: 'staff', label: 'For staff · 2' }] }),
  h(U.Card, { flush: true }, h(U.Table, { caption: 'Help request guides', columns: [{ key: 'g', label: 'Kind of request' }, { key: 's', label: 'State' }, { key: 'e', label: 'Last change' }],
    rows: [${GUIDEROW('Email', 'Checked', 'success', 'Morgan Ellis · Dec 16')}, ${GUIDEROW('RingCentral', 'Checked', 'success', 'Morgan Ellis · Dec 15')}, ${GUIDEROW('Load board', 'Not checked', 'warning', 'From the Co-driver · Morgan Ellis · today')}, ${GUIDEROW('Device', 'No guide', 'neutral', '—')}, ${GUIDEROW('Sign-in', 'No guide', 'neutral', '—')}, ${GUIDEROW('Other', 'No guide', 'neutral', '—')}] })),
  ${NOTE('Read first on a ticket', 'On a ticket, the checked guide for its kind is the first guide Co-driver reads; the question’s words bring up to 2 more. For staff guides are written by IT for everyone and are the only thing Co-driver for staff reads.')}`);

// 5. Live read-only checks -----------------------------------------------------------------------------------------------------
const CHECKS = shell('it', crumbs('IT', 'IT tasks', 'H-0027'), `${H27()},
  ${CHAT(CTX('Reading H-0027 · Can’t sign in to email', 'Masked, no names · account states',
    `h('div', { className: 'checks', role: 'status' }, h('div', { className: 'hd' }, h('b', null, 'Checked now · 10:52 AM'), ${BTN('Check now', 'ghost', 'refresh-cw')}),
      h('div', { className: 'r' }, h('span', null, 'Google'), h('span', null, 'Suspended · 2-step off · last sign-in Dec 12, 4:10 PM')),
      h('div', { className: 'r' }, h('span', null, 'Load board seat'), h('span', null, 'DAT, active')),
      h('div', { className: 'r' }, h('span', null, 'RingCentral'), h('span', { className: 'muted' }, 'Not connected to the workspace: not checked')))`),
    [ME('Why can’t he get into email?'), BOT(`${SECT('What might be wrong', `h('div', { className: 'stack-sm' },
      ${CAUSE('Google suspended the account: the check just now says Suspended, and his last sign-in was Dec 12. Google suspends an account that signs in from a new phone without 2-step when it looks risky.', 'warning', 'Most likely')},
      ${CAUSE('An administrator suspended it by hand (a leave or a removal).', 'neutral', 'Possible')})`)},
      ${SECT('Steps to try', `h('div', { className: 'stack-sm' }, ${WHO_FIRST}, ${STEPS(['IT tasks: make sure there is no open removal or leave for him before you do anything.', 'Admin console › Users › the user › Reactivate.', 'Ask him to turn on 2-step on the new phone (our guide “Email”).'])})`)}`,
      { meta: 'Read the ticket, the check at 10:52 AM and 1 guide', acts: { save: 'Save as a note on H-0027' } })],
    FOOT('A check reads Google now and keeps nothing · at most once every 5 minutes per ticket · 9 of 40 today'))},
  h('div', { style: { position: 'fixed', left: 280, bottom: 24, width: 520 } }, ${NOTE('What a check sends', 'States and a time only: Active, Suspended, Archived or Not found; 2-step on or off; the last sign-in. Never the address. It runs only when you press Check now, while Live checks is on, and goes with your next question only if the chip is still there (× leaves it out).')})`);

// 6. Reply drafts in the asker's language ---------------------------------------------------------------------------------------
const REPLY_BOX = `h(U.Card, { title: 'Reply to Aziz in Team Hawk' }, h('div', { className: 'replybox' },
  h('span', { className: 'draftmark' }, h(U.Icon, { name: 'co-driver' }), 'Draft from the Co-driver · Russian, the language of his last message · not sent'),
  h(U.Textarea, { label: 'Message', rows: 5, value: 'Азиз, ваш аккаунт Google временно заблокирован из-за входа с нового телефона. Я его восстановил. Войдите снова и включите двухэтапную проверку на новом телефоне — я пришлю инструкцию. Если не получится, напишите сюда.' }),
  h('div', { className: 'row', style: { justifyContent: 'space-between', flexWrap: 'wrap' } }, h('div', { className: 'row' }, ${BTN('Rewrite in Kyrgyz', 'ghost', 'rotate-ccw')}, ${BTN('Rewrite in English', 'ghost', 'rotate-ccw')}), h('div', { className: 'row' }, ${BTN('Discard draft', 'ghost')}, h(U.Button, { icon: 'send' }, 'Send'))),
  h('p', { className: 'small muted', style: { margin: 0 } }, 'Read it before you send: it goes to Telegram as your reply. Each rewrite is one more question. If the box already had your words, Co-driver asks first: Replace them, or Add below.')))`;
const REPLY = shell('it', crumbs('IT', 'IT tasks', 'H-0027'), `${H27(REPLY_BOX)},
  ${CHAT(CTX('Reading H-0027 · Can’t sign in to email', 'Masked, no names'),
    [ME('Why can’t he get into email?'), BOT(`${P('Google suspended the account after a sign-in from a new phone without 2-step. Reactivate it, then ask him to turn on 2-step.')}`, { meta: 'Read the ticket and 1 guide', acts: { save: 'Save as a note on H-0027' } }),
     `h('div', { className: 'bot' }, h('div', { className: 'row' }, h(U.Icon, { name: 'circle-check' }), h('b', { className: 'small' }, 'Draft a reply: in the reply box')), h('p', { className: 'small muted' }, 'Written in Russian from this answer and his last 2 messages, masked; names put back by the workspace. Never sent by itself.'), ${ACTS({ more: false })})`],
    FOOT('A draft is never sent by itself · 10 of 40 today'))}`);

// 7. Settings › Claude in section 78's layout, the Co-driver cards with the new switches ----------------------------------------
const settings78 = require('./pages89.cjs').find(p => p.name === 'SettingsClaudeScreen');
const sq = text => `'${esc(text)}'`;
const USE = (name, text, on, month, cost, extra = '') => `h('li', null,
          h('div', { className: 'colsm' }, h(U.Switch, { label: ${sq(name)}, description: ${sq(text)}, checked: ${on} })${extra}),
          h('div', { className: 'm' }, h('b', null, ${sq(month[0])}), ${sq(month[1])}),
          h('div', { className: 'm' }, h('b', null, ${sq(cost[0])}), ${sq(cost[1])}))`;
const LIM = (label, value, hint) => `h('div', { style: { minWidth: '260px' } }, h(U.Input, { label: ${sq(label)}, inputMode: 'numeric', value: '${value}'${hint ? `, hint: ${sq(hint)}` : ''}, width: 'sm' }))`;
const CD_CARDS = `h(U.Card, { title: 'Co-driver', description: 'The floating assistant, for IT specialists and administrators.', flush: true },
        h('ul', { className: 'uses' }, ${[
          USE('Co-driver', 'Shows the Co-driver button on every page for IT. Off: the button doesn’t show.', true, ['112', 'this month'], ['$4.38', 'real cost, about $0.04 each'],
            `, h('div', { style: { paddingLeft: '52px', paddingTop: '8px' } }, h(U.RadioGroup, { label: 'Thinking', value: 'quick', options: [{ value: 'quick', label: 'Quick', description: 'As now.' }, { value: 'careful', label: 'Careful', description: 'Thinks longer: about twice the cost and a few seconds slower, so the same monthly limit can cost about $9 instead of $4.50.' }] }))`),
          USE('Screenshots', 'IT may tick a ticket’s screenshot or paste one, for one question. Hiding can’t cover what a picture shows.', true, ['23', 'this month'], ['$0.21', 'about $0.01 more each']),
          USE('Live checks', 'Check now on a ticket reads Google for the asker at that moment: Active, Suspended, Archived or Not found, 2-step, the last sign-in. Sent as states and a time, never the address. New: needs approval.', false, ['0', 'this month'], ['—', 'no Claude cost']),
          USE('Reply drafts', 'Draft a reply on a ticket: Claude’s answer and the asker’s last 3 messages, masked, for a reply in their language. Never sent by itself. New: needs approval.', false, ['0', 'this month'], ['$0.00', 'about $0.01 each'])].join(',\n        ')}),
        h('div', { className: 'sub' }, ${LIM('Questions a month', '300')}, ${LIM('Each person a day', '40', 'Resets at midnight Eastern.')}, h('p', { className: 'foot' }, 'Marked this month: 61 useful, 9 not.'), h(U.Button, { size: 'sm', variant: 'ghost', iconRight: 'chevron-right' }, 'Is Claude helping?'))),
    h(U.Card, { title: 'Co-driver for staff', description: '“Ask IT how” for dispatch managers, team leads, supports, Safety and claims: how-to questions answered from IT’s checked guides for staff. New: needs approval.', flush: true },
        h('ul', { className: 'uses' }, ${USE('Co-driver for staff', 'Off to start. Sends only the question and earlier ones in the conversation, masked, and the checked guides for staff; never a record, a ticket, a page or who is asking.', false, ['0', 'this month'], ['$0.00', 'about $0.02 each'])}),
        h('div', { className: 'sub' }, ${LIM('Questions a month', '200', 'Apart from IT’s.')}, ${LIM('Each person a day', '10')})),
`;
const b78 = settings78.body, from = b78.indexOf("    h(U.Card, { title: 'Co-driver'"), to = b78.indexOf("    h('div', { className: 'savebar'");
if (from < 0 || to < 0) throw new Error('Section 78’s Claude page changed: update pages92');
const SETTINGS = b78.slice(0, from) + CD_CARDS + b78.slice(to).replace("'2 changes not saved'", "'1 change not saved'");

// 8. Is Claude helping? by reason, by page and by thinking ------------------------------------------------------------------------
const BAR = (label, n, of) => `h('div', { className: 'bar' }, h('span', null, '${esc(label)}'), h('div', { className: 'track' }, h('div', { className: 'fill', style: { width: '${Math.round((n / of) * 100)}%' } })), h('span', null, '${n}'))`;
const HELPING = shell('settings', crumbs('Admin', 'Settings', 'Claude', 'Is Claude helping?'), `h(U.PageHeader, { title: 'Is Claude helping?', description: 'December · Co-driver for IT. What was asked and answered is never kept; only the marks, reasons and the notes left with Not useful.' }),
  h('div', { className: 'grid2' },
    h(U.Card, { title: 'Not useful, by reason', description: '9 of 70 marked' }, h('div', { className: 'bars' }, ${BAR('Didn’t fix it', 4, 9)}, ${BAR('Wrong', 3, 9)}, ${BAR('Too long', 2, 9)}, ${BAR('Missed what’s on the page', 0, 9)}, ${BAR('Unsafe step', 0, 9)})),
    h(U.Card, { title: 'By page', description: 'Useful out of those marked' }, h(U.Table, { caption: 'By page', columns: [{ key: 'p', label: 'Asked on' }, { key: 'q', label: 'Questions' }, { key: 'u', label: 'Useful' }],
      rows: [{ p: 'A ticket', q: '71', u: '88%' }, { p: 'A checklist step', q: '18', u: '80%' }, { p: 'The Help list (patterns)', q: '6', u: '100%' }, { p: 'No page', q: '17', u: '75%' }] }))),
  h(U.Card, { title: 'Quick or Careful', description: 'Useful out of those marked, and the average real cost of a question' }, h(U.Table, { caption: 'By thinking', columns: [{ key: 't', label: 'Thinking' }, { key: 'q', label: 'Questions' }, { key: 'u', label: 'Useful' }, { key: 'c', label: 'Each' }],
    rows: [{ t: 'Quick', q: '98', u: '84%', c: '$0.037' }, { t: 'Careful', q: '14', u: '92%', c: '$0.071' }] })),
  h(U.Card, { title: 'Notes left with Not useful', description: 'Kept 13 months with the question; never sent to Claude.' }, h(U.Table, { caption: 'Notes', columns: [{ key: 'd', label: 'When' }, { key: 'p', label: 'Page' }, { key: 'r', label: 'Reason' }, { key: 'n', label: 'Note' }],
    rows: [{ d: 'Dec 17', p: 'H-0021', r: 'Didn’t fix it', n: 'Unlock didn’t help, the lock was on the phone app.' }, { d: 'Dec 16', p: 'Setup › RingCentral', r: 'Wrong', n: 'We don’t buy numbers without the GM.' }] }))`);

// 9. Co-driver for staff: Ask IT how, with Send to IT on every answer -------------------------------------------------------------
const STAFF_ACTS = extra => `h('div', { className: 'acts' }, ${extra ? `${extra}, ` : ''}h(U.Button, { size: 'sm', variant: 'outline', icon: 'send' }, 'Send to IT'), ${ICONBTN('check', 'Useful')}, ${ICONBTN('x', 'Not useful')})`;
const SBOT = (body, meta, sent) => `h('div', { className: 'bot' }, ${body}${meta ? `, h('span', { className: 'meta' }, '${esc(meta)}')` : ''}, ${sent ? `h('div', { className: 'row' }, h(U.Icon, { name: 'circle-check' }), h('b', { className: 'small' }, '${esc(sent)}'))` : STAFF_ACTS()})`;
const STAFF_PAGE = `h(U.PageHeader, { title: 'Dispatchers', description: 'Team Falcon and Team Hawk · 14 active' }),
  h('div', { style: { paddingRight: 470 } }, h(U.Card, { flush: true }, h(U.Table, { caption: 'Dispatchers', columns: [{ key: 'n', label: 'Name' }, { key: 't', label: 'Team' }, { key: 's', label: 'Status' }],
    rows: [{ n: 'Jordan Lee', t: 'Falcon', s: ${BADGE('success', 'Active')} }, { n: 'Riley Shaw', t: 'Hawk', s: ${BADGE('success', 'Active')} }, { n: 'Aziz Karimov', t: 'Hawk', s: ${BADGE('success', 'Active')} }] })))`;
const STAFF = shell('dispatchers', crumbs('Dispatch', 'Dispatchers'), `${STAFF_PAGE},
  ${CHAT(CTX(null, 'Ask how to do something with email, RingCentral, load boards or the workspace. Only your question (masked) and IT’s guides for staff are read: never this page or any record.'),
    [ME('как настроить RingCentral на новом телефоне?'), SBOT(`${P('Из инструкции IT «RingCentral на телефоне»:')}, ${STEPS(['Установите RingCentral из App Store или Google Play.', 'Нажмите Sign in with Google и войдите рабочей почтой.', 'Разрешите микрофон и уведомления.'])}`, 'Answered from 1 guide for staff'),
     ME('it asks for a code I don’t have'),
     SBOT(P('That code comes from your company Google account’s 2-step verification, which only IT can reset. Send this to IT and they’ll pick it up.'), null, 'Sent to IT as H-0031 at 2:14 PM'),
     `h('div', { className: 'bot' }, h('p', { className: 'small muted' }, 'Your question went to IT as your request, with what Co-driver told you as a note only IT sees. IT answers in Telegram if yours is linked; if not, IT calls or emails you (the request says so).'))`],
    FOOT('Never type passwords or codes · 3 of 10 today', { placeholder: 'Ask IT how…', picture: false }), { sub: 'Ask IT how · Claude' })}`, 'sections: WS_NAV, user: MGR');

// 10. States of part 2 ------------------------------------------------------------------------------------------------------------
const STATE = (badge, tone, body, acts) => `h('div', { className: 'bot' }, h('div', { className: 'row', style: { justifyContent: 'space-between' } }, h('b', { className: 'small' }, 'Co-driver'), ${BADGE(tone, badge)}), ${body}${acts ? `, h('div', { className: 'acts' }, ${acts})` : ''})`;
const STATES = shell('it', crumbs('IT', 'IT tasks', 'H-0021'), `h(U.PageHeader, { title: 'Co-driver part 2: states', description: 'Each as it shows in the chat or on the page.' }),
  h('div', { className: 'states' },
    ${STATE('Stopped mid-answer', 'neutral', `h('div', { className: 'stack-sm' }, ${CAUSES}, h('div', { className: 'unfinished' }, h(U.Icon, { name: 'x' }), 'Stopped: this answer isn’t finished. It counts as a question.'))`, BTN('Ask again', 'outline', 'rotate-ccw'))},
    ${STATE('Check couldn’t read Google', 'warning', P('Google didn’t answer just now. Nothing was read; ask without it, or press Check now in a minute.'), BTN('Check now', 'outline', 'refresh-cw'))},
    ${STATE('Checked recently', 'info', P('Read 2 minutes ago: Suspended · 2-step off. A new check is possible from 10:57 AM.'))},
    ${STATE('Not checked', 'neutral', P('No company email is recorded for Aziz, so there is nothing to read in Google. RingCentral isn’t connected to the workspace.'))},
    ${STATE('Key refused', 'warning', P('Not checked: this MC’s Google key was refused. Settings › Google Workspace says what to do.'))},
    ${STATE('Not found in Google', 'info', P('Checked now · 10:52 AM: no Google account with his company email. It may have been deleted, or the email in his record is wrong.'))},
    ${STATE('Couldn’t draft', 'warning', P('Claude didn’t write the draft. The reply box is as you left it; this try counts as a failed question.'), BTN('Try again', 'outline', 'rotate-ccw'))},
    ${STATE('Your words in the reply box', 'info', P('The reply box already has your words. Put the draft in their place, or below them?'), `${BTN('Add below', 'outline')}, ${BTN('Replace', 'ghost')}`)},
    ${STATE('Guide changed meanwhile', 'warning', P('Someone changed the Load board guide while you were saving. Reload to see their words, then save yours again.'), BTN('Reload', 'outline', 'rotate-ccw'))},
    ${STATE('Careful, over the limit', 'warning', P('You’ve asked today’s 40. Asking again more carefully counts as a question too. It resets at midnight US Eastern.'))},
    ${STATE('Staff: limit for today', 'warning', P('You’ve asked today’s 10. Send it to IT instead, or ask tomorrow.'), BTN('Send to IT', 'outline', 'send'))},
    ${STATE('Staff: already sent', 'info', P('This was sent to IT as H-0031 at 2:14 PM. IT will answer you there.'))}),
  ${NOTE('An older API', 'The web asks the API what it can do: an older one never streams (the whole answer shows at once), has no reasons (Useful and Not useful only), and no Check now, Draft a reply or Save as a guide. Nothing breaks.')}`);

// 11–12. Phone ---------------------------------------------------------------------------------------------------------------------
const PHONE_MENU = `h(U.DropdownMenu, { triggerLabel: 'More', items: [{ label: 'Save as a note', icon: 'file-pen-line' }, { label: 'What Claude read', icon: 'eye' }, { label: 'Draft a reply', icon: 'message-circle' }, { label: 'Save as a guide', icon: 'file-text' }, { label: 'Ask again, more carefully', icon: 'rotate-ccw' }] })`;
const PHONE = CHAT(CTX('Reading H-0021', 'Masked, no names'),
  [ME('What might be wrong?'), `h('div', { className: 'bot' }, ${SECT('What might be wrong', `h('div', { className: 'stack-sm' }, ${CAUSE('Sign-in locked after too many tries.', 'warning', 'Most likely')})`)},
    ${SECT('Steps · 2 of 3 done', `h('div', { className: 'stack-sm' }, ${WHO_FIRST}, ${STEPS(['RingCentral Admin › Users › Security: Unlock.', 'They quit the app and choose Sign in with Google.', 'Still failing: clear the app’s cache.'], [0, 1])})`, BTN('Copy steps', 'ghost', 'copy'))},
    h('div', { className: 'acts' }, ${ICONBTN('check', 'Useful')}, ${ICONBTN('x', 'Not useful')}, ${PHONE_MENU}))`],
  FOOT('Masked · never type passwords · 4 of 40 today'), { phone: true });
const STAFF_PHONE = CHAT(CTX(null, 'Only your question and IT’s guides for staff are read.'),
  [ME('how do I reset my email password?'), SBOT(`${P('From IT’s guide “Reset my Google password”:')}, ${STEPS(['Open accounts.google.com on your phone and press Forgot password.', 'Google sends a code to your recovery phone. Never share it with anyone, IT included.', 'No recovery phone? Send this to IT.'])}`, 'Answered from 1 guide for staff')],
  FOOT('Never type passwords or codes · 1 of 10 today', { placeholder: 'Ask IT how…', picture: false }), { phone: true, sub: 'Ask IT how · Claude' });

module.exports = [
  page('CoDriver2StreamScreen', 1440, 1000, 'Part 1: the answer appears as Claude writes it, each cause and step once complete; Stop until it ends', STREAM),
  page('CoDriver2TicksScreen', 1440, 1000, 'Part 4: each step a checkbox (this tab only) with Copy, Copy steps, and the answer’s More menu', TICKS),
  page('CoDriver2NotUsefulScreen', 1440, 1000, 'Part 2: Not useful notes the reason on one tap; a note is optional; never sent to Claude', NOTUSEFUL),
  page('CoDriver2SaveGuideScreen', 1440, 1000, 'Part 3: Save as a guide opens over the ticket, for that kind of request, not checked until someone checks it', SAVEGUIDE),
  page('CoDriver2GuidesScreen', 1440, 900, 'Part 3: IT guides gains Help requests (one per kind) and For staff', GUIDES),
  page('CoDriver2ChecksScreen', 1440, 1000, 'Part 7 (new AI use): Check now reads Google for the asker at that moment; sent as states and a time, never an address', CHECKS),
  page('CoDriver2ReplyScreen', 1440, 1050, 'Part 6 (new AI use): Draft a reply in the asker’s language, into the reply box, never sent by itself', REPLY),
  { ...settings78, name: 'CoDriver2SettingsScreen', group: G, subtitle: 'Settings › Claude in section 78’s layout: Thinking Quick or Careful, Live checks, Reply drafts, and Co-driver for staff with its own limits', body: SETTINGS },
  page('CoDriver2HelpingScreen', 1440, 1000, 'Is Claude helping?: Not useful by reason, by page, Quick against Careful, and the notes left', HELPING),
  page('CoDriver2StaffScreen', 1440, 1050, 'Part 8 (new AI use): Co-driver for staff answers how-to questions from IT’s guides for staff, with Send to IT on every answer', STAFF),
  page('CoDriver2StatesScreen', 1440, 1300, 'Every new state: stopped mid-answer, checks, drafts, a guide changed meanwhile, the limits, staff', STATES),
  page('CoDriver2PhoneScreen', 390, 900, 'On a phone: checkboxes and Copy steps full screen; Save as a note and What Claude read move into More', PHONE),
  page('CoDriver2StaffPhoneScreen', 390, 820, 'Co-driver for staff on a phone: an answer from a guide for staff, with Send to IT', STAFF_PHONE),
];
