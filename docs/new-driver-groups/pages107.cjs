// Section 96 (drawn Dec 25, 2026, for approval; redrawn Dec 28 after the fresh review; rules sheet docs/workflow/sheets/section-96-new-driver-groups.md): a new Telegram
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
  + '.pick{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:var(--space-2);padding:var(--space-2) var(--space-3);border:1px solid var(--border);border-radius:var(--radius-md);font:400 14px/20px var(--font-sans)}'
  + '.found{list-style:none;margin:0;padding:0;border:1px solid var(--border);border-radius:var(--radius-md)}.found li{padding:var(--space-2) var(--space-3);font:400 14px/20px var(--font-sans)}.found li+li{border-top:1px solid var(--border)}'
  + '.err{margin:0;color:var(--destructive);font:400 13px/20px var(--font-sans)}.plain{margin:0;font:400 14px/22px var(--font-sans)}'
  + '.tg2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:var(--space-6);align-items:start}.tg2>div{display:grid;gap:var(--space-3);align-content:start}';
// The menu count: 4 groups to check and no reports.
const PRE = base.pre + `\nconst NAV = JSON.parse(JSON.stringify(INS_NAV)); for (const s of NAV) for (const i of s.items || []) if (i.key === 'inbox' || i.label === 'From Telegram') { if ('badge' in i) i.badge = 4; if ('count' in i) i.count = 4; }`;
const page = (name, width, height, subtitle, body) => ({ name, group: G, width, height, subtitle, body, style: STYLE, pre: PRE });
const T = text => `'${String(text).replace(/'/g, '’')}'`;
const crumbs = (...labels) => `[${labels.map(label => `{ label: ${T(label)} }`).join(', ')}]`;
const NOTE = (title, text) => `h('div', { className: 'stack-sm' }, h('h3', null, ${T(title)}), h('p', { className: 'small muted' }, ${T(text)}))`;
const BTN = (label, about, variant = 'outline') => `h(U.Button, { size: 'sm', variant: '${variant}'${about ? `, 'aria-label': ${T(`${label}: ${about}`)}` : ''} }, ${T(label)})`;
const SUB = text => `h('span', { className: 'gsub' }, ${T(text)})`;
const HINT = text => `h('span', { className: 'hint' }, h(U.Icon, { name: 'triangle-alert' }), h('span', null, ${T(text)}))`;
const SHELL = `h(Shell, { active: 'inbox', sections: NAV, user: INS, crumbs: ${crumbs('Insurance', 'From Telegram', 'Groups and keywords')} }`;
const HEAD = `h(U.PageHeader, { title: 'Groups and keywords', description: 'Where the bot looks for claim reports, whose group each one is, and the words that make a message a possible claim.' })`;

const WAIT = `h(U.Badge, { tone: 'warning', dot: true }, 'Off, waiting')`, SELF = `h(U.Badge, { tone: 'success', dot: true }, 'On, not checked')`;
const GROUPS = [
  { title: 'Truck 415 · Sam Stage (Stage Freight)', added: 'Bot added today, 9:12 AM', who: 'Sam Stage', truck: 'Truck 415 · Stage Freight', state: WAIT, hints: [] },
  { title: 'Truck 77 · Alex Vale', added: 'Bot added yesterday, 6:40 PM', who: 'Alex Vale', truck: 'Truck 77 · no MC in the name', state: WAIT, hints: ['No driver in Safety has this name'] },
  { title: 'Truck 61 · Kai Lund', added: 'Bot added Dec 23, 11:05 AM', who: 'Kai Lund', truck: 'Truck 61 · no MC in the name', state: WAIT, hints: ['Looks like the earlier group · left Dec 8'] },
  { title: 'Truck 88 · Robin Cole', added: 'Turned itself on Dec 19 · 2 reports', who: 'Robin Cole', truck: 'Truck 88 · no MC in the name', state: SELF, hints: ['Truck 88 already has a group that is on'] },
];
const NAMED = 'A driver in Safety has this name';
const WHY = 'Their names look like driver groups, but anyone can choose a name. Nothing new sent to a waiting group is saved. A group that is on, not checked still takes claim reports.';
const CARD = `h(U.Card, { title: 'Driver groups to check (4)', description: ${T(WHY)}, flush: true },
  h(U.Table, { caption: 'Driver groups to check', columns: [{ key: 'g', label: 'Group' }, { key: 'd', label: 'Driver and truck, from the name' }, { key: 's', label: 'Claim reports' }, { key: 'h', label: 'Compared with the workspace' }, { key: 'x', label: 'Actions', srOnly: true, align: 'right' }], rows: [
    ${GROUPS.map(w => `{ g: h('div', null, h('b', null, ${T(w.title)}), ${SUB(w.added)}), d: h('div', null, ${T(w.who)}, ${SUB(w.truck)}), s: ${w.state}, h: ${w.hints.length ? w.hints.map(HINT).join(', ') : `h('span', { className: 'small muted' }, ${T(NAMED)})`}, x: ${BTN('Check', w.title)} }`).join(', ')}] }))`;
const ON = `h(U.Badge, { tone: 'success', dot: true }, 'On')`, OFF = `h(U.Badge, { tone: 'neutral', dot: true }, 'Off')`, PINNED = `h(U.Badge, { tone: 'success', dot: true }, 'Pinned')`, DASH = `h('span', { className: 'muted' }, '—')`;
const COLS = `[{ key: 'g', label: 'Group' }, { key: 'd', label: 'Driver and truck' }, { key: 'r', label: 'Claim reports' }, { key: 'p', label: 'Pinned message' }, { key: 'x', label: 'Actions', srOnly: true, align: 'right' }]`;
const ROW = (title, sub, who, truck, on, pin, hint) => `{ g: h('div', null, h('b', null, ${T(title)}), ${SUB(sub)}, ${hint ? HINT(hint) : 'null'}), d: h('div', null, ${T(who)}, ${truck ? SUB(truck) : 'null'}), r: ${on ? ON : OFF}, p: ${pin ? PINNED : DASH}, x: ${BTN('Edit', title)} }`;
const LIST = rows => `h(U.Card, { title: 'Groups the bot is in', description: 'One group per driver. Reports from a driver’s group start with that driver and truck. A group shows here once someone adds the bot.', flush: true },
  h(U.Table, { caption: 'Groups the bot is in', columns: ${COLS}, rows: [${rows.join(', ')}] }))`;
const SETTING = `h(U.Card, { title: 'Names of driver groups' }, h(U.Input, { label: 'A driver group’s name looks like', value: 'Truck <number> · <driver>', hint: 'A new group with a name like this waits above until someone turns it on. Use <number> for the truck and <driver> for the driver. Unit, Truck or # before the number is fine. An MC in brackets at the end sets the group’s MC when it’s on the list.' }))`;

// 1. The page. In the list below: a group a person left off says who and when, and one that looks like an earlier group keeps its line (its Edit asks the question).
const PAGE = `${SHELL},
  ${HEAD},
  h('div', { className: 'stack' },
    ${CARD},
    ${LIST([ROW('Truck 112 · Lee Marsh', '8 reports', 'Lee Marsh', 'Truck 112 · Stage Freight', 1, 1), ROW('Truck 88 · Dana Reed', '7 reports', 'Dana Reed', 'Truck 88 · Stage Freight', 1, 1),
      ROW('Truck 230 · Pat Novak', 'Left off by Dana Brooks · Dec 22', 'Nothing saved', '', 0, 0), ROW('Yard chat', 'No reports', 'Nothing saved', '', 0, 0, 'Looks like the earlier group · left Dec 8'), ROW('Weekend chat', 'No reports', 'Not a driver’s group', '', 0, 0)])},
    ${SETTING}))`;

// 2. The window: today's group window, filled in from the name, with the warning always first.
// The driver is today's picker: picked ("Linked to Safety") when exactly one driver in Safety has the name, open on the name when two or more do.
const TYPE_INSTEAD = `h(U.Button, { variant: 'link', size: 'sm' }, 'Not in Safety yet? Type the name instead')`;
const PICKED = (driver, unit) => `h('div', { className: 'pick' }, h('span', null, h('b', null, ${T(driver)}), ${SUB(`Linked to Safety · Truck ${unit}`)}), h(U.Button, { variant: 'ghost', size: 'sm', 'aria-label': ${T(`Change the driver, ${driver}`)} }, 'Change')), ${TYPE_INSTEAD}`;
const FOUND = (driver, trucks) => `h(U.Input, { label: 'Driver', value: ${T(driver)}, hint: 'From Safety’s approved and cleared drivers. Reports from this group start with this driver, truck and MC.' }), h('ul', { className: 'found' }, ${trucks.map(([truck, status]) => `h('li', null, ${T(driver)}, ${SUB(`Truck ${truck} · ${status}`)})`).join(', ')}), ${TYPE_INSTEAD}`;
const DIALOG = ({ title, ask, hint, extra, earlier, answer = '', refused, safety, two, driver, truck, unit, mc = 'Not set', on, noPin, edit, blank, from }) => {
  const off = on ? 'Turn off' : 'Leave off';
  const warning = `${hint ? `${hint}. ` : ''}Anyone on Telegram can add the bot to a group and give it a driver’s name. Ask the driver’s dispatcher first${extra ? `, and ${extra}` : ''}. If they don’t know it either, ${edit ? 'leave the box unticked' : `press ${off}`}.`;
  const question = earlier ? `h(U.RadioGroup, { label: 'Is this the earlier group, which the bot left Dec 8?', value: '${answer}', options: [{ value: 'y', label: 'Yes, continue it', description: 'Its driver, truck and MC come from that group. Its 7 reports move here.' }, { value: 'n', label: 'No, it’s a new group', description: 'The earlier group keeps its reports. The driver and truck come from this group’s name.' }] }),
    ${refused ? `h('p', { className: 'err', role: 'alert' }, 'Choose whether this is the earlier group.'),` : ''}` : '';
  const BOX = `h(U.Checkbox, { label: 'Take claim reports in this group', checked: false })`;
  const fields = answer === 'y' ? `h('p', { className: 'plain' }, h('b', null, 'From the earlier group: '), ${T(`${from || `${driver} · Truck ${truck} · MC not set`}. Change them later with Edit.`)})${edit ? `,
    ${BOX}` : ''}`
    : blank ? `h(U.RadioGroup, { label: 'This group is for', value: '', options: [{ value: 'd', label: 'One driver' }, { value: 'o', label: 'Something else', description: 'A team or office group: reports from it name no driver.' }] }),
    h(U.Select, { label: 'MC (optional)', value: 'Not set', options: ['Not set', 'Stage Freight'] }),
    ${BOX}`
    : `h(U.RadioGroup, { label: 'This group is for', value: 'd', options: [{ value: 'd', label: 'One driver' }, { value: 'o', label: 'Something else', description: 'A team or office group: reports from it name no driver.' }] }),
    ${two ? FOUND(driver, two) : safety ? PICKED(driver, unit || truck) : `h(U.Input, { label: 'Driver', value: ${T(driver)}, hint: 'From the group’s name. Not linked to Safety yet.' }), h(U.Button, { variant: 'link', size: 'sm' }, 'Choose from Safety’s drivers instead')`},
    h(U.Input, { label: 'Truck number', value: '${truck}', hint: ${T(unit && unit !== truck ? `From the group’s name. Safety has this driver on truck ${unit}.` : 'From the group’s name.')} }),
    h(U.Select, { label: 'MC (optional)', value: '${mc}', options: ['Not set', 'Stage Freight'] })${edit ? `,
    ${BOX}` : ''}`;
  const LEAVE = 'Leave off: it stays off and moves to the list below. You can turn it on later with Edit. Cancel: it keeps waiting here.';
  const after = edit ? `Ticked and saved: claim reports sent there from then on are saved, and the bot posts the pinned message there. Saved unticked: it stays off${earlier ? ', nothing moves, and the question needs no answer' : ''}.`
    : on ? 'Keep on: nothing changes in the group. Turn off: claim reports sent there aren’t saved any more. Its 2 reports stay, and it moves to the list below.'
    : noPin ? `Turn on: claim reports sent there from then on are saved. The bot posts nothing there, because pinning is off: tell the driver the group is on and to send again anything sent before. ${LEAVE}`
    : `Turn on: claim reports sent there from then on are saved, and the bot posts the pinned message there. ${LEAVE}`;
  const actions = edit ? `[h(U.Button, { key: 's' }, 'Save')]` : `[h(U.Button, { key: 'l', variant: 'outline' }, '${off}'), h(U.Button, { key: 't' }, '${on ? 'Keep on' : 'Turn on'}')]`;
  return `h(U.Dialog, { title: ${T(title)}, size: 'md', description: ${T(ask)}, cancelLabel: 'Cancel', actions: ${actions} },
  h('div', { className: 'stack' },
    h(U.Alert, { tone: 'warning', title: 'A group’s name doesn’t prove whose group it is' }, h('p', null, ${T(warning)})),
    ${question}
    ${fields},
    h('p', { className: 'small muted' }, ${T(after)})))`;
};
const ASK = 'Turn this group on for claims?';
const NOT_FOUND = { title: 'Truck 77 · Alex Vale', ask: ASK, hint: 'No driver in Safety has this name', driver: 'Alex Vale', truck: 77 };
const FITS = { title: 'Truck 415 · Sam Stage (Stage Freight)', ask: ASK, safety: true, driver: 'Sam Stage', truck: 415, mc: 'Stage Freight' };
const BACK = { title: 'Truck 61 · Kai Lund', ask: ASK, earlier: true, safety: true, driver: 'Kai Lund', truck: 61 };
const BACK_YES = { ...BACK, answer: 'y' }, BACK_REFUSED = { ...BACK, refused: true };
const NO_PIN = { ...FITS, noPin: true };
const SELF_ON = { title: 'Truck 88 · Robin Cole', ask: 'This group turned itself on, and nobody checked it. Keep it on for claims?', hint: 'Truck 88 already has a group that is on: Truck 88 · Dana Reed', safety: true, driver: 'Robin Cole', truck: 88, unit: 204, on: true };
const TWO = { title: 'Truck 502 · Jo Park', ask: ASK, hint: '2 drivers in Safety have this name', two: [[502, 'Cleared'], [318, 'Approved']], driver: 'Jo Park', truck: 502 };
const TWIN = { ...FITS, title: 'Truck 415 · Sam Stage', mc: 'Not set', hint: 'Another group to check has this name', extra: 'ask when they added the bot' };
const EDIT_OFF = { title: 'Truck 230 · Pat Novak', ask: 'This group is off. Dana Brooks left it off on Dec 22.', hint: 'No driver in Safety has this name', driver: 'Pat Novak', truck: 230, edit: true };
const EDIT_BACK = { title: 'Yard chat', ask: 'This group is off. Nobody has decided about it.', earlier: true, edit: true, blank: true };
const EDIT_BACK_YES = { ...EDIT_BACK, answer: 'y', from: 'Something else, a team or office group · MC not set' };
const WINDOW = `h('div', { className: 'dlgbg' }, ${DIALOG(NOT_FOUND)})`;
const WINDOWS = `h('div', { className: 'st', style: { padding: 24 } }, ${[['The name fits, and the warning is still there', FITS], ['The same, while pinning is off', NO_PIN],
  ['It looks like a group the bot left', BACK], ['Turn on pressed without an answer: the refusal shows under the question', BACK_REFUSED],
  ['After Yes, continue it: the earlier group’s driver, truck and MC as plain words', BACK_YES], ['A group that turned itself on before this change', SELF_ON],
  ['Two drivers in Safety have the name: nobody is picked', TWO], ['Another group to check has the same name', TWIN],
  ['Edit on a group a person left off: the same warning, the box unticked, Save', EDIT_OFF], ['Edit on a group in the list that looks like an earlier one: the question comes first', EDIT_BACK],
  ['The same after Yes: the tick box stays, and reports move only when it is saved ticked', EDIT_BACK_YES]].map(([label, group]) => `h('section', null, h('h3', null, ${T(label)}), h('div', { className: 'dlgbg', style: { padding: 16 } }, ${DIALOG(group)}))`).join(', ')})`;

// 3. From Telegram: the line that brings them here
const INBOX = `h(Shell, { active: 'inbox', sections: NAV, user: INS, crumbs: ${crumbs('Insurance', 'From Telegram')} },
  h(U.PageHeader, { title: 'From Telegram', description: 'Reports from truck and team groups. The bot reads the groups turned on for claims; anything that isn’t a report is never kept.', actions: [h(U.Button, { key: 'c', variant: 'outline' }, 'Check now'), h(U.Button, { key: 'g', variant: 'outline' }, 'Groups and keywords')] }),
  h('div', { className: 'stack' },
    h(U.Alert, { tone: 'info', title: '4 driver groups to check', actions: h(U.Button, { size: 'sm', variant: 'outline' }, 'Open Groups and keywords') }, h('p', null, 'A waiting group saves nothing until you turn it on. A group that is on, not checked still takes claim reports.')),
    h(U.Tabs, { label: 'Reports', value: 'w', items: [{ key: 'w', label: 'Waiting' }, { key: 'p', label: 'Possible claims' }, { key: 'd', label: 'Done' }] }),
    h(U.EmptyState, { title: 'No reports waiting', description: 'Drivers and dispatchers send /claim or #claim in their group, or reply /claim to a message.' })))`;

// 4. Telegram
const MSG = (from, lines, time, button) => `h('div', null, h('div', { className: 'uo-tg__msg' }, h('p', { className: 'uo-tg__from' }, ${T(from)}), ${lines.map(l => `h('p', { className: 'tgl' }, ${T(l)})`).join(', ')}, h('p', { className: 'uo-tg__time' }, '${time}')), ${button ? `h('div', { className: 'tgkb' }, h('span', { className: 'wide' }, ${T(button)}))` : 'null'})`;
const CHAT = (title, meta, messages) => `h('div', { className: 'uo-tg tgw' }, h('div', { className: 'uo-tg__head' }, h('span', { className: 'uo-tg__avatar' }, h(U.Icon, { name: 'truck' })), h('div', null, h('p', { className: 'uo-tg__chat' }, ${T(title)}), h('p', { className: 'uo-tg__meta' }, ${T(meta)}))), h('div', { className: 'uo-tg__body' }, ${messages.join(', ')}))`;
const SYS = text => `h('p', { className: 'tgsys' }, ${T(text)})`;
const ANSWER = ['This group isn’t turned on for claims yet, so nothing was saved. Ask your dispatcher to tell the claims team. When the group is on, send it again with the photos.', 'Эта группа ещё не включена для страховых случаев, поэтому ничего не сохранено. Попросите диспетчера сообщить команде по страховым случаям. Когда группу включат, отправьте всё ещё раз вместе с фото.'];
const UNTIL = 'Claim reports sent there aren’t saved until then.';
const TELEGRAM = `h('div', { className: 'tg2', style: { padding: 24 } },
  h('div', null, ${CHAT('Truck 415 · Sam Stage', 'Telegram group · preview', [SYS('Lee Marsh added UGEM Workspace'), MSG('Sam Stage', ['Pallet is crushed on the left side'], '9:20 AM'), MSG('Sam Stage', ['/claim pallet crushed at the receiver'], '9:21 AM'), MSG('UGEM Workspace', ANSWER, '9:21 AM'), SYS('The claims manager turns the group on'), MSG('UGEM Workspace', ['📸 Damage, accident or a claim?', 'Write /claim and what happened, with the photos in the same message.'], '9:34 AM'), SYS('UGEM Workspace pinned a message')])},
    ${NOTE('In the group', 'While it waits the bot says nothing and saves nothing. Only /claim and #claim get an answer, at most once in 10 minutes for each group. Buttons under the bot’s earlier messages there answer “This question has closed.” The pinned message shows the driver that the group is on. When pinning is off nothing is posted, and the window tells the manager to tell the driver. The Russian is to be checked by someone who writes it.')}),
  h('div', null, ${CHAT('UGEM Workspace', 'To the claims manager, or the GM while there is none', [MSG('UGEM Workspace', ['A new driver group is waiting', `1 Telegram group named like a driver group is waiting to be turned on for claims. ${UNTIL}`], '9:12 AM', 'Open Groups and keywords'), MSG('UGEM Workspace', ['Driver groups are waiting', `3 Telegram groups named like driver groups are waiting to be turned on for claims. ${UNTIL}`], '10:12 AM', 'Open Groups and keywords')])},
    ${NOTE('To the claims manager (slice 2)', 'The first message goes at once. A group that starts waiting within the hour is told by a later hourly run, if it still waits: never two within an hour. It counts waiting groups only, and never repeats a group’s name, because a stranger can choose it.')}))`;

// 5. Every other case
const DONE = (tone, title, text) => `h(U.Alert, { tone: '${tone}', title: ${T(title)} }, h('p', null, ${T(text)}))`;
const STATES = `h('div', { className: 'st', style: { padding: 24 } },
  h('section', null, h('h3', null, 'More than 10 to check'), h(U.Card, { title: 'Driver groups to check (14)', flush: true }, h('div', { className: 'more' }, h('span', null, '10 of 14, newest first'), ${BTN('Show all', '', 'ghost')}))),
  h('section', null, h('h3', null, 'Someone else changed it, or it was renamed'), ${DONE('danger', 'This group changed since you opened it', 'Reload the page and try again.')}, h('p', { className: 'small muted' }, 'Shown under the window’s title, outside the part that scrolls, so it is in view on a phone too. A save that turns a group off or leaves it off is never refused for a rename.')),
  h('section', null, h('h3', null, 'After Turn on'), h('p', { className: 'small muted' }, 'A line above the cards. It stays until the next decision, and is never the short pop-up message.'),
    ${DONE('success', 'Turned on for claims', 'Claim reports sent there are saved from now on. Tell the driver to send again anything sent before.')},
    ${DONE('success', 'Turned on for claims', 'The bot posts nothing there, because pinning is off. Tell the driver the group is on and to send again anything sent before.')},
    ${DONE('success', 'Turned on for claims', 'It continues the earlier group, and its 7 reports moved here. Tell the driver to send again anything sent before.')}),
  h('section', null, h('h3', null, 'After Keep on, Leave off or Turn off'),
    ${DONE('success', 'Kept on', 'Nothing changes in the group. It’s in the list below.')},
    ${DONE('neutral', 'Left off', 'It’s in the list below. To turn it on, press Edit and tick Take claim reports in this group.')},
    ${DONE('neutral', 'Turned off', 'Claim reports sent there aren’t saved any more. It’s in the list below.')}),
  h('section', null, h('h3', null, 'The GM’s home, two rows'), h(U.Card, { flush: true, title: 'Insurance' }, h('div', { className: 'more' }, h('span', null, 'Reports from Telegram waiting'), h('b', null, '0')), h('div', { className: 'more' }, h('span', null, 'Driver groups to check'), h('b', null, '4'))), h('p', { className: 'small muted' }, 'The second row opens Groups and keywords.')),
  h('section', null, h('h3', null, 'Renamed while it waits'), h('div', null, h('b', null, 'Night shift chat'), ' ', ${WAIT}, ${HINT('The name doesn’t look like a driver group now')})),
  h('section', null, h('h3', null, 'Two groups to check with the same name'), h('div', null, h('b', null, 'Truck 415 · Sam Stage'), ${SUB('Bot added today, 9:12 AM')}, ${HINT('Another group to check has this name')}), h('div', null, h('b', null, 'Truck 415 · Sam Stage'), ${SUB('Bot added today, 11:40 AM')}, ${HINT('Another group to check has this name')})),
  h('section', null, h('h3', null, 'A report from a group no person turned on'), h('div', null, h('b', null, 'R-0044'), ${SUB('From the group Truck 88 · Robin Cole · nobody has checked this group')}), h('div', null, h('b', null, 'R-0041'), ${SUB('From the group Truck 230 · Pat Novak · Left off by Dana Brooks · Dec 22')}), h('p', { className: 'small muted' }, 'On From Telegram. New claim from either fills in no driver, truck or MC.')),
  h('section', null, h('h3', null, 'An earlier group is back while another group continues it'), h('div', null, h('b', null, 'Truck 61 · Kai Lund'), ' ', ${WAIT}, ${SUB('Bot added back today, 8:05 AM')}, ${HINT('The bot left this group Dec 8 and is back. Truck 61 · Kai Lund, added Dec 20, continued it: ask the dispatcher which is the driver’s.')}), h('div', null, h('b', null, 'Truck 61 · Kai Lund'), ' ', ${ON}, ${SUB('Bot added Dec 20 · 7 reports')}, ${HINT('The group it continued is back and waiting.')})),
  h('section', null, h('h3', null, 'Nothing to check'), h('p', { className: 'small muted' }, 'The card, the line on From Telegram and the GM’s second row aren’t there.')))`;

// 6 and 7. Phones
const PHONE = `h(Shell, { active: 'inbox', sections: NAV, user: INS, crumbs: ${crumbs('From Telegram', 'Groups and keywords')} },
  h(U.PageHeader, { title: 'Groups and keywords' }),
  h(U.Card, { title: 'Driver groups to check (4)', description: ${T(WHY)}, flush: true }, h('ul', { className: 'wl' },
    ${GROUPS.map(w => `h('li', null, h('b', null, ${T(w.title)}), ${SUB(`From the name: ${w.who} · ${w.truck}`)}, ${SUB(w.added)}, h('div', null, ${w.state}), ${w.hints.length ? w.hints.map(HINT).join(', ') : SUB(NAMED)}, ${BTN('Check', w.title)})`).join(', ')})))`;
const PHONE_WINDOW = `h('div', { className: 'dlgbg' }, ${DIALOG(NOT_FOUND)})`;

module.exports = [
  page('NewGroupWaitingScreen', 1440, 1320, 'Groups and keywords: driver groups nobody has checked come first, and a new one waits', PAGE),
  page('NewGroupCheckScreen', 1440, 920, 'Check opens the group’s window: the warning, what its name says, Turn on or Leave off', WINDOW),
  page('NewGroupWindowsScreen', 1440, 5900, 'The same window in every case: the name fits, pinning off, an earlier group before and after Yes, a refusal, a group that turned itself on, two drivers, two groups, and Edit on a left-off group and on one that looks like an earlier group', WINDOWS),
  page('NewGroupInboxScreen', 1440, 720, 'From Telegram says there are driver groups to check, and the menu counts them', INBOX),
  page('NewGroupTelegramScreen', 1200, 1000, 'What the bot says in a group that waits, and to the claims manager', TELEGRAM),
  page('NewGroupStatesScreen', 1440, 1260, 'Every other case: a long list, a stale window, what each button says after, the GM’s home, same names, a report from a group nobody turned on', STATES),
  page('NewGroupWaitingPhoneScreen', 390, 1290, 'Driver groups to check on a phone', PHONE),
  page('NewGroupCheckPhoneScreen', 390, 1200, 'The group’s window on a phone', PHONE_WINDOW),
];
