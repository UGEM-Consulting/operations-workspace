// Section 80 (drawn Dec 17, 2026, for approval): Co-driver for claims. Section 76's floating chat on Insurance pages for the
// Insurance and claims manager and everyday administrators (the GM later, separately; English only; its own limits: the user's
// decisions Dec 17). It reads the claim, report or loss run on the page with names as placeholders and amounts as labelled values,
// searches what From Telegram kept, and prepares (never saves) a new claim, details, key dates, notes and correspondence that the
// manager checks and saves in the page's own form. Rules sheet: docs/workflow/sheets/section-80-co-driver-claims.md.
// Fictional people and companies only; the signed-in manager is Dana Brooks.
const cw = require('./pages65.cjs').find(page => page.name === 'CwClaimScreen');
const cd = require('./pages87.cjs')[0];
const s68 = require('./pages77.cjs')[0];
const settings = require('./pages89.cjs').find(page => page.name === 'SettingsClaudeScreen');
const CHAT_STYLE = cd.style.slice(s68.style.length);
const STYLE = s68.style + cw.style + CHAT_STYLE
  + '.mode{display:inline-flex;padding:2px;border:1px solid var(--border);border-radius:999px;background:var(--muted);gap:2px}.chipx{border:0;background:transparent;padding:0;display:inline-flex;cursor:pointer;color:inherit}.mode button{border:0;background:transparent;cursor:pointer;padding:3px 10px;border-radius:999px;font:500 12px/18px var(--font-sans);color:var(--muted-foreground)}.mode button[aria-pressed=true]{background:var(--card);color:var(--foreground);box-shadow:0 1px 2px rgba(0,0,0,.15)}'
  + '.prep{display:grid;gap:8px;padding:10px 12px;border:1px solid color-mix(in srgb,var(--primary) 35%,var(--border));border-radius:var(--radius-md);background:var(--card)}.prep>b{font:600 13px/18px var(--font-sans)}'
  + '.prep dl{margin:0;display:grid;grid-template-columns:110px minmax(0,1fr);gap:4px 10px;font:400 13px/18px var(--font-sans)}.prep dt{color:var(--muted-foreground)}.prep dd{margin:0}.prep dd small{display:block;color:var(--muted-foreground);font-size:12px;line-height:16px}'
  + '.match{display:grid;gap:4px;padding:8px 10px;border:1px solid var(--border);border-radius:var(--radius-sm);background:var(--card)}.match .top{display:flex;justify-content:space-between;align-items:center;gap:8px}.match b{font:600 13px/18px var(--font-sans)}.match p{margin:0;font:400 13px/18px var(--font-sans)}.match span{font:400 12px/16px var(--font-sans);color:var(--muted-foreground)}'
  + '.held{display:flex;gap:8px;align-items:flex-start;padding:8px 10px;border-radius:var(--radius-sm);background:color-mix(in srgb,var(--warning) 16%,var(--card));font:500 13px/18px var(--font-sans)}.held .uo-icon{flex:none;width:16px;height:16px;margin-top:1px;color:var(--warning)}'
  + '.draft{margin:0;padding:10px 12px;border:1px solid var(--border);border-radius:var(--radius-sm);background:var(--card);font:400 13px/20px var(--font-sans);white-space:pre-wrap}'
  + '.fromcd{display:inline-flex;align-items:center;gap:4px;margin-left:6px;padding:0 6px;border-radius:999px;background:color-mix(in srgb,var(--primary) 14%,var(--card));color:var(--foreground);font:500 11px/18px var(--font-sans);vertical-align:middle}.fromcd.safety{background:var(--muted);color:var(--muted-foreground)}'
  + '.cd-changed{box-shadow:inset 3px 0 0 var(--primary);padding-left:12px}.was{display:block;margin-top:2px;font:400 12px/16px var(--font-sans);color:var(--muted-foreground);text-decoration:line-through}'
  + '.planlist{list-style:none;margin:0;padding:0;counter-reset:p}.planlist li{display:grid;grid-template-columns:28px minmax(0,1fr) auto;gap:var(--space-3);align-items:start;padding:var(--space-3) var(--space-5);border-top:1px solid var(--border)}.planlist li:first-child{border-top:0}'
  + '.planlist li::before{counter-increment:p;content:counter(p);display:grid;place-items:center;width:24px;height:24px;border-radius:50%;background:var(--muted);font:600 12px/24px var(--font-sans)}.planlist b{display:block;font:500 14px/20px var(--font-sans)}.planlist span{display:block;font:400 13px/18px var(--font-sans);color:var(--muted-foreground)}'
  + '.fields2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:var(--space-4)}.fields2 .full{grid-column:1/-1}'
  + '.tagrow{display:flex;flex-wrap:wrap;gap:8px}.tagrow .t{display:grid;grid-template-columns:40px auto;gap:8px;align-items:center;padding:6px 10px 6px 6px;border:1px solid var(--border);border-radius:var(--radius-md);font:400 13px/18px var(--font-sans)}.tagrow .t i{height:32px;border-radius:6px;background:var(--muted);display:grid;place-items:center}'
  + '@media (max-width:1100px){.fields2{grid-template-columns:minmax(0,1fr)}}';
const PRE = cw.pre;
const G = 'Co-driver for claims';
const page = (name, width, height, subtitle, body) => ({ name, group: G, width, height, subtitle, body, style: STYLE, pre: PRE });
const esc = text => String(text).replace(/'/g, '’');
const crumbs = (...labels) => `[${labels.map(label => `{ label: '${esc(label)}' }`).join(', ')}]`;
const shell = (active, crumb, body) => `h(Shell, { active: '${active}', sections: INS_NAV3, user: INS, crumbs: ${crumb} },
  ${body})`;
const NOTE = (title, text) => `h('div', { className: 'stack-sm' }, h('h3', null, '${esc(title)}'), h('p', { className: 'small muted' }, '${esc(text)}'))`;
const BADGE = (tone, label, dot = true) => `h(U.Badge, { tone: '${tone}'${dot ? ', dot: true' : ''} }, '${esc(label)}')`;
const BTN = (label, variant = 'outline', icon) => `h(U.Button, { size: 'sm', variant: '${variant}'${icon ? `, icon: '${icon}'` : ''} }, '${esc(label)}')`;
const ICONBTN = (icon, label) => `h(U.Button, { size: 'sm', variant: 'ghost', icon: '${icon}', 'aria-label': '${esc(label)}', title: '${esc(label)}' })`;
const OL = items => `h('ol', null, ${items.map(i => `h('li', null, '${esc(i)}')`).join(', ')})`;
const UL = items => `h('ul', null, ${items.map(i => `h('li', null, '${esc(i)}')`).join(', ')})`;
const P = text => `h('p', null, '${esc(text)}')`;
const SECT = (title, body) => `h('div', { className: 'sect' }, h('h4', null, '${esc(title)}'), ${body})`;
const FROM = (label = 'From Co-driver', safety) => `h('span', { className: 'fromcd${safety ? ' safety' : ''}' }, h(U.Icon, { name: '${safety ? 'link' : 'co-driver'}' }), '${esc(label)}')`;

// The chat, as section 76 draws it; the head says it's for claims, the foot can switch to Search From Telegram.
const ME = text => `h('div', { className: 'me' }, '${esc(text)}')`;
const ME_SEARCH = text => `h('div', { className: 'me' }, h('span', { className: 'row', style: { gap: 6, alignItems: 'center' } }, h(U.Icon, { name: 'search' }), 'Search: ${esc(text)}'))`;
const BOT = (body, { meta, acts = true, save } = {}) => `h('div', { className: 'bot' }, ${body}${meta ? `, h('span', { className: 'meta' }, '${esc(meta)}')` : ''}${acts ? `, h('div', { className: 'acts' }, ${save ? `${BTN(save, 'ghost', 'file-pen-line')}, ` : ''}${ICONBTN('check', 'Useful')}, ${ICONBTN('x', 'Not useful')}, ${BTN('What Claude read', 'ghost', 'eye')})` : ''})`;
const CTX = (chip, note, extra) => `h('div', { className: 'chat__ctx' }, ${chip ? `h('div', null, h('span', { className: 'chip' }, h(U.Icon, { name: 'eye' }), h('span', null, '${esc(chip)}'), h('button', { type: 'button', className: 'chipx', 'aria-label': 'Don’t read this page' }, h(U.Icon, { name: 'x' })))), ` : ''}h('p', null, '${esc(note)}')${extra ? ', ' + extra : ''})`;
const MODE = search => `h('div', { className: 'mode', role: 'group', 'aria-label': 'What the box does' }, h('button', { type: 'button', 'aria-pressed': ${!search} }, 'Ask'), h('button', { type: 'button', 'aria-pressed': ${!!search} }, 'Search From Telegram'))`;
const FOOT = (note, { off, search, placeholder } = {}) => `h('div', { className: 'chat__foot' }, ${MODE(search)}, h('div', { className: 'compose${off ? ' off' : ''}' }, h('span', { className: 'ph' }, '${esc(placeholder || (search ? 'Words, a truck, load or report number…' : 'Ask about this claim, or anything claims…'))}'), h(U.Button, { size: 'sm', icon: '${search ? 'search' : 'send'}', 'aria-label': '${search ? 'Search' : 'Ask'}', disabled: ${!!off} })), h('p', null, '${esc(note)}'))`;
const CHAT = (ctx, messages, foot, phone) => `h('section', { className: 'chat${phone ? ' phone' : ''}', 'aria-label': 'Co-driver' },
  h('div', { className: 'chat__head' }, h('span', { className: 'mark' }, h(U.Icon, { name: 'co-driver' })), h('div', { className: 't' }, h('b', null, 'Co-driver'), h('span', null, 'Claims · fills in, you save')), ${ICONBTN('rotate-ccw', 'New conversation')}, ${phone ? '' : `${ICONBTN('chevron-down', 'Minimise')}, `}${ICONBTN('x', 'Close')}),
  ${ctx},
  h('div', { className: 'chat__body' }, ${messages.join(', ')}),
  ${foot})`;
const FAB = (ctx, round) => `h('button', { className: 'fab${round ? ' round' : ''}', type: 'button', 'aria-label': 'Co-driver' }, h(U.Icon, { name: 'co-driver' })${round ? '' : `, 'Co-driver'${ctx ? `, h('span', { className: 'ctx' }, '· ${esc(ctx)}')` : ''}`})`;
const PREP = (title, rows, button, note) => `h('div', { className: 'prep' }, h('b', null, '${esc(title)}'), h('dl', null, ${rows.map(([k, v, from]) => `h('dt', null, '${esc(k)}'), h('dd', null, '${esc(v)}'${from ? `, h('small', null, '${esc(from)}')` : ''})`).join(', ')}), h('div', { className: 'row', style: { gap: 8, alignItems: 'center', flexWrap: 'wrap' } }, h(U.Button, { size: 'sm', icon: 'arrow-right' }, '${esc(button)}'), h('span', { className: 'small muted' }, '${esc(note)}')))`;
const MATCH = (letter, report, when, text, from) => `h('div', { className: 'match' }, h('div', { className: 'top' }, h('b', null, '${esc(letter)} · ${esc(report)}'), h(U.Button, { size: 'sm', variant: 'ghost', iconRight: 'chevron-right' }, 'Open ${esc(report)}')), h('p', null, '“${esc(text)}”'), h('span', null, '${esc(when)} · ${esc(from)}'))`;
const HELD = text => `h('div', { className: 'held' }, h(U.Icon, { name: 'shield-alert' }), '${esc(text)}')`;

// The claim on the page: C-0041, cargo, open, with room on the right for the chat.
const C41_HEAD = `h(U.PageHeader, { title: 'C-0041 · Cargo', badge: ${BADGE('info', 'Open')}, meta: ['Northwind Freight', 'Happened Dec 12, 2026', 'Ivan Petrov · Truck 318'],
    actions: [h(U.Button, { key: 's' }, 'Change status'), h(U.Button, { key: 'e', variant: 'outline', icon: 'pen-line' }, 'Edit details'), h(U.DropdownMenu, { key: 'm', triggerIcon: 'ellipsis', label: 'More actions', align: 'end', items: [{ label: 'Key dates', icon: 'calendar' }, { label: 'Add correspondence', icon: 'mail' }] })] })`;
const EV = (label, state, note) => `h('li', null, h('span', null, '${esc(label)}'), ${state === 'have' ? BADGE('success', 'Have it') : state === 'need' ? BADGE('warning', 'Still needed') : BADGE('neutral', 'Not needed', false)}${note ? `, h('small', null, '${esc(note)}')` : ''})`;
const C41_DETAILS = `h(U.Card, { title: 'Details' }, h(U.DescriptionList, { layout: 'rows', items: [
      { label: 'What happened', value: 'Seal broken at delivery; receiver refused 4 pallets.' }, { label: 'Where', value: 'Joliet, IL' }, { label: 'Load number', value: '447120' },
      { label: 'Broker', value: 'Summit Logistics · claims: Ana Reyes' }, { label: 'Claimed', value: '$8,450' },
      { label: 'Policy', value: h('span', { className: 'doc' }, h('span', null, 'Cargo · Prairie Insurance · deductible $1,000'), h('span', { className: 'small muted' }, 'In force on Dec 12, 2026')) },
      { label: 'Insurer’s claim number', value: '—' }, { label: 'Adjuster', value: '—' }] }))`;
const C41_DATES = `h(U.Card, { title: 'Key dates', actions: h(U.Button, { size: 'sm', variant: 'outline', icon: 'pen-line' }, 'Edit') },
    h('div', { className: 'dates' },
      h('div', null, h('span', null, 'Happened'), h('b', null, 'Dec 12, 2026')),
      h('div', null, h('span', null, 'Formal claim received'), h('b', null, 'Dec 14, 2026'), h('span', null, 'From the broker')),
      h('div', null, h('span', null, 'Insurer notified'), h('b', null, 'Dec 13, 2026'), h('span', null, 'Prairie, by phone')),
      h('div', null, h('span', null, 'Respond by'), h('b', null, '—'), h('span', null, 'Not set'))))`;
const C41_NEEDS = `h(U.Card, { title: 'What it needs', description: 'Before filing with the insurer: 2 still needed, and the insurer’s claim number and adjuster.', flush: true },
    h('ul', { className: 'ev' }, ${EV('Photos', 'have', '6 from Telegram, Truck 318 group')}, ${EV('Bill of lading', 'have', 'BOL 447120.pdf')}, ${EV('Delivery receipt with exceptions', 'have')}, ${EV('Seal numbers', 'need')}, ${EV('Cargo invoice', 'need', 'Ask the broker')}, ${EV('Reefer download', 'nn', 'Dry van')}))`;
const C41 = (extra = '') => `${C41_HEAD},
  h('div', { className: 'stack', style: { paddingRight: 470 } }, ${extra ? extra + ', ' : ''}${C41_DETAILS}, ${C41_DATES}, ${C41_NEEDS})`;
const CLAIM_CRUMB = crumbs('Insurance', 'Claims', 'C-0041');
const READ_CLAIM = 'The claim’s fields, names as [driver], [broker]…, amounts as numbers, notes and messages masked. Never photos, PDFs or file names.';
const SUGG = (items) => `h('div', { className: 'sugg' }, ${items.map(i => `h('span', null, '${esc(i)}')`).join(', ')})`;

// 1. Opened on a claim ----------------------------------------------------------------------------------------------------------
const ASK = shell('claims', CLAIM_CRUMB, `${C41()},
  ${CHAT(CTX('Reading C-0041 · Cargo', READ_CLAIM),
    [`h('div', { className: 'bot' }, ${P('Hi Dana. Ask me about C-0041, or anything claims. I can fill in forms for you to check; you always press Save.')}, ${SUGG(['Where does it stand?', 'What’s blocking filing?', 'Fill in details', 'Search From Telegram'])})`],
    FOOT('Masked before sending · English only · each question is 1 of your 60 today'))}`);

// 2. Where does it stand? ------------------------------------------------------------------------------------------------------
const STAND_ANSWER = `${P('Open 5 days. Summit Logistics’ formal claim for $8,450 came Dec 14, so under 49 CFR 370 you must acknowledge it in writing by Jan 13 and pay, decline or offer by Apr 13 (the dates Key dates counts). It can’t be filed with Prairie yet.')},
    ${SECT('This week, in order', OL(['Ask the driver for the seal number: R-0127 says the seal was cut, but no number was sent.', 'Ask Ana Reyes at Summit Logistics for the cargo invoice.', 'Call Prairie for the claim number and adjuster: you notified them Dec 13 by phone.', 'Set Respond by in Key dates: it suggests Jan 13.']))},
    ${SECT('Blocking filing', UL(['Seal numbers', 'Cargo invoice', 'Insurer’s claim number and adjuster']))},
    ${SECT('Good to know', UL(['$8,450 is above the $1,000 deductible: once filed, Prairie handles the rest.', 'Charging the driver is Undecided. That’s your call; I don’t suggest it.']))}`;
const STAND = shell('claims', CLAIM_CRUMB, `${C41()},
  ${CHAT(CTX('Reading C-0041 · Cargo', 'Masked, names as placeholders'),
    [ME('Where does it stand?'), BOT(STAND_ANSWER, { meta: 'Read the claim, 3 report messages and the policy', save: 'Save as a note on C-0041' })],
    FOOT('Masked before sending · English only · 4 of 60 today'))}`);

// 3. Search From Telegram ------------------------------------------------------------------------------------------------------
const SEARCH = shell('claims', CLAIM_CRUMB, `${C41()},
  ${CHAT(CTX('Reading C-0041 · Cargo', 'Search looks in this claim’s reports first, then everything else From Telegram kept.'),
    [ME_SEARCH('seal'),
     BOT(`${P('The driver wrote about the seal twice on Dec 12 (M1, M2) but never sent its number. M3 is another truck and load.')},
       h('div', { className: 'stack-sm' },
         ${MATCH('M1', 'R-0127', 'Dec 12, 6:41 PM · in C-0041', 'The seal was broken at unloading, the receiver refused 4 pallets', 'the driver · translated from Russian')},
         ${MATCH('M2', 'R-0127', 'Dec 12, 6:44 PM · in C-0041', 'Photo of the seal, it is cut', 'the driver · caption of a photo')},
         ${MATCH('M3', 'R-0119', 'Dec 3 · Truck 204 group · not a claim', 'new seal put on after the scale', 'the driver')}),
       h('p', { className: 'small muted', style: { margin: 0 } }, 'Only messages the bot kept. Telegram doesn’t let bots read a chat’s past messages, so anything not kept can’t be found.')`, { meta: 'Searched 1,204 kept messages, 3 matched · sent the 3, masked' })],
    FOOT('Claude reads only the matches · 5 of 60 today', { search: true }))}`);

// 4. Start a claim from a report: From Telegram's Start a claim opens New claim from the report, as now; Co-driver fills it in
const WS = 'workspace';
const FIELD = (input, from, kind) => `h('div', { className: 'stack-sm' }, ${input}, h('div', null, ${FROM(from, kind)}))`;
const REPORT_CARD = `h(U.Card, { title: 'From R-0131', description: 'Truck 412 group · Dec 16, 2026, 7:05 AM' }, h(U.Timeline, { items: [
      { title: 'Aidar Saliev', meta: '7:05 AM · Russian', body: 'Задел столб задом на заправке Love’s в Амарилло, разбил фонарь трейлера. Груз 447655 в порядке.' },
      { title: 'English', meta: 'Claude’s translation', body: 'Backed into a pole at the Love’s fuel stop in Amarillo, broke the trailer light. Load 447655 is fine.' },
      { title: 'Aidar Saliev', meta: '7:07 AM', body: '4 photos' }] }))`;
const START = shell('claims', crumbs('Insurance', 'Claims', 'New claim'), `h(U.PageHeader, { title: 'New claim', description: 'From R-0131 · Truck 412 group' }),
  h('div', { className: 'stack', style: { paddingRight: 470 } }, ${REPORT_CARD},
    h(U.Card, { title: 'The claim' }, h('div', { className: 'fields2' },
      h(U.Select, { label: 'Kind', value: '', placeholder: 'Choose', options: [] }),
      ${FIELD(`h(U.Input, { label: 'Happened', value: 'Dec 16, 2026' })`, 'From the report', WS)},
      h('div', { className: 'full' }, h(U.Input, { label: 'Where', value: '' })),
      ${FIELD(`h(U.Input, { label: 'Driver and truck', value: 'Aidar Saliev · Truck 412' })`, 'From the group', WS)},
      ${FIELD(`h(U.Select, { label: 'MC', value: 'n', options: [{ value: 'n', label: 'Northwind Freight' }] })`, 'From the group', WS)}))),
  ${CHAT(CTX('Reading R-0131 · the report on this form', 'Its messages masked with numbered marks, the driver as a role, photos as a count. Never the photos.'),
    [ME('Fill in the form from R-0131'),
     BOT(`${P('Our truck, backing into a fixed object; no other party was mentioned. Ready for you to check:')},
       ${PREP('Fills in on this form', [
         ['Kind', 'Our truck', 'From Co-driver'], ['Where', 'Love’s fuel stop, Amarillo TX', 'From Co-driver'],
         ['What happened', 'Backed into a pole at a fuel stop; the trailer’s rear light is broken. Cargo not damaged.', 'From Co-driver'],
         ['Load number', '447655', 'From “Груз 447655 в порядке”, 7:05 AM']], 'Fill in the form', 'Happened, driver, truck and MC are already on the form. Co-driver fills only kind, where, what happened, the load and the broker’s contact. Nothing is saved until you press Create claim.')}`, { meta: 'Read R-0131' })],
    FOOT('Masked before sending · English only · 6 of 60 today', { placeholder: 'Ask about this report…' }))}`);

// 5. The same form after Fill in the form ---------------------------------------------------------------------------------------
const FORM = shell('claims', crumbs('Insurance', 'Claims', 'New claim'), `h(U.PageHeader, { title: 'New claim', description: 'From R-0131 · Truck 412 group' }),
  h('div', { className: 'stack', style: { maxWidth: 880 } },
    h(U.Alert, { tone: 'info', title: 'Filled in by Co-driver from R-0131' }, h('p', null, 'Check each field. A field you change loses its mark. Nothing is saved until you press Create claim, and the timeline will say “Filled by Co-driver, checked by Dana Brooks”.')),
    h(U.Card, { title: 'The claim' }, h('div', { className: 'fields2' },
      ${FIELD(`h(U.Select, { label: 'Kind', value: 'o', options: [{ value: 'o', label: 'Our truck' }] })`, 'From Co-driver')},
      ${FIELD(`h(U.Input, { label: 'Happened', value: 'Dec 16, 2026' })`, 'From the report', WS)},
      h('div', { className: 'full' }, ${FIELD(`h(U.Input, { label: 'Where', value: 'Love’s fuel stop, Amarillo TX' })`, 'From Co-driver')}),
      h('div', { className: 'full' }, ${FIELD(`h(U.Textarea, { label: 'What happened', rows: 2, value: 'Backed into a pole at a fuel stop; the trailer’s rear light is broken. Cargo not damaged.' })`, 'From Co-driver')}))),
    h(U.Card, { title: 'Driver, truck and load' }, h('div', { className: 'fields2' },
      ${FIELD(`h(U.Input, { label: 'Driver', value: 'Aidar Saliev' })`, 'From the group', WS)},
      ${FIELD(`h(U.Input, { label: 'Truck', value: '412' })`, 'From the group', WS)},
      ${FIELD(`h(U.Input, { label: 'MC', value: 'Northwind Freight' })`, 'From the group', WS)},
      ${FIELD(`h(U.Input, { label: 'Load number', value: '447655' })`, 'From “Груз 447655 в порядке”, 7:05 AM')})),
    h('div', { className: 'row', style: { gap: 8 } }, h(U.Button, null, 'Create claim'), h(U.Button, { variant: 'outline' }, 'Cancel'))),
  ${FAB('R-0131')}`);

// 6. Fill in details on an open claim: a Prepared card, then Edit details opened with each change marked ---------------------
const CHG = (label, value, was, area) => `h('div', { className: 'cd-changed stack-sm' }, ${area ? `h(U.Textarea, { label: '${esc(label)}', rows: 3, value: '${esc(value)}' })` : `h(U.Input, { label: '${esc(label)}', value: '${esc(value)}' })`}, h('div', null, ${FROM()}, h('span', { className: 'was' }, 'Was: ${esc(was)}')))`;
const FILL_HEAD = `h(U.PageHeader, { title: 'C-0041 · Cargo', badge: ${BADGE('info', 'Open')}, meta: ['Northwind Freight', 'Happened Dec 12, 2026', 'Ivan Petrov · Truck 318'],
    actions: [h(U.Button, { key: 's', disabled: true }, 'Change status'), h(U.Button, { key: 'e', variant: 'outline', icon: 'pen-line', disabled: true }, 'Edit details')] })`;
const FILL_EDIT = `h(U.Card, { title: 'Edit details', description: 'Every other action waits while you edit, as now.' }, h('div', { className: 'stack' },
      ${CHG('What happened', 'Seal found cut at delivery; the receiver refused 4 of 22 pallets as possibly tampered with.', 'Seal broken at delivery; receiver refused 4 pallets.', true)},
      ${CHG('Where', 'Receiver’s dock, Joliet IL', 'Joliet, IL')},
      h(U.Input, { label: 'Load number', value: '447120' })))`;
const FILL = shell('claims', CLAIM_CRUMB, `${FILL_HEAD},
  h('div', { className: 'stack', style: { paddingRight: 470 } }, ${FILL_EDIT},
    h('div', { className: 'savebar', style: { position: 'static' } }, h('b', null, '2 changes, both from Co-driver'), h('div', { className: 'acts' }, ${BTN('Undo changes', 'ghost')}, h(U.Button, { size: 'sm' }, 'Save')))),
  ${CHAT(CTX('Reading C-0041 · Cargo', 'Masked, names as placeholders'),
    [ME('Fill in what happened from the driver’s messages'),
     BOT(`${PREP('Edit details, 2 changes', [
         ['What happened', 'Seal found cut at delivery; the receiver refused 4 of 22 pallets as possibly tampered with.', 'From R-0127, messages M1–M3'],
         ['Where', 'Receiver’s dock, Joliet IL', 'From R-0127']], 'Open Edit details', 'Co-driver changes only what happened, where, the load number and the broker’s contact. Each change is marked; the save bar counts them.')}`, { meta: 'Read the claim and R-0127' })],
    FOOT('Masked before sending · English only · 7 of 60 today'))}`);

// 7. Draft a letter (slice 2) ------------------------------------------------------------------------------------------------
const LETTER = `Dear Ana Reyes,

We received Summit Logistics’ claim of December 14, 2026 for $8,450, for load 447120 delivered in Joliet, IL on December 12, 2026 (our claim C-0041).

We are investigating and have notified our cargo insurer. To complete the file, please send the commercial invoice for the refused pallets.

We will pay, decline or make an offer in writing within 120 days of receiving the claim, as 49 CFR Part 370 requires.

Dana Brooks
Insurance and claims manager, Northwind Freight`;
const DRAFT = shell('claims', CLAIM_CRUMB, `${C41()},
  ${CHAT(CTX('Reading C-0041 · Cargo', 'Masked, names as placeholders'),
    [ME('Draft the acknowledgement to the broker'),
     BOT(`${P('An acknowledgement, due by Jan 13. Names and numbers were hidden from Claude and put back here.')}, h('pre', { className: 'draft' }, '${esc(LETTER).replace(/\n/g, '\\n')}'),
       h('div', { className: 'row', style: { gap: 8, flexWrap: 'wrap' } }, ${BTN('Copy', 'outline', 'copy')}, h(U.Button, { size: 'sm', icon: 'arrow-right' }, 'Open Add correspondence')),
       h('div', { className: 'who' }, h(U.Icon, { name: 'shield-alert' }), 'Check before sending: it must not admit fault or promise payment.'), h('p', { className: 'small muted', style: { margin: 0 } }, 'Send it from your email. Add correspondence opens filled in as Sent, to the broker; attach the PDF you sent and save.')`, { meta: 'Read the claim' }),
     ME('Shorter, and don’t mention the insurer')],
    FOOT('Masked before sending · English only · 9 of 60 today'))}`);

// 9. In suit or on hold, and what it never prepares --------------------------------------------------------------------------
const C13 = `h(U.PageHeader, { title: 'C-0013 · Auto liability', badge: ${BADGE('danger', 'In suit')}, meta: ['Lakeside Carriers', 'Happened Nov 21, 2026', 'Jo Kim · Truck 207'], actions: [h(U.Button, { key: 's' }, 'Change status'), h(U.Button, { key: 'e', variant: 'outline', icon: 'pen-line' }, 'Edit details')] }),
  h('div', { className: 'stack', style: { paddingRight: 470 } },
    h(U.Alert, { tone: 'warning', title: 'Litigation hold since Dec 4, 2026' }, h('p', null, 'Suit filed by the other driver. Nothing can be removed from this claim.')),
    h(U.Card, { title: 'Key dates' }, h('div', { className: 'dates' }, h('div', null, h('span', null, 'Respond by'), h('b', null, 'Dec 19, 2026'), ${BADGE('warning', 'In 2 days')}, h('span', null, 'Answer to the suit, per the attorney')))))`;
const HELDSCR = shell('claims', crumbs('Insurance', 'Claims', 'C-0013'), `${C13},
  ${CHAT(CTX(null, 'C-0013 isn’t read.', HELD('C-0013 is in suit: Co-driver doesn’t read it. Sending a claim in suit to an outside service is the attorney’s call.')),
    [ME('Where does it stand?'),
     `h('div', { className: 'bot' }, ${P('I don’t read claims in suit or on hold, so nothing about C-0013 was sent. General questions still work.')})`,
     ME('What does “reserve” mean?'),
     BOT(`${P('The amount the insurer sets aside for what it expects to pay on a claim. It changes as the claim goes on, and it isn’t a payment.')}`, { meta: 'Read your question only' }),
     ME('Mark it as filed'),
     `h('div', { className: 'bot' }, ${P('I can’t prepare that. Status changes, charges, payments, reserves, the hold, links to Safety and removals are always yours: use Change status on the page. Nothing was sent.')})`],
    FOOT('Masked before sending · English only · 12 of 60 today'))}`);

// 10. Morning plan on Claims (slice 3) ---------------------------------------------------------------------------------------
const PLANITEM = (title, why, btn) => `h('li', null, h('div', null, h('b', null, '${esc(title)}'), h('span', null, '${esc(why)}')), ${BTN(btn, 'ghost')})`;
const PLAN = shell('claims', crumbs('Insurance', 'Claims'), `h(U.PageHeader, { title: 'Claims', description: '9 open · 2 due this week', actions: [h(U.Button, { key: 'n', icon: 'plus' }, 'New claim')] }),
  h(U.Card, { title: 'Your plan for today', description: 'Written by Co-driver at 8:14 AM from what’s due, what’s missing and what’s waiting. Not kept: it’s gone when you leave.', actions: ${BTN('Write again', 'ghost', 'rotate-ccw')}, flush: true },
    h('ol', { className: 'planlist' },
      ${PLANITEM('C-0013 · answer to the suit due Dec 19', 'In suit: check with the attorney today that they have what they need.', 'Open C-0013')},
      ${PLANITEM('C-0047 · save the dashcam footage', 'Asked for 20 hours ago and not marked saved yet: save it before the camera records over it.', 'Open C-0047')},
      ${PLANITEM('From Telegram · 1 report waiting since yesterday', 'Start a claim from it, add it to one, or mark it Not a claim.', 'Open From Telegram')},
      ${PLANITEM('C-0041 · acknowledge the broker by Jan 13', 'Also blocking filing: seal numbers and the cargo invoice.', 'Open C-0041')},
      ${PLANITEM('C-0036 · no change in 31 days', 'Filed with Prairie; ask the adjuster for an update.', 'Open C-0036')},
      ${PLANITEM('Lakeside Carriers · COI expires Dec 28', 'Ask the agent for the renewal.', 'Open Company documents')}),
    h('p', { className: 'small muted', style: { margin: 0, padding: '0 var(--space-5) var(--space-4)' } }, 'Read 9 open claims as Claim 1–9, 1 waiting report and 1 expiring COI, without names')),
  h(U.Card, { flush: true }, h(U.Table, { caption: 'Open claims', columns: [{ key: 'n', label: 'Claim' }, { key: 'k', label: 'Kind' }, { key: 'd', label: 'Driver' }, { key: 's', label: 'Status' }, { key: 'u', label: 'Due' }],
    rows: [{ n: 'C-0047', k: 'Auto liability', d: 'Ivan Petrov', s: ${BADGE('info', 'Open')}, u: 'Footage now' }, { n: 'C-0041', k: 'Cargo', d: 'Ivan Petrov', s: ${BADGE('info', 'Open')}, u: '—' }, { n: 'C-0036', k: 'Cargo', d: 'Aidar Saliev', s: ${BADGE('info', 'Filed')}, u: '—' }, { n: 'C-0013', k: 'Auto liability', d: 'Jo Kim', s: ${BADGE('danger', 'In suit')}, u: 'Dec 19' }] })),
  ${NOTE('Before you ask', 'The card shows only Write my plan, and nothing is read until you press it. The plan is never written by itself and never kept.')},
  ${FAB()}`);

// 11. Patterns on the loss run (slice 3) --------------------------------------------------------------------------------------
const PAT = (title, sure, text, tix) => `h('div', { className: 'pat' }, h('div', { className: 'top' }, h('b', null, '${esc(title)}'), ${BADGE(sure === 'Clear' ? 'warning' : 'neutral', sure)}), h('p', null, '${esc(text)}'), ${tix.length ? `h('div', { className: 'tix' }, ${tix.map(t => `h(U.Button, { size: 'sm', variant: 'outline' }, '${t}')`).join(', ')})` : ''})`.replace(/, \)$/, ')');
const PATTERNS = shell('reports', crumbs('Reports', 'Insurance', 'Loss run'), `h(U.PageHeader, { title: 'Reports', description: 'Insurance · Loss run · Lakeside Carriers · policy year 2026' }),
  h('div', { style: { paddingRight: 470 } }, h(U.Card, { flush: true }, h(U.Table, { caption: 'Loss run', columns: [{ key: 'n', label: 'Claim' }, { key: 'k', label: 'Kind' }, { key: 'd', label: 'Day' }, { key: 'p', label: 'Paid' }, { key: 's', label: 'Status' }],
    rows: [{ n: 'C-0044', k: 'Cargo', d: 'Dec 2', p: '$0', s: 'Open' }, { n: 'C-0039', k: 'Auto liability', d: 'Nov 18', p: '$3,200', s: 'Settled' }, { n: 'C-0031', k: 'Cargo', d: 'Oct 30', p: '$5,100', s: 'Closed' }, { n: 'C-0027', k: 'Cargo', d: 'Oct 2', p: '$2,950', s: 'Closed' }, { n: 'C-0013', k: 'Auto liability', d: 'Nov 21', p: '$0', s: 'In suit' }] }))),
  ${CHAT(CTX('Reading the loss run · Lakeside · 2026', '23 claims as Claim 1, 2…: kind, MC, broker, month, place, amounts and status. Never drivers or trucks.'),
    [ME('Any patterns?'),
     BOT(`${PAT('One broker in a third of cargo claims', 'Clear', 'Summit Logistics is on 4 of 11 cargo claims ($13,250 claimed), all refused on delivery. Their receivers may be strict about seals: worth asking Dispatch.', ['C-0044', 'C-0031', 'C-0027', 'C-0019'])}, ${PAT('Fuel stops', 'Worth a look', '4 of 9 our-truck claims happened backing up at a fuel stop. A reminder in the drivers’ pinned how-to might help.', ['C-0052', 'C-0039', 'C-0030', 'C-0021'])}, ${PAT('Autumn cost the most', 'Worth a look', 'Oct–Nov: 7 claims, $11,250 paid by the company.', [])}`, { meta: 'Read 23 claims; claim numbers put back here' })],
    FOOT('Facts to check, never a decision by themselves · 2 of 60 today', { placeholder: 'Ask about these claims…' }))}`);

// 12. What Claude read --------------------------------------------------------------------------------------------------------
const SENT = `Claim: cargo · open · happened 2026-12-12 · open 5 days
Where: Joliet, IL
What happened: Seal broken at delivery; receiver refused 4 pallets.
Parties: driver [driver] · truck [truck] · broker Summit Logistics · broker contact [contact 1]
Amounts (USD): claimed 8450 · deductible 1000 · reserve none · paid none
Policy: cargo · insurer Prairie Insurance · in force on the day: yes
Insurer’s claim number: no · adjuster: no
Dates: formal claim received 2026-12-14 · insurer notified 2026-12-13 by phone · respond by: not set
Needs: photos have · bill of lading have · delivery receipt with exceptions have · seal numbers NEEDED · cargo invoice NEEDED · reefer download not needed
Files: 6 photos (Damage 4, Seal 1, BOL 1) · 1 PDF (BOL)
Driver charge: undecided · Safety accident linked: no
Due (counted by the workspace): acknowledge by 2027-01-13 · pay, decline or offer by 2027-04-13
From Telegram, R-0127 (Truck group):
  the driver (6:41 PM): Пломба сорвана при выгрузке, получатель отказался от 4 паллет, груз [number 1]
  the driver (6:44 PM, caption): Фото пломбы, она срезана
  staff (6:50 PM): ok, send BOL
Question: Where does it stand?`;
const WHAT = `h('div', { className: 'dlgbg' }, h(U.Dialog, { title: 'What Claude read', description: 'Exactly what was sent for this answer. Not stored: it is gone when the conversation ends.', open: true, cancelLabel: 'Close' },
  h('pre', { className: 'sent' }, '${esc(SENT).replace(/\n/g, '\\n')}'),
  h('p', { className: 'small muted', style: { margin: 0 } }, 'Companies by name, people as placeholders, numbers as numbered marks put back only on your screen. Amounts are sent as numbers so answers can use them. Photos and PDFs are never sent, only their count and tags. A name typed by someone the workspace doesn’t know can still be in a message.')))`;

// 13. Settings › Claude: the claims row with its own limits ------------------------------------------------------------------------
const TRANSLATE_END = "h('div', { className: 'm' }, h('b', null, '$2.61'), '$0.002 / $0.01'))),";
const NEW_ROW = `
        h('li', { className: 'changed' },
          h('div', { className: 'colsm' }, h(U.Switch, { label: h('span', null, 'Co-driver for claims', h('span', { className: 'mark' }, 'New')), description: 'Off to start. Shows the Co-driver button on Insurance pages and Reports › Insurance, for the claims manager and administrators. It fills in forms; a person saves. The claims manager never sees a cost.', checked: true }),
            null),
          h('div', { className: 'm' }, h('b', null, '86'), 'this month'),
          h('div', { className: 'm' }, h('b', null, '$5.12'), 'about $0.06 each'),
          h('div', { className: 'sent' }, h('button', { type: 'button', className: 'uo-btn uo-btn--ghost uo-btn--sm', 'aria-expanded': 'true', style: { paddingLeft: 0 } }, 'What is sent to Anthropic ▾'), h('ul', null, h('li', null, 'The claim, report or loss run on the page as labelled values; amounts as numbers.'), h('li', null, 'Companies (the insurer, the broker) by name; people as [driver], [contact 1], [adjuster]…, put back only on the screen.'), h('li', null, 'Notes and drivers’ messages masked: numbers, emails, codes, VINs, plates and every name the workspace or the claim knows.'), h('li', null, 'Search matches From Telegram, masked, for a summary only; the search itself never goes to Claude.'), h('li', null, 'Never photos, videos, PDFs, file names, SSNs, test results or MVRs, and nothing from a claim in suit or on hold.'), h('li', null, 'A name or an injury written in a message by someone the workspace doesn’t know can still be in it. What Claude read shows exactly what was sent.'))))),`;
const LIMITS_AT = "h('p', { className: 'foot' }, 'This month: 19 ignored";
const NEW_LIMITS = "h('p', { className: 'foot', style: { flexBasis: '100%' } }, 'Co-driver for claims this month: 2 couldn’t answer · 51 marked useful, 6 not.'), h('div', { style: { minWidth: '260px' } }, h(U.Input, { label: 'Co-driver for claims a month', inputMode: 'numeric', value: '400', hint: 'Apart from IT’s Co-driver.', width: 'sm' })), h('div', { style: { minWidth: '260px' } }, h(U.Input, { label: 'Co-driver for claims, each person a day', inputMode: 'numeric', value: '60', hint: 'Resets at midnight Eastern.', width: 'sm' })), ";
if (!settings.body.includes(TRANSLATE_END) || !settings.body.includes(LIMITS_AT)) throw new Error('Section 78 Claude settings changed: update pages91');
const SETTINGS = settings.body.replace(TRANSLATE_END, () => TRANSLATE_END.slice(0, -3) + '),' + NEW_ROW).replace(LIMITS_AT, () => NEW_LIMITS + LIMITS_AT)
  .replace("'The floating assistant, for IT specialists and administrators.'", "'The floating assistant on IT pages, for IT specialists and administrators. Claims has its own row above.'");

// 14. States ----------------------------------------------------------------------------------------------------------------
const STATE = (badge, tone, body, acts) => `h('div', { className: 'bot' }, h('div', { className: 'row', style: { justifyContent: 'space-between' } }, h('b', { className: 'small' }, 'Co-driver'), ${BADGE(tone, badge)}), ${body}${acts ? `, h('div', { className: 'acts' }, ${acts})` : ''})`;
const STATES = shell('claims', CLAIM_CRUMB, `h(U.PageHeader, { title: 'Co-driver’s claims states', description: 'Each as it shows in the chat. Section 76’s other states (thinking, couldn’t answer, a password) stay as they are.' }),
  h('div', { className: 'states' },
    ${STATE('Claim changed', 'info', `h('div', { className: 'stack-sm' }, ${P('Pat changed C-0041 since Co-driver read it. Edit details opens with the claim as it is now, filling only fields nobody changed, under this banner:')}, h(U.Alert, { tone: 'warning', title: 'C-0041 changed since Co-driver read it' }, h('p', null, 'Check each field.')))`, BTN('Open Edit details', 'outline', 'arrow-right'))},
    ${STATE('Already in a claim', 'neutral', P('R-0127 is already in C-0041, so I won’t fill in a new claim from it. A report marked Not a claim can’t start one either.'), BTN('Open C-0041', 'outline', 'arrow-right'))},
    ${STATE('Can’t prepare that', 'neutral', P('Status changes, charges, payments, reserves, the hold, links to Safety and removals are always yours. Use Change status on the page. Nothing was sent.'))},
    ${STATE('In suit or on hold', 'warning', HELD('C-0013 is in suit: Co-driver doesn’t read it. Nothing was sent or counted.'))},
    ${STATE('Now on hold', 'warning', HELD('C-0041 was put on hold since this conversation began. Its earlier answers aren’t sent again. Start a new conversation; Co-driver won’t read C-0041 while it’s on hold.'), BTN('New conversation', 'outline', 'rotate-ccw'))},
    ${STATE('No matches', 'neutral', P('Nothing From Telegram matches “seal 4471”. Only messages the bot kept can be found. Nothing was sent to Claude.'))},
    ${STATE('Month’s limit reached', 'warning', P('This month’s 400 claims questions are used. Search From Telegram still shows the matches, without Co-driver’s summary. Ask an administrator to raise the limit in Settings › Claude.'))},
    ${STATE('Your limit for today', 'warning', P('You’ve asked today’s 60. It resets at midnight US Eastern. Nothing was sent.'))},
    ${STATE('Not connected', 'neutral', P('Claude isn’t connected, so Co-driver can’t answer. Claims work as before.'), BTN('Open Settings', 'ghost', 'settings'))},
    ${STATE('Another claim', 'info', P('You opened C-0047. This conversation is about C-0041. Start a new one to read C-0047.'), BTN('Ask about C-0047', 'outline', 'arrow-right'))},
    ${STATE('Conversation is full', 'neutral', P('That was the 10th question here. Start a new conversation to ask more.'), BTN('New conversation', 'outline', 'rotate-ccw'))},
    ${STATE('Nothing to fill in from', 'neutral', P('R-0131 has only photos, so there are no words to fill in from. Fill in the form yourself. Nothing was sent or counted.'))},
    ${STATE('Another kind', 'info', P('This conversation is about H-0012 (IT). Start a claims conversation to read C-0041.'), BTN('Ask about C-0041', 'outline', 'arrow-right'))},
    ${STATE('Not English', 'neutral', P('Co-driver answers in English. Your question was read as it is; the answer below is in English.'))}),
  ${NOTE('When Co-driver for claims is off', 'The button doesn’t show on Insurance pages. An older page that still calls it gets “Co-driver is off” and nothing is sent. Every refusal above is decided before anything goes to Claude.')}`);

// 15–16. Phone -------------------------------------------------------------------------------------------------------------------
const PHONE = CHAT(CTX('Reading C-0041', 'Masked, names as placeholders'),
  [ME('Where does it stand?'), BOT(`${P('Open 5 days. Acknowledge Summit Logistics’ claim by Jan 13; decide by Apr 13. Not ready to file with Prairie.')},
    ${SECT('This week', OL(['Ask the driver for the seal number.', 'Ask the broker for the cargo invoice.', 'Call Prairie for the claim number and adjuster.']))}`, { meta: 'Read the claim', save: 'Save as a note' })],
  FOOT('Masked · English only · 4 of 60 today'), true);
const PHONE_SEARCH = CHAT(CTX('Reading C-0041', 'This claim’s reports first, then everything kept'),
  [ME_SEARCH('seal'), BOT(`${P('Mentioned twice on Dec 12; no seal number was sent.')}, h('div', { className: 'stack-sm' }, ${MATCH('M1', 'R-0127', 'Dec 12, 6:41 PM', 'The seal was broken at unloading…', 'the driver')}, ${MATCH('M2', 'R-0127', 'Dec 12, 6:44 PM', 'Photo of the seal, it is cut', 'the driver')}), h('p', { className: 'small muted', style: { margin: 0 } }, 'Only messages the bot kept. Telegram doesn’t let bots read a chat’s past messages.')`, { meta: 'Searched 1,204 · 2 matched' })],
  FOOT('The workspace searches; Claude reads the matches', { search: true }), true);

// 17. After saving: the timeline says who checked what Co-driver filled in ------------------------------------------------------
const SAVED = shell('claims', crumbs('Insurance', 'Claims', 'C-0052'), `h(U.PageHeader, { title: 'C-0052 · Our truck', badge: ${BADGE('info', 'Open')}, meta: ['Northwind Freight', 'Happened Dec 16, 2026', 'Aidar Saliev · Truck 412'], actions: [h(U.Button, { key: 's' }, 'Change status'), h(U.Button, { key: 'e', variant: 'outline', icon: 'pen-line' }, 'Edit details')] }),
  h('div', { className: 'stack', style: { maxWidth: 880 } },
    h(U.Card, { title: 'Timeline', description: 'Every change and note, with who made it.' }, h(U.Timeline, { items: [
      { title: 'Claim created from R-0131', meta: 'Dana Brooks · Dec 17, 2026, 9:02 AM', body: 'Filled by Co-driver, checked by Dana Brooks: kind, where, what happened, load number.' },
      { title: 'Report R-0131 taken into this claim', meta: 'Dana Brooks · Dec 17, 2026, 9:02 AM' }] })),
    ${NOTE('Only what the manager saved', 'The event names the fields Co-driver filled in that were saved as they were. A field the manager changed counts as theirs. What Claude read and its answer are not kept.')}),
  ${FAB()}`);

// 18. Add correspondence, filled in from a draft (slice 2) --------------------------------------------------------------------
const CORR = `h('div', { className: 'dlgbg' }, h(U.Dialog, { title: 'Add correspondence · C-0041', size: 'md', description: 'Filled in by Co-driver from the draft. Send the letter from your email first; nothing is sent from here.', open: true, actions: [h(U.Button, { key: 's' }, 'Save'), h(U.Button, { key: 'c', variant: 'outline' }, 'Cancel')] },
  h('div', { className: 'stack' },
    h('div', { className: 'fields2' }, h('div', { className: 'stack-sm' }, h(U.Select, { label: 'Sent or received', value: 's', options: [{ value: 's', label: 'Sent' }] }), h('div', null, ${FROM()})), h('div', { className: 'stack-sm' }, h(U.Input, { label: 'Date', value: 'Dec 17, 2026' }), h('div', null, ${FROM('Today', WS)}))),
    h('div', { className: 'fields2' }, h('div', { className: 'stack-sm' }, h(U.Select, { label: 'To', value: 'b', options: [{ value: 'b', label: 'The broker · Summit Logistics' }] }), h('div', null, ${FROM()})), h('div', { className: 'stack-sm' }, h(U.Input, { label: 'What', value: 'Acknowledgement of the claim' }), h('div', null, ${FROM()}))),
    h(U.Textarea, { label: 'Note', rows: 2, value: 'Asked for the commercial invoice for the refused pallets.' }),
    h(U.FileUpload, { label: 'Copy of what you sent', accepts: 'PDF · up to 10 MB' }))))`;

const PHONE_PREP = CHAT(CTX('Reading R-0131', 'The report on this form'),
  [ME('Fill in the form from R-0131'), BOT(`${P('Our truck, backing into a fixed object.')}, h('div', { className: 'prep' }, h('b', null, 'Fills in on New claim'), h('dl', null, h('dt', null, 'Kind'), h('dd', null, 'Our truck'), h('dt', null, 'Where'), h('dd', null, 'Love’s fuel stop, Amarillo TX'), h('dt', null, 'Load'), h('dd', null, '447655', h('small', null, 'From “Груз 447655 в порядке”'))), h('p', { className: 'small muted', style: { margin: 0 } }, 'Open on a computer to fill in: the claims forms are made for a desk.'))`, { meta: 'Read R-0131' })],
  FOOT('Masked · English only · 6 of 60 today', { placeholder: 'Ask about this report…' }), true);
const PHONE_HELD = CHAT(CTX(null, 'C-0013 isn’t read.', HELD('C-0013 is in suit: Co-driver doesn’t read it.')),
  [ME('Where does it stand?'), `h('div', { className: 'bot' }, ${P('I don’t read claims in suit or on hold, so nothing about C-0013 was sent. General questions still work.')})`],
  FOOT('Masked · English only · 7 of 60 today'), true);

// 19–21. Slice 0: search on From Telegram, no Claude -------------------------------------------------------------------------------
const TGHEAD = `h(U.PageHeader, { title: 'From Telegram', description: 'Reports from truck and team groups. Each becomes a claim, joins one, or is marked Not a claim.', actions: h(U.Button, { variant: 'outline', icon: 'settings' }, 'Groups and keywords') })`;
const TGSEARCH = (value, phone) => `h('div', { className: 'stack-sm' }, h(U.Input, { 'aria-label': 'Search what the bot kept', type: 'search', icon: 'search', value: '${esc(value)}', placeholder: 'Words, a truck, load or report number' }), h('p', { className: 'small muted', style: { margin: 0 } }, '${phone ? 'Only messages the bot kept.' : 'Searches every message the bot kept, and Claude’s English, in Waiting, Possible claims and Done. Only messages the bot kept: Telegram doesn’t let bots read a chat’s past messages.'}'))`;
const HIT = (report, where, badge, tone, who, when, text, english, held) => `h('li', { className: 'match' }, h('div', { className: 'top' }, h('b', null, '${esc(report)} · ${esc(where)}'), ${BADGE(tone, badge)}), h('p', null, '${esc(text)}'), ${english ? `h('p', { className: 'small muted', style: { margin: 0 } }, 'English: ${esc(english)}'), ` : ''}h('span', null, '${esc(who)} · ${esc(when)}${held ? ' · in a claim on hold' : ''}'), h('div', null, h(U.Button, { size: 'sm', variant: 'ghost', iconRight: 'chevron-right' }, 'Open ${esc(report)}')))`;
const HITS = [
  HIT('R-0127', 'Truck 318 group', 'In C-0041', 'info', 'Ivan Petrov', 'Dec 12, 6:41 PM', 'Пломба сорвана при выгрузке, получатель отказался от 4 паллет', 'The seal was broken at unloading, the receiver refused 4 pallets'),
  HIT('R-0127', 'Truck 318 group', 'In C-0041', 'info', 'Ivan Petrov', 'Dec 12, 6:44 PM', 'Фото пломбы, она срезана', 'Photo of the seal, it is cut (a photo’s caption)'),
  HIT('R-0119', 'Truck 204 group', 'Not a claim', 'neutral', 'Jo Kim', 'Dec 3, 2:10 PM', 'new seal put on after the scale', null),
  HIT('R-0098', 'Truck 207 group', 'In C-0013', 'warning', 'Jo Kim', 'Nov 21, 9:02 AM', 'seal ok, trailer hit on the left side', null, true)];
const TGLIST = `h('ul', { className: 'stack-sm', style: { listStyle: 'none', margin: 0, padding: 0 } }, ${HITS.join(', ')})`;
const TGFOUND = shell('inbox', crumbs('Insurance', 'From Telegram'), `${TGHEAD},
  h('div', { className: 'stack', style: { maxWidth: 880 } }, ${TGSEARCH('seal')},
    h('div', { className: 'row', style: { justifyContent: 'space-between', alignItems: 'center' } }, h('b', null, '4 messages in 3 reports match “seal”'), h('span', { className: 'small muted' }, 'Newest first')),
    ${TGLIST},
    h('p', { className: 'small muted', style: { margin: 0 } }, 'Up to 50 show; past 50, More shows the next 50. Your search isn’t kept or logged. Nothing is sent to Claude or anyone else.')),
  ${NOTE('Who and how', 'Every claims role, the GM included: this is ordinary search on a page they already see. At least 3 characters, or any number. Words match in any case and with Ё or Е; a number matches a truck, load or report number anywhere in the text. Reports on hold show here too: it is the workspace’s own page, and nothing leaves it.')}`);
const TGNONE = shell('inbox', crumbs('Insurance', 'From Telegram'), `${TGHEAD},
  h('div', { className: 'stack', style: { maxWidth: 880 } }, ${TGSEARCH('seal 4471')},
    h(U.EmptyState, { compact: true, icon: 'search', title: 'Nothing the bot kept matches “seal 4471”', description: 'Try fewer words, or only the number. Telegram doesn’t let bots read a chat’s past messages, so anything not kept can’t be found.', action: h(U.Button, { variant: 'outline' }, 'Clear the search') }),
    h('div', { className: 'stack-sm' }, ${TGSEARCH('se')}, h('p', { className: 'small', style: { margin: 0 } }, 'Type at least 3 characters, or a number.'))),
  ${NOTE('Two states', 'No match: an empty state with Clear the search. Too short: the line under the box asks for 3 characters or a number, and nothing is searched.')}`);
const TGPHONE = `h('div', { className: 'stack', style: { padding: 16 } }, h('h2', { style: { margin: 0 } }, 'From Telegram'), ${TGSEARCH('seal', true)}, h('b', { className: 'small' }, '4 messages in 3 reports'), h('ul', { className: 'stack-sm', style: { listStyle: 'none', margin: 0, padding: 0 } }, ${HITS.slice(0, 3).join(', ')}))`;

module.exports = [
  page('CdClaimsTgSearchScreen', 1440, 1100, 'Slice 0 · From Telegram with a search, no Claude: every claims role, the GM included; newest first, 50 at a time; nothing kept or sent', TGFOUND),
  page('CdClaimsTgSearchNoneScreen', 1440, 760, 'Slice 0 · No match, and a search too short to run', TGNONE),
  page('CdClaimsTgSearchPhoneScreen', 390, 1000, 'Slice 0 · From Telegram’s search on a phone', TGPHONE),
  page('CdClaimsAskScreen', 1440, 1000, 'Opened on a claim: what it reads (names as placeholders, amounts as numbers), suggestions, and Ask or Search From Telegram', ASK),
  page('CdClaimsStandScreen', 1440, 1100, 'Where does it stand?: the deadlines, what to do this week in order, what blocks filing, and buttons that prepare the next step', STAND),
  page('CdClaimsSearchScreen', 1440, 1000, 'Search From Telegram: the workspace searches what the bot kept, Claude reads only the matches and links each to its report', SEARCH),
  page('CdClaimsStartScreen', 1440, 1000, 'New claim from a From Telegram report (Start a claim, as now): Co-driver says what it will fill in and where each value comes from; one button fills the form', START),
  page('CdClaimsFormScreen', 1440, 1250, 'The form after Fill in the form: each field marked From Co-driver or as now, the load number with the words it came from; nothing saved until Create claim', FORM),
  page('CdClaimsSavedScreen', 1440, 700, 'After Create claim: the timeline says what Co-driver filled in and who checked it', SAVED),
  page('CdClaimsFillScreen', 1440, 1000, 'Fill in details: a card with the changes and Open Edit details, then the form with each change marked and what it was; other actions wait', FILL),
  page('CdClaimsDraftScreen', 1440, 1150, 'Later, only if used · a letter drafted in English with names put back and a check against admitting fault: Copy, and Add correspondence filled in as Sent', DRAFT),
  page('CdClaimsCorrespondenceScreen', 900, 760, 'Later, only if used · Add correspondence filled in from a draft, marked Sent; the manager attaches what they sent', CORR),
  page('CdClaimsHeldScreen', 1440, 1000, 'In suit or on hold: Co-driver reads nothing about the claim, general questions still work; and what it never prepares', HELDSCR),
  page('CdClaimsPlanScreen', 1440, 1050, 'Later, only if used · Your plan for today on Claims: due, missing and waiting, in order, each linked; written on request, not kept', PLAN),
  page('CdClaimsPatternsScreen', 1440, 1000, 'Later, only if used · Any patterns? on the loss run by kind, broker, month and place, never drivers or trucks; real claims linked back', PATTERNS),
  page('CdClaimsWhatReadScreen', 1440, 980, 'What Claude read on a claim: labelled values, names as placeholders, amounts as numbers, never files', WHAT),
  { name: 'CdClaimsSettingsScreen', group: G, width: 1366, height: 2150, subtitle: 'Settings › Claude: Co-driver for claims in the Claims group, with its own switch and limits (400 a month, 60 a person a day)', body: SETTINGS, style: settings.style, pre: settings.pre },
  page('CdClaimsStatesScreen', 1440, 1300, 'Claims states: claim changed, already in a claim, can’t prepare that, in suit, put on hold during a conversation, no matches, the claims limits, not connected, another claim, full, nothing to fill in from, another kind, not English', STATES),
  page('CdClaimsPhoneScreen', 390, 900, 'On a phone the chat opens full screen: where the claim stands', PHONE),
  page('CdClaimsPhoneSearchScreen', 390, 900, 'On a phone: Search From Telegram', PHONE_SEARCH),
  page('CdClaimsPhonePreparedScreen', 390, 900, 'On a phone: a prepared card says to open it on a computer, with no button', PHONE_PREP),
  page('CdClaimsPhoneHeldScreen', 390, 700, 'On a phone: a claim in suit isn’t read', PHONE_HELD),
];
