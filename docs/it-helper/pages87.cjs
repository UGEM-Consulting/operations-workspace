// Section 76 (drawn Dec 15, 2026, for approval): IT helper — help solving tickets and tasks, built together with section 68.
// Asked for by the user on Dec 15: suggestions, steps, where to look, what might be the issue, patterns, reading images. The
// helper answers only when IT presses it, reads masked text with no names, ticked screenshots only, and never acts.
// Fictional people only; the signed-in IT person is Morgan Ellis throughout.
const sec68 = require('./pages77.cjs')[0];
const PRE = sec68.pre;
const STYLE = sec68.style
  + '.ai h4{margin:0;font:600 13px/18px var(--font-sans);text-transform:none;color:var(--foreground)}'
  + '.ai .sect{display:grid;gap:6px}.ai .cause{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px;align-items:start}'
  + '.ai .who{display:flex;align-items:center;gap:6px;padding:6px 10px;border-radius:var(--radius-sm);background:color-mix(in srgb,var(--warning) 14%,var(--card));font:500 13px/18px var(--font-sans)}'
  + '.ai .sim{display:grid;gap:4px;padding:8px 10px;border:1px solid var(--border);border-radius:var(--radius-sm);background:var(--card)}.ai .sim b{font:600 13px/18px var(--font-sans)}.ai .sim span{font:400 13px/18px var(--font-sans);color:var(--muted-foreground)}'
  + '.ai .you{justify-self:end;max-width:80%;padding:6px 10px;border-radius:var(--radius-md);background:var(--muted);font:400 14px/20px var(--font-sans)}'
  + '.shot{display:grid;grid-template-columns:120px minmax(0,1fr);gap:12px;align-items:start;padding:10px;border:1px solid var(--border);border-radius:var(--radius-md);background:var(--card)}'
  + '.shot .img{height:80px;border-radius:var(--radius-sm);background:linear-gradient(135deg,var(--muted),color-mix(in srgb,var(--primary) 12%,var(--muted)));display:grid;place-items:center;color:var(--muted-foreground)}'
  + '.states{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:var(--space-4);align-items:start}'
  + '.pat{display:grid;gap:8px;padding:var(--space-3) var(--space-4);border:1px solid var(--border);border-radius:var(--radius-md);background:var(--card)}.pat .top{display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;align-items:center}.pat .top b{font:600 14px/20px var(--font-sans)}.pat p{margin:0;font:400 14px/20px var(--font-sans)}.pat .tix{display:flex;gap:6px;flex-wrap:wrap}'
  + '.pstack{display:flex;flex-direction:column;gap:var(--space-3);padding:var(--space-4);min-width:0;max-width:100%;box-sizing:border-box}'
  + '.pdlg{min-height:100%;display:grid;place-items:start center;padding:var(--space-3);background:var(--muted)}';
const G = 'IT helper';
const page = (name, width, height, subtitle, body) => ({ name, group: G, width, height, subtitle, body, style: STYLE, pre: PRE });
const esc = text => String(text).replace(/'/g, '’');
const crumbs = (...labels) => `[${labels.map(label => `{ label: '${esc(label)}' }`).join(', ')}]`;
const shell = (active, crumb, body) => `h(Shell, { active: '${active}', sections: ADM_NAV, user: BEKA, crumbs: ${crumb} },
  ${body})`;
const NOTE = (title, text) => `h('div', { className: 'stack-sm' }, h('h3', null, '${esc(title)}'), h('p', { className: 'small muted' }, '${esc(text)}'))`;
const BADGE = (tone, label) => `h(U.Badge, { tone: '${tone}', dot: true }, '${esc(label)}')`;
const BTN = (label, variant = 'outline', icon) => `h(U.Button, { size: 'sm', variant: '${variant}'${icon ? `, icon: '${icon}'` : ''} }, '${esc(label)}')`;
const OL = items => `h('ol', null, ${items.map(i => `h('li', null, '${esc(i)}')`).join(', ')})`;
const UL = items => `h('ul', null, ${items.map(i => `h('li', null, '${esc(i)}')`).join(', ')})`;
const SECT = (title, body) => `h('div', { className: 'sect' }, h('h4', null, '${esc(title)}'), ${body})`;
const CAUSE = (text, tone, sure) => `h('div', { className: 'cause' }, h('p', null, '${esc(text)}'), ${BADGE(tone, sure)})`;
const WHO_FIRST = `h('div', { className: 'who' }, h(U.Icon, { name: 'shield-alert' }), 'Check who it is first: call them on the number in their record before you unlock or reset anything.')`;
const SIM = (num, when, first, closed) => `h('div', { className: 'sim' }, h('b', null, '${esc(num)} · ${esc(when)}'), h('span', null, '“${esc(first)}” · ${esc(closed)}'))`;
const PANEL = (body, foot, actions, badge = 'From the IT helper · check before acting') => `h('div', { className: 'ai' },
  h('div', { className: 'ai__head' }, h('b', null, 'Help me solve this'), ${BADGE('info', badge)}),
  ${body},
  h('div', { className: 'ai__foot' }, h('span', null, '${esc(foot)}'), h('div', { className: 'row' }, ${actions})))`;
const FOLLOW = `h('div', { className: 'row', style: { alignItems: 'flex-end' } }, h('div', { style: { flex: 1 } }, h(U.Textarea, { label: 'Ask a follow-up', rows: 2, value: '', description: 'Masked like the ticket. 4 of 5 follow-ups left. Never type passwords.' })), ${BTN('Ask', 'outline', 'send')})`;
const ACTIONS = `${BTN('Save as a note', 'outline', 'file-pen-line')}, ${BTN('Useful', 'ghost', 'check')}, ${BTN('Not useful', 'ghost', 'x')}, ${BTN('What Claude read', 'ghost', 'eye')}`;

// The answer for H-0021, shared by the desktop and phone screens.
const ANSWER = `${SECT('What might be wrong', `h('div', { className: 'stack-sm' },
    ${CAUSE('Their RingCentral sign-in is locked after too many tries: the screenshot shows “Too many attempts. Try again later.”', 'warning', 'Most likely')},
    ${CAUSE('The app still has the password from before they started signing in with Google, so each start fails again.', 'neutral', 'Possible')},
    ${CAUSE('A RingCentral outage: unlikely, no other ticket about RingCentral today.', 'neutral', 'Unlikely')})`)},
  ${SECT('Steps to try', `h('div', { className: 'stack-sm' }, ${WHO_FIRST}, ${OL([
    'RingCentral Admin › Users › the user › Security: if it says Locked, press Unlock.',
    'Ask them to quit the app fully, open it again and choose Sign in with Google (our guide “RingCentral · sign-in”).',
    'Still failing: Settings › Clear cache in the app, then sign in again.',
    'Back here: answer them with Send, or Mark done once they say it works.'])})`)},
  ${SECT('Where to look', UL(['RingCentral Admin › Users › the user › Security (lock and last sign-in).', 'Workspace: Accounts register › the person (RingCentral: Assigned, Google: Active).', 'If two more people report it within the hour: status.ringcentral.com.']))},
  ${SECT('Similar tickets IT closed', `h('div', { className: 'stack-sm' }, ${SIM('H-0009', 'Dec 3', 'rc app says too many attempts', 'Fixed: unlocked in Admin, they signed in with Google')}, ${SIM('H-0016', 'Dec 8', 'ringcentral wont open after update', 'Fixed: cleared the cache')})`)}`;

const CONVO = `h(U.Card, { title: 'Conversation', description: 'Everything that went through the bot for this ticket.' },
  h(U.Timeline, { items: [
    { title: 'Jordan Lee in Team Falcon', body: 'ringcentral app wont let me in since morning, says too many attempts', time: '9:12 AM' },
    { title: 'Jordan Lee', body: 'Screenshot', time: '9:13 AM' },
    { title: 'Morgan Ellis · internal note', body: 'Called Jordan at 9:30, confirmed it was them.', time: '9:30 AM' }] }),
  h('div', { style: { maxWidth: 220 } }, h(U.PhotoCard, { label: 'Screenshot · 9:13 AM', caption: 'Opens the photo viewer' })))`;
const SIDE = `h('div', { className: 'stack' },
  h(U.Card, { title: 'Who' }, h(U.Person, { name: 'Jordan Lee', secondary: 'Dispatcher · Team Falcon' }), h('div', { style: { marginTop: 8 } }, ${BADGE('success', 'Staff, connected Telegram')})),
  h(U.Card, { title: 'Ticket' }, h(U.DescriptionList, { layout: 'rows', items: [{ label: 'Asked', value: 'Today 9:12 AM in Team Falcon' }, { label: 'About', value: 'RingCentral' }, { label: 'Due', value: 'Today 1:12 PM (4 business hours)' }] })),
  h(U.Card, { title: 'Accounts', description: 'What the helper may read: states only, never addresses or numbers.' }, h(U.DescriptionList, { layout: 'rows', items: [{ label: 'Google', value: 'Active · 2-step on' }, { label: 'RingCentral', value: 'Assigned' }, { label: 'Load board seat', value: 'DAT' }] })))`;
const HEADER = `h(U.PageHeader, { title: 'H-0021 · RingCentral app won’t sign in', badge: ${BADGE('warning', 'Waiting for IT')},
    actions: [h(U.Button, { key: 'd', icon: 'circle-check' }, 'Mark done'), h(U.DropdownMenu, { key: 'm', triggerIcon: 'ellipsis', label: 'More actions', align: 'end', items: [{ label: 'Change what it’s about', icon: 'pen-line' }, { label: 'Link to an IT task', icon: 'monitor' }, { separator: true }, { label: 'Close as not IT’s', icon: 'circle-x' }] })] })`;

// 1. A ticket, answered ------------------------------------------------------------------------------------------------------
const TICKET = shell('it', crumbs('IT', 'IT tasks', 'H-0021'), `${HEADER},
  h('div', { className: 'two' },
    h('div', { className: 'stack' }, ${CONVO},
      ${PANEL(`${ANSWER}, ${FOLLOW}`, 'Read the ticket (2 messages, 1 note), account states, 1 checked guide, 2 similar tickets and 1 screenshot · 3 of 40 today · about $0.06', ACTIONS)},
      h(U.Card, { title: 'Answer' }, h('div', { className: 'stack' }, h(U.Textarea, { label: 'Message', rows: 3, value: '' }), h('div', { className: 'row' }, h(U.Button, { icon: 'send' }, 'Send'), h(U.Button, { variant: 'outline' }, 'Send and wait for them'))))),
    ${SIDE}),
  ${NOTE('It suggests; you act', 'The helper never sends anything to Jordan, never changes the ticket and never presses an action. The “Check who it is first” line is added by the workspace above any unlock or reset, not written by Claude.')},
  ${NOTE('Nothing kept unless you save it', 'Leaving the page clears the answer. Save as a note puts the part you pick on the ticket as an internal note marked From the IT helper. Only the fact of the question is kept: who, when, which ticket, the outcome and the cost.')}`);

// 2. Before asking: what will be read, and the screenshot choice -----------------------------------------------------------
const SHOT = (label, ticked, note, disabled) => `h('div', { className: 'shot' }, h('div', { className: 'img' }, h(U.Icon, { name: '${disabled ? 'eye-off' : 'image'}' })), h('div', { className: 'stack-sm' }, h(U.Checkbox, { label: '${esc(label)}', checked: ${ticked}${disabled ? ', disabled: true' : ''}, description: '${esc(note)}' })))`;
const ASK = shell('it', crumbs('IT', 'IT tasks', 'H-0022'), `h(U.PageHeader, { title: 'H-0022 · Can’t open load board', badge: ${BADGE('warning', 'Waiting for IT')} }),
  h('div', { className: 'two' },
    h('div', { className: 'stack' },
      h(U.Card, { title: 'Conversation' }, h(U.Timeline, { items: [
        { title: 'Riley Shaw in Team Hawk', body: 'dat keeps logging me out, sent a pic', time: '10:02 AM' },
        { title: 'Riley Shaw', body: 'Screenshot', time: '10:02 AM' },
        { title: 'Riley Shaw', body: 'Hidden: looked like a password. The bot told them not to send passwords.', time: '10:04 AM' },
        { title: 'Riley Shaw', body: 'Screenshot', time: '10:05 AM' }] })),
      h('div', { className: 'ai' },
        h('div', { className: 'ai__head' }, h('b', null, 'Help me solve this'), ${BADGE('neutral', 'Not asked yet')}),
        h('p', null, 'The helper reads this ticket and suggests what might be wrong, the steps to try and where to look. It never acts.'),
        ${SECT('What it will read', UL(['The 2 messages, masked: emails and numbers hidden, names left out (Riley is “the person who asked”).', 'Account states only: Google Active, RingCentral Assigned, DAT seat Yes.', 'The checked guide “DAT · sign-in” and up to 5 similar closed tickets, without names.', 'Never the message hidden as a password, and nothing from other records.']))},
        ${SECT('Screenshots', `h('div', { className: 'stack-sm' },
          h('p', { className: 'small muted', style: { margin: 0 } }, 'Masking can’t hide what a picture shows. Tick one only if it shows nothing private: no passwords, codes, personal emails or other people’s details.'),
          ${SHOT('Screenshot · 10:02 AM', true, 'Shows the DAT sign-in page with an error. Ticked: Claude reads this picture for this question only.')},
          ${SHOT('Screenshot · 10:05 AM', false, 'Not offered: sent right after a message hidden as a password, so it may show one.', true)})`)},
        h('div', { className: 'ai__foot' }, h('span', null, 'Counts as 1 of your 40 today · about $0.07 with the screenshot'), h(U.Button, { icon: 'wrench' }, 'Help me solve this')))),
    h('div', { className: 'stack' }, h(U.Card, { title: 'Who' }, h(U.Person, { name: 'Riley Shaw', secondary: 'Dispatcher · Team Hawk' })))),
  ${NOTE('Screenshots are your choice, each time', 'Nothing is ticked for you. A picture is read only for the question you ask now, only while Settings › Claude › Screenshots is on, and only JPEG or PNG up to 5 MB. A picture sent next to a message hidden as a password is never offered. PDFs are never read.')}`);

// 3. What Claude read --------------------------------------------------------------------------------------------------------
const SENT = `Ticket about: RingCentral · open 25 minutes · not urgent
Group: a team group
The person who asked (9:12 AM): ringcentral app wont let me in since morning, says too many attempts
The person who asked (9:13 AM): [screenshot 1]
IT note (9:30 AM): Called [the person] at 9:30, confirmed it was them.
Accounts: Google Active, 2-step on · RingCentral Assigned · Load board seat Yes (DAT)
Our checked guide “RingCentral · sign-in”: 1. Quit the app fully. 2. Choose Sign in with Google. 3. …
Similar closed tickets:
A (Dec 3): rc app says too many attempts · IT closed it: unlocked in Admin, they signed in with Google
B (Dec 8): ringcentral wont open after update · IT closed it: cleared the cache
[screenshot 1: image, 412 KB]`;
const WHAT = `h('div', { className: 'dlgbg' }, h(U.Dialog, { title: 'What Claude read', description: 'Exactly what was sent for this answer. Not stored: it is gone when you close the ticket.', open: true, cancelLabel: 'Close' },
  h('pre', { className: 'sent' }, '${esc(SENT).replace(/\n/g, '\\n')}'),
  h('p', { className: 'small muted', style: { margin: 0 } }, 'No names, usernames, group names, emails, phone numbers or extensions. Jordan’s name in the note was replaced before sending, as names on the ticket are known to the workspace.')))`;

// 4. A blocked checklist step ---------------------------------------------------------------------------------------------
const STEP = shell('it', crumbs('IT', 'IT tasks', 'Setup: Alex Kim'), `h(U.PageHeader, { title: 'Setup: Alex Kim', description: 'Starts Dec 16 · Dispatcher, Team Falcon' }),
  h('div', { className: 'two' },
    h('div', { className: 'stack' },
      h(U.Card, { title: 'RingCentral', description: 'A user with a number and extension in the Dispatch site.' },
        h('div', { className: 'stack' }, h(U.Select, { label: 'Status', value: 'b', options: [{ value: 'b', label: 'Blocked' }] }),
          h(U.Textarea, { label: 'Why it’s blocked', rows: 2, value: 'cant pick a number, ext range shows full' }))),
      ${PANEL(`${SECT('What might be wrong', `h('div', { className: 'stack-sm' },
          ${CAUSE('The Dispatch site’s extension range is used up, so no extension can be given.', 'warning', 'Most likely')},
          ${CAUSE('No unassigned number in the company’s number pool.', 'neutral', 'Possible')})`)},
        ${SECT('Steps to try', OL(['RingCentral Admin › Phone System › Sites › Dispatch › extension range: widen it, or free extensions of people who left.', 'Phone System › Phone Numbers › Unassigned: if none, buy a number (an administrator approves the cost).', 'Back here: set the step to In progress, then Completed with the extension.']))},
        ${SECT('Where to look', UL(['IT tasks › Removals: Taylor Brooks’s RingCentral step is still open, so their extension isn’t free yet.', 'Our guide “RingCentral · setup” (checked by Morgan Ellis, Dec 9).']))}`,
        'Read the step, the reason you typed (masked), the checked guide and the open removals as kinds only · 4 of 40 today · about $0.04', ACTIONS)}),
    h('div', { className: 'stack' }, h(U.Card, { title: 'Checklist' }, h(U.Checklist, { items: [{ label: 'Google Workspace', done: true }, { label: 'RingCentral', done: false }, { label: 'Load board seat', done: false }] })))),
  ${NOTE('On a step', 'Help me solve this shows on a step that is Blocked or has a failure code. It reads the step, the manager’s choice, what you typed as the reason (masked), the checked guide and other open IT tasks as kinds and steps only. The person being set up is never named to Claude.')}`);

// 5. Patterns in IT tasks › Help ------------------------------------------------------------------------------------------
const PAT = (title, sure, text, look, tix) => `h('div', { className: 'pat' }, h('div', { className: 'top' }, h('b', null, '${esc(title)}'), ${BADGE(sure === 'Likely' ? 'warning' : 'neutral', sure)}), h('p', null, '${esc(text)}'), h('p', { className: 'small muted' }, 'Where to look: ${esc(look)}'), h('div', { className: 'tix' }, ${tix.map(t => BADGE('neutral', t)).join(', ')}))`;
const PATTERNS = shell('it', crumbs('IT', 'IT tasks', 'Help'), `h(U.PageHeader, { title: 'IT tasks', description: 'Help · 9 open requests' }),
  h(U.Tabs, { value: 'h', items: [{ value: 'o', label: 'Open' }, { value: 'h', label: 'Help' }, { value: 'b', label: 'Board' }] }),
  h('div', { className: 'ai' },
    h('div', { className: 'ai__head' }, h('b', null, 'Patterns this week'), ${BADGE('info', 'From the IT helper · check before acting')}),
    ${PAT('DAT keeps signing people out', 'Likely', '4 requests since 8 AM from 3 team groups, all about DAT signing them out. One shared cause is more likely than four separate ones: DAT may be signing out a seat used on two computers.', 'Accounts register › DAT seats; DAT’s status page', ['H-0022', 'H-0023', 'H-0025', 'H-0026'])},
    ${PAT('New starters ask about Google 2-step', 'Possible', '3 requests this week, each in someone’s first two days, about the 2-step code. The setup guide may need a line on it.', 'Settings › IT guides › Google Workspace · setup', ['H-0012', 'H-0017', 'H-0020'])},
    h('div', { className: 'ai__foot' }, h('span', null, 'Read 31 requests of the last 7 days as Ticket 1, 2… (kind, group kind, time, first line masked) · 9:40 AM · about $0.04'), h('div', { className: 'row' }, ${BTN('Look again', 'ghost', 'rotate-ccw')}, ${BTN('What Claude read', 'ghost', 'eye')}))),
  h(U.Card, { title: 'Requests', flush: true }, h(U.Table, { caption: 'Help requests', columns: [{ key: 'n', label: 'Number' }, { key: 'w', label: 'Who' }, { key: 'a', label: 'About' }, { key: 's', label: 'Status' }],
    rows: [{ n: 'H-0026', w: 'Sam Rivera', a: 'Load board', s: ${BADGE('warning', 'Waiting for IT')} }, { n: 'H-0025', w: 'Drew Park', a: 'Load board', s: ${BADGE('warning', 'Waiting for IT')} }, { n: 'H-0022', w: 'Riley Shaw', a: 'Load board', s: ${BADGE('warning', 'Waiting for IT')} }, { n: 'H-0021', w: 'Jordan Lee', a: 'RingCentral', s: ${BADGE('warning', 'Waiting for IT')} }] })),
  ${NOTE('Only when you press it', 'Patterns are looked for when someone presses Look for patterns (or Look again), never on a timer. The workspace numbers the tickets; Claude answers with ticket numbers and the page links the real ones, so it can’t invent a ticket. A pattern is a hint, not a diagnosis.')}`);

// 6. Settings › Claude › IT helper ----------------------------------------------------------------------------------------
const SETTINGS = shell('settings', crumbs('Admin', 'Settings', 'Claude'), `h(U.PageHeader, { title: 'Claude', description: 'Every use of Claude, what each sends and its monthly limit. Only administrators change this.' }),
  h(U.Card, { title: 'IT helper', description: 'Help me solve this on tickets and blocked steps, and Patterns. For IT specialists and administrators only.' },
    h('div', { className: 'stack' },
      h(U.Switch, { label: 'IT helper', description: 'Off to start. Answers only when someone presses it.', checked: true }),
      h(U.Switch, { label: 'Screenshots', description: 'Lets IT tick a JPEG or PNG on a ticket for one question. Masking can’t hide what a picture shows.', checked: false }),
      h('div', { className: 'half' }, h(U.Input, { label: 'Monthly limit', value: '300', description: 'Uses a month, apart from the other Claude limits.' }), h(U.Input, { label: 'Each person, each day', value: '40' })),
      h(U.DescriptionList, { layout: 'rows', items: [{ label: 'This month', value: '112 of 300 · 3 couldn’t answer · about $5.90' }, { label: 'Useful', value: '61 useful · 9 not useful · 42 not marked' }, { label: 'About each', value: 'question $0.05 · with a screenshot $0.06 · patterns $0.04 (estimates until measured)' }] }),
      h('div', { className: 'row' }, h(U.Button, null, 'Save'), h('span', { className: 'small muted' }, 'Saved apart from the other cards, so the two never make each other’s save stale.')))),
  h(U.Card, { title: 'What the IT helper sends', description: 'Exactly this, and nothing else.' }, ${UL_CARD()}),
  h(U.Card, { title: 'How Anthropic handles it' },
    h('p', { className: 'small', style: { margin: 0 } }, 'Claude is Anthropic’s service, outside the company. Under Anthropic’s commercial terms, what the workspace sends isn’t used to train its models and is deleted within 30 days (longer only if flagged for a safety review). The workspace keeps only the fact of each question: who, when, which ticket, the outcome and the cost.')),
  ${NOTE('Section 68 in the same table', 'The morning plan, note and vendor drafts and IT guides keep their own switches and the IT and admin limit, so troubleshooting can’t use up the drafts.')}`);
function UL_CARD() {
  return `h('ul', { className: 'bullets small' }, ${[
    'The ticket’s messages and IT notes, masked; senders as roles; the group as a kind.',
    'Account states only (Active, Suspended, Assigned, a seat and which board).',
    'Checked IT guides, and up to 5 similar closed tickets without names.',
    'A screenshot only when IT ticks it and Screenshots is on.',
    'Never: names, usernames, group names, emails, phone numbers, extensions, passwords, codes, SSNs, test results, medical details, ID photos or anything from Dispatch, Safety, Insurance or Onboarding.'].map(i => `h('li', null, '${esc(i)}')`).join(', ')})`;
}

// 7. Every state of the panel ---------------------------------------------------------------------------------------------
const STATE = (badge, tone, body, foot, actions) => `h('div', { className: 'ai' }, h('div', { className: 'ai__head' }, h('b', null, 'Help me solve this'), ${BADGE(tone, badge)}), ${body}, h('div', { className: 'ai__foot' }, h('span', null, '${esc(foot)}'), h('div', { className: 'row' }, ${actions || 'null'})))`;
const P = text => `h('p', null, '${esc(text)}')`;
const STATES = shell('it', crumbs('IT', 'IT tasks', 'H-0021'), `h(U.PageHeader, { title: 'The helper’s states', description: 'Each as it shows on a ticket.' }),
  h('div', { className: 'states' },
    ${STATE('Thinking', 'info', `h('div', { className: 'stack-sm' }, h(U.Skeleton, { width: '80%' }), h(U.Skeleton, { width: '60%' }), h(U.Skeleton, { width: '70%' }))`, 'Up to a minute. Stop gives the use back only if Claude hasn’t answered yet.', BTN('Stop', 'ghost', 'x'))},
    ${STATE('Couldn’t answer', 'warning', P('Claude didn’t answer in time. Nothing was saved. You can ask again; this try counts as a failed use.'), 'TIMEOUT', BTN('Ask again', 'outline', 'rotate-ccw'))},
    ${STATE('Month’s limit reached', 'warning', P('This month’s 300 IT helper uses are used. Ask an administrator to raise the limit in Settings › Claude.'), 'Nothing was sent', null)},
    ${STATE('Your limit for today', 'warning', P('You’ve used today’s 40. It resets at midnight US Eastern.'), 'Nothing was sent', null)},
    ${STATE('Not connected', 'neutral', P('Claude isn’t connected, so the helper can’t answer. The ticket works as before.'), 'Administrators: add the key in the host settings', BTN('Open Settings', 'ghost', 'settings'))},
    ${STATE('The ticket changed', 'info', P('Jordan wrote again while Claude was answering. The answer below doesn’t include that message.'), 'Answered at 9:41 AM', BTN('Ask again', 'outline', 'rotate-ccw'))},
    ${STATE('Follow-up refused', 'warning', `h('div', { className: 'stack-sm' }, h('div', { className: 'you' }, 'tried with ••••••••, still locked'), ${P('This looks like a password. Remove it first; nothing was sent.')})`, 'Checked before sending', null)},
    ${STATE('No more follow-ups', 'neutral', P('That was the 5th follow-up. Start again to ask more; it counts as a new use.'), '5 of 5 follow-ups', BTN('Start again', 'outline', 'rotate-ccw'))}),
  ${NOTE('When the helper is off, or the ticket is closed', 'No button shows at all. An older page that still calls the helper gets “The IT helper is off” or “This ticket is closed” and nothing is sent. Every refusal above is decided before anything goes to Claude, except Couldn’t answer.')}`);

// 8. Phone: the answer as a dialog, and the limit ------------------------------------------------------------------------
const PHONE = `h('div', { className: 'pdlg' }, h(U.Dialog, { title: 'Help me solve this', description: 'H-0021 · RingCentral app won’t sign in', open: true, cancelLabel: 'Close', actions: h(U.Button, { icon: 'file-pen-line' }, 'Save as a note') },
  h('div', { className: 'ai' }, h('div', { className: 'ai__head' }, ${BADGE('info', 'From the IT helper · check before acting')}),
    ${SECT('What might be wrong', `h('div', { className: 'stack-sm' }, ${CAUSE('Sign-in locked after too many tries (the screenshot shows it).', 'warning', 'Most likely')}, ${CAUSE('The app keeps an old password.', 'neutral', 'Possible')})`)},
    ${SECT('Steps to try', `h('div', { className: 'stack-sm' }, ${WHO_FIRST}, ${OL(['RingCentral Admin › Users › Security: Unlock.', 'They quit the app and choose Sign in with Google.', 'Still failing: clear the app’s cache.'])})`)},
    ${SECT('Similar tickets', SIM('H-0009', 'Dec 3', 'rc app says too many attempts', 'Fixed: unlocked'))},
    h('div', { className: 'row' }, ${BTN('Useful', 'ghost', 'check')}, ${BTN('Not useful', 'ghost', 'x')}, ${BTN('What Claude read', 'ghost', 'eye')}),
    h('p', { className: 'small muted', style: { margin: 0 } }, '3 of 40 today · about $0.06'))))`;
const PHONE_TICKET = shell('it', crumbs('IT tasks', 'Help'), `h('div', { className: 'pstack' },
  h(U.PageHeader, { title: 'H-0021', badge: ${BADGE('warning', 'Waiting for IT')}, actions: h(U.Button, { size: 'sm', icon: 'circle-check' }, 'Mark done') }),
  h(U.Card, { title: 'Jordan Lee · Team Falcon' }, h('p', { className: 'small', style: { margin: 0 } }, 'ringcentral app wont let me in since morning, says too many attempts'), h('div', { style: { maxWidth: 160, marginTop: 8 } }, h(U.PhotoCard, { label: 'Screenshot' }))),
  h(U.Button, { variant: 'outline', icon: 'wrench' }, 'Help me solve this'),
  h(U.Alert, { tone: 'warning', title: 'Month’s limit reached' }, 'This month’s 300 IT helper uses are used. Ask an administrator to raise the limit in Settings › Claude.'),
  h(U.Textarea, { label: 'Message', rows: 3, value: '' }),
  h(U.Button, { icon: 'send' }, 'Send'),
  h('p', { className: 'small muted', style: { margin: 0 } }, 'On a phone the answer opens as a dialog over the ticket. The alert shows here instead when a limit or the connection stops it; the button stays, so the reason is never hidden.'))`);

module.exports = [
  page('ItHelperTicketScreen', 1440, 2200, 'A help ticket with Help me solve this answered: what might be wrong, steps (with Check who it is first), where to look, similar tickets, follow-ups', TICKET),
  page('ItHelperAskScreen', 1440, 1350, 'Before asking: what the helper will read, and screenshots ticked by IT one at a time (one not offered next to a hidden password)', ASK),
  page('ItHelperWhatReadScreen', 1440, 820, 'What Claude read: the exact masked text, no names, shown while the ticket is open and never stored', WHAT),
  page('ItHelperStepScreen', 1440, 1150, 'A blocked checklist step: the helper reads the step, the masked reason and the checked guide, never the person’s name', STEP),
  page('ItHelperPatternsScreen', 1440, 1100, 'IT tasks › Help: Patterns this week, from tickets numbered 1, 2… with no names, linked back to the real tickets', PATTERNS),
  page('ItHelperSettingsScreen', 1440, 1250, 'Settings › Claude › IT helper: off to start, screenshots apart, monthly and daily limits, use, cost and how Anthropic handles it', SETTINGS),
  page('ItHelperStatesScreen', 1440, 1050, 'Every state: thinking, couldn’t answer, the month’s and the day’s limit, not connected, the ticket changed, a password in a follow-up, no more follow-ups', STATES),
  page('ItHelperPhoneScreen', 390, 950, 'On a phone: the answer opens as a dialog over the ticket', PHONE),
  page('ItHelperPhoneLimitScreen', 390, 1000, 'On a phone: the ticket with the month’s limit reached', PHONE_TICKET),
];
