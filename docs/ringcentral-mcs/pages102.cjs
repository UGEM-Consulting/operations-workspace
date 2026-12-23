// Section 91 (drawn Dec 22, 2026, for approval; rules sheet docs/workflow/sheets/section-91-ringcentral-changes.md):
// RingCentral changes from IT's checklists. The user asked: "choose number based on type of user, state, city, area code.
// Also, add/remove to sms, enable outbound/inbound call recordings." RingCentral's public API allows assigning a number from
// the account's inventory and per-user automatic recording (Advanced or Ultra); SMS follows the 10DLC campaign, changed in
// the Admin Portal only, so SMS is shown and guided, not switched. Built from the section 85 and 89 screens. Fictional
// people, example.test addresses and 555-01xx numbers only.
const p80 = require('./pages80.cjs');
const p89 = require('./pages89.cjs');
const find = (list, name) => { const p = list.find(x => x.name === name); if (!p) throw new Error('No screen ' + name); return p; };
const base = find(p80, 'GoogleCheckedSetupScreen');
const setBase = find(p89, 'SettingsGoogleMainScreen');
const G = 'RingCentral changes';
const EXTRA = '.dlgbg{min-height:100%;display:grid;place-items:start center;padding:var(--space-8) var(--space-6);background:var(--muted)}'
  + '.dlgover{position:fixed;inset:0;z-index:50;display:grid;place-items:center;padding:var(--space-6);background:rgb(0 0 0 / .45);overflow:auto}'
  + '.rcsays{display:flex;flex-wrap:wrap;align-items:center;gap:var(--space-2);margin-top:var(--space-2);padding:var(--space-2) var(--space-3);border-radius:var(--radius-sm);background:var(--muted);font:400 12px/18px var(--font-sans)}'
  + '.rcsays .uo-icon{width:14px;height:14px}'
  + '.rcstatus{margin:0;font:500 13px/20px var(--font-sans);color:var(--foreground)}'
  + '.opts{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:var(--space-4)}'
  + '.opt{display:grid;gap:var(--space-3);align-content:start;padding:var(--space-5);border:1px solid var(--border);border-radius:var(--radius-lg);background:var(--card)}.opt.rec{border-color:var(--primary);box-shadow:inset 3px 0 0 var(--primary)}'
  + '.opt h2{margin:0;font:600 16px/24px var(--font-sans)}.opt .row{display:flex;flex-wrap:wrap;gap:var(--space-2);align-items:center}.opt dl{margin:0;display:grid;grid-template-columns:112px minmax(0,1fr);gap:var(--space-2) var(--space-3);font:400 13px/20px var(--font-sans)}.opt dt{color:var(--muted-foreground)}.opt dd{margin:0}'
  + '.rcscopes{list-style:none;margin:0;padding:0;display:grid;gap:var(--space-2)}.rcscopes li{display:grid;grid-template-columns:20px minmax(0,1fr);gap:var(--space-2);font:400 13px/20px var(--font-sans)}.rcscopes .uo-icon{width:16px;height:16px;margin-top:2px}.rcscopes .ok{color:var(--success)}.rcscopes .no{color:var(--danger)}.rcscopes .wa{color:var(--warning)}.rcscopes span{color:var(--muted-foreground)}'
  + '.rccards{list-style:none;margin:0;padding:0;display:grid;gap:var(--space-3)}.rccards>li{display:grid;gap:var(--space-2);padding:var(--space-4);border:1px solid var(--border);border-radius:var(--radius-lg);background:var(--card)}.rccards .hd{display:flex;justify-content:space-between;align-items:flex-start;gap:var(--space-2)}.rccards b{font:600 14px/20px var(--font-sans)}.rccards p{margin:0;font:400 13px/20px var(--font-sans)}'
  + '.states{display:grid;gap:var(--space-6)}.states h3{margin:0 0 var(--space-2);font:600 13px/20px var(--font-sans);color:var(--muted-foreground);text-transform:uppercase;letter-spacing:.02em}'
  + '.small{font-size:13px;line-height:20px}.muted{color:var(--muted-foreground)}.bullets{margin:0;padding-left:var(--space-5);display:grid;gap:var(--space-2)}'
  + '.guide{list-style:none;margin:0;padding:0;border:1px solid var(--border);border-radius:var(--radius-md)}'
  + '.guide>li{display:grid;grid-template-columns:28px minmax(0,1fr);gap:var(--space-3);padding:var(--space-4);border-top:1px solid var(--border)}.guide>li:first-child{border-top:0}'
  + '.guide .n{display:grid;place-items:center;width:28px;height:28px;border-radius:999px;background:var(--muted);font:600 13px/20px var(--font-sans)}'
  + '.guide .here .n{background:var(--primary);color:var(--primary-foreground)}'
  + '.guide .t{display:flex;flex-wrap:wrap;align-items:center;gap:var(--space-2)}.guide .t b{font:600 14px/22px var(--font-sans)}'
  + '.guide .gl{margin:var(--space-1) 0 var(--space-2);font-size:13px;line-height:20px;color:var(--muted-foreground)}'
  + '.how{margin:0;padding-left:var(--space-5);display:grid;gap:var(--space-2);font-size:13px;line-height:20px}.how code,.guide .gl code{font-size:12px;overflow-wrap:anywhere}.how .hw-note{color:var(--muted-foreground)}'
  + '.guide .uo-disclosure summary{padding-left:0;padding-right:0}.guide .uo-disclosure__body{padding-left:0;padding-right:0}'
  + '.intro{margin:0;font-size:13px;line-height:20px;color:var(--muted-foreground)}'
  + '.phone-dlg .uo-overlay{padding:0}.phone-dlg .uo-dialog{max-width:none;width:100%;border-radius:0;border:0}.phone-dlg .dlgbg{padding:0}'
  + '.pcards{display:grid;gap:var(--space-3)}'
  + '.grid4f{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:var(--space-3)}.grid2f{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:var(--space-3)}.picks4{grid-template-columns:repeat(4,minmax(0,1fr))}.picks4 legend{grid-column:1/-1}.picks4 .pick{grid-template-columns:20px minmax(0,1fr);row-gap:0;padding:var(--space-2) var(--space-3)}.picks4 .pick .muted{grid-column:2}.picks4 .pn{white-space:nowrap}.setbar{display:flex;flex-wrap:wrap;gap:var(--space-2);align-items:center}.picks{margin:0;padding:0;border:0;display:grid;gap:var(--space-2)}.picks legend{margin-bottom:var(--space-2)}.pick{display:grid;grid-template-columns:20px minmax(0,1fr) auto;gap:var(--space-3);align-items:center;padding:var(--space-3) var(--space-4);border:1px solid var(--border);border-radius:var(--radius-md);cursor:pointer}.pick.on{border-color:var(--primary);box-shadow:inset 3px 0 0 var(--primary)}.pn{font:600 14px/20px var(--font-sans)}'
  + '@media (max-width:1023px){.opts{grid-template-columns:minmax(0,1fr)}.grid4f,.picks4{grid-template-columns:repeat(2,minmax(0,1fr))}}'
  + '@media (max-width:639px){.grid4f,.grid2f{grid-template-columns:minmax(0,1fr)}.pick{grid-template-columns:20px minmax(0,1fr)}.pick .muted{grid-column:2}}'
  + '@media (max-width:639px){.guide>li{grid-template-columns:24px minmax(0,1fr);gap:var(--space-2);padding:var(--space-3)}.guide .n{width:24px;height:24px}.how{padding-left:var(--space-4)}.opt dl{grid-template-columns:minmax(0,1fr)}}';
const page = (name, width, height, subtitle, body) => ({ name, group: G, width, height, subtitle, body, style: base.style + EXTRA, pre: base.pre });
const setPage = (name, width, height, subtitle, body) => ({ name, group: G, width, height, subtitle, body, style: setBase.style + EXTRA, pre: setBase.pre });
const esc = text => text.replace(/'/g, '’');
const T = text => `'${esc(text)}'`;
// Light markup for the how-to lines: `code` and **bold**.
const rich = text => esc(text).split(/(`[^`]+`|\*\*[^*]+\*\*)/).filter(Boolean).map(part =>
  part.startsWith('`') ? `h('code', null, '${part.slice(1, -1)}')` : part.startsWith('**') ? `h('b', null, '${part.slice(2, -2)}')` : `'${part}'`).join(', ');
const crumbs = (...labels) => `[${labels.map(label => `{ label: '${esc(label)}' }`).join(', ')}]`;
const shell = (active, crumb, body) => `h(Shell, { active: '${active}', sections: ADM_NAV, user: BEKA, crumbs: ${crumb} },
  ${body})`;
const BADGE = (tone, label, dot = true) => `h(U.Badge, { tone: '${tone}'${dot ? ', dot: true' : ''} }, ${T(label)})`;
const BTN = (label, variant = 'outline', icon, extra = '') => `h(U.Button, { size: 'sm', variant: '${variant}'${icon ? `, icon: '${icon}'` : ''}${extra} }, ${T(label)})`;
const NOTE = (title, text) => `h('div', { className: 'stack-sm' }, h('h3', null, ${T(title)}), h('p', { className: 'small muted' }, ${T(text)}))`;
const SW = (label, description, checked, extra = '') => `h(U.Switch, { label: ${T(label)}, description: ${T(description)}, checked: ${checked}${extra} })`;
const SAYS = (tone, label, rest) => `h(U.Badge, { tone: '${tone}' }, h(U.Icon, { name: 'phone' }), ${T(' ' + label)}), h('span', { className: 'muted' }, ${T(rest || '')})`;
const SCOPE = (state, text, rest) => `h('li', null, h(U.Icon, { name: '${state === 'ok' ? 'circle-check' : state === 'no' ? 'circle-x' : state === 'todo' ? 'circle-dashed' : 'triangle-alert'}', className: '${state}', 'aria-label': '${state === 'ok' ? 'Passed' : state === 'no' ? 'Failed' : state === 'todo' ? 'Not yet' : 'Warning'}' }), h('div', null, h('b', null, ${T(text)}), h('br'), h('span', null, ${T(rest)})))`;
const withDialog = (body, dialog) => { if (!/\)\s*$/.test(body)) throw new Error('No closing'); return body.replace(/\)\s*$/, `,
  h('div', { className: 'dlgover' }, ${dialog}))`); };
const CODE = `h(U.CodeInput, { label: 'Your authenticator code', length: 6 })`;

// ── Shared pieces for section 91 (revised after its design review, docs/reviews/section-91-ringcentral-changes-design.md) ──
const PAGES = [['overview', 'Overview'], ['signin', 'Sign-in'], ['it', 'IT work'], ['help', 'Help requests'], ['claude', 'Claude'], ['google', 'Google Workspace'], ['ringcentral', 'RingCentral']];
const SIDE = `h('div', { className: 'side' },
    h(U.Input, { 'aria-label': 'Search settings', icon: 'search', size: 'sm', placeholder: 'Search settings', value: '' }),
    h(U.Card, { flush: true }, h('nav', { className: 'listnav', 'aria-label': 'Settings' }, ${PAGES.map(([key, label]) => `h('a', { key: '${key}', href: '#', className: 'listnav__item${key === 'ringcentral' ? ' is-active' : ''}'${key === 'ringcentral' ? ", 'aria-current': 'page'" : ''} }, h('span', null, ${T(label)}))`).join(', ')})))`;
const LAYOUT = (title, description, content) => shell('settings', crumbs('Admin', 'Settings', 'RingCentral'), `h(U.PageHeader, { title: 'Settings', description: 'Workspace-wide settings. Administrators only.' }),
  h('div', { className: 'listsgrid' }, ${SIDE},
    h('div', { className: 'col' }, h('div', null, h('h2', { style: { margin: 0, font: '600 20px/28px var(--font-sans)' } }, ${T(title)}), h('p', { className: 'foot', style: { marginTop: '4px' } }, ${T(description)})), ${content}))`);
const DANGER = (description, rows) => `h('section', { className: 'dz', 'aria-label': 'Danger zone' }, h('div', { className: 'dz__head' }, h('h2', null, 'Danger zone'), h('p', null, ${T(description)})),
      ${rows.map(([title, text, state, button, disabled]) => `h('div', { className: 'dz__row' }, h('div', { className: 'dz__text' }, h('b', null, ${T(title)}), ' ', ${state}, h('p', null, ${T(text)})), ${BTN(button, 'destructive', null, disabled ? ', disabled: true' : '')})`).join(',\n      ')})`;
const STATUS = { C: ['success', 'Completed'], I: ['info', 'In progress'], P: ['neutral', 'Not started'] };
const TASK = (title, text, status, says, extra, acts) => `h('li', null, h('div', { className: 'top' }, h('b', null, ${T(title)}), ${BADGE(...STATUS[status])}), h('p', null, ${T(text)})${says ? `, h('div', { className: 'rcsays' }, ${says})` : ''}${extra ? `, ${extra}` : ''},
    h('div', { className: 'acts' }, ${acts || BTN('Update')}))`;
const HEADER = (name, badge, meta, status) => `h(U.PageHeader, { title: ${T(name)}, badge: ${badge}, meta: [${meta.map(T).join(', ')}], actions: [h(U.Button, { key: 'c', variant: 'outline', icon: 'refresh-cw' }, 'Check Google and RingCentral now'), h(U.Button, { key: 'r', variant: 'ghost' }, 'Refresh')] }),
  h('p', { className: 'rcstatus', role: 'status' }, ${T(status)})`;
// SMS how-to is IT's own checked guide for the step (section 76), not fixed text here.
const GUIDE = (title, line) => `h(U.Disclosure, { title: ${T(`IT guide: ${title}`)}, summary: 'Checked by IT' }, h('p', { className: 'small', style: { margin: 0 } }, ${T(line)}))`;
const ACTIVITY = (items) => `h(U.Card, { title: 'Activity' }, h(U.Timeline, { items: [${items.map(([t, b, time]) => `{ title: ${T(t)}, body: ${T(b)}, time: ${T(time)} }`).join(', ')}] }))`;
const ACCOUNTS = (rows) => `h(U.Card, { title: 'Accounts' }, h(U.DescriptionList, { layout: 'rows', items: [${rows.map(([l, v]) => `{ label: ${T(l)}, value: ${T(v)} }`).join(', ')}] }))`;
const RS = (title, desc, progress, items) => `h(U.Card, { title: ${T(title)}, description: ${T(desc)}, flush: true, actions: h('div', { style: { width: 176 } }, h(U.Progress, { label: 'Progress', value: ${progress[0]}, max: ${progress[1]} })) }, h('ul', { className: 'gtask' }, ${items.join(',\n        ')}))`;
const CARD_DESC = 'Buttons change RingCentral only when you press them, and each press is listed in Activity. You still mark each step Completed with Update.';
const OUTLINE = (label, extra = '') => `h(U.Button, { size: 'sm', variant: 'outline'${extra} }, ${T(label)})`;

// ── 0. What RingCentral allows: the design page ────────────────────────────────────────────────────────────────────────
const CAN = (what, yes, how) => `{ w: ${T(what)}, y: ${yes === true ? BADGE('success', 'From the workspace') : yes === 'read' ? BADGE('info', 'Shown, done by hand') : BADGE('neutral', 'Admin Portal only')}, h: ${T(how)} }`;
const OPTIONS = shell('settings', crumbs('Design', 'Section 91', 'What RingCentral allows'), `h(U.PageHeader, { title: 'RingCentral changes: what the workspace can do', description: 'A design page, not one to build. Checked against RingCentral’s public API on Dec 22, 2026. Calls marked Limited are tried on staging in slice 1, before slices 2 to 4 are chosen.' }),
  h(U.Card, { flush: true }, h(U.Table, { caption: 'What can be done from the workspace', columns: [{ key: 'w', label: 'Task' }, { key: 'y', label: 'Where' }, { key: 'h', label: 'How' }], rows: [
        ${CAN('Choose a new number by state and area code, and buy it', true, 'For someone with no number yet, as RingCentral’s own Select Number window, New Numbers: a state, then an area code with its city (“312 - Chicago”), then a set of 20, 60 or 100 numbers, with Change set. Needs RingCentral’s NumberLookup permission, which RingCentral grants on request; if it says no, this stays in the Admin Portal.')},
        ${CAN('Number Inventory, or change a number someone already has', false, 'Not offered: the user wants new numbers only. A number can’t be taken off a user again, so changing one stays in the Admin Portal.')},
    ${CAN('Add to or remove from SMS', 'read', 'SMS follows the number’s place in the approved 10DLC campaign, changed in the Admin Portal by a Super Admin. The workspace shows whether it can text; IT’s own guide shows the clicks.')},
    ${CAN('Record inbound and outbound calls', true, 'Automatic recording for one person, both directions, on the Advanced or Ultra plan, and only while the account tells callers they are recorded.')},
    ${CAN('Account-wide recording settings, on-demand recording', false, 'Read to check the announcement; never changed by the workspace.')}] })),
  h(U.Alert, { tone: 'warning', title: 'A second credential, with more rights' }, 'Changes use their own app and integration user, both named “UGEM Workspace Change”, with a role that can buy and give out numbers and set recording, and nothing else. A leak could buy numbers on the account’s bill (at most 5 a day per account), give them out or change who is recorded; it can’t create or delete users, release numbers, read calls or change passwords. The read credential stays view-only.')`);

// ── 1. Settings › RingCentral › Changes ───────────────────────────────────────────────────────────────────────────────
const CHANGES_CARD = (state) => `h(U.Card, { title: 'Changes', description: 'Buttons on IT’s checklists: Choose a number, and Turn on or off recording in RingCentral. They use their own credential, “UGEM Workspace Change”. SMS stays in the Admin Portal.', actions: ${state === 'none' ? BTN('Test changes', 'outline', 'refresh-cw', ', disabled: true') : BTN('Test changes', 'outline', 'refresh-cw')} },
      ${state === 'none'
        ? `h('ol', { className: 'bullets small' }, h('li', null, 'A Super Admin adds a user “UGEM Workspace Change” with the role “Workspace change”: view users, edit company phone numbers, call recording. Never an administrator role. Ask RingCentral to allow buying numbers (NumberLookup) for the app.'), h('li', null, 'As yourself, in the developer console, a private server-only app “UGEM Workspace Change” with JWT auth, Read Accounts and Edit Accounts.'), h('li', null, 'Signed in as “UGEM Workspace Change”, a JWT for that app only, with an expiry date.'), h('li', null, 'Put them in the server’s settings (RINGCENTRAL_CHANGE_CLIENT_ID, _SECRET and _JWT), then run Test changes here.')), h('p', { className: 'small muted', style: { margin: 0 } }, 'The server has no change credential yet, so Test changes can’t run.')`
        : `h(U.DescriptionList, { layout: 'rows', items: [
        { label: 'Credential', value: 'In the server’s settings · JWT expires Mar 22, 2027' },
        { label: 'Last test', value: '${state === 'on' ? 'Today 9:00 AM: passed with this credential · plan Advanced · callers told on inbound and outbound calls' : 'Today 9:00 AM: passed with this credential · plan Advanced · callers told on inbound and outbound calls'}' },
        { label: 'May change', value: 'Buy a new number for a person with none (at most 5 a day), and whether a person is recorded' },
        { label: 'Never', value: 'Creating or deleting users, releasing numbers, SMS, account-wide recording settings, calls and recordings' }] })`})`;
const SETTINGS = (state, dialog) => {
  const on = state === 'on';
  const body = LAYOUT('Main company: Changes', on ? 'Main company · read-only checks on · changes on since Dec 22 by Morgan Ellis.' : state === 'none' ? 'Main company · read-only checks on · changes not set up.' : 'Main company · read-only checks on · changes off · last test passed today 9:00 AM.', `${CHANGES_CARD(state)},
    ${DANGER('These change RingCentral. Turning on needs a passed Test changes and your authenticator code; turning off never asks for more than a yes.', [['Changes in RingCentral', on ? 'Choose a number and the recording buttons on IT’s setup and removal checklists. Each press is listed on the checklist.' : state === 'none' ? 'Set up the change credential and pass Test changes first.' : 'Off: no buttons on checklists. The checks still run.', on ? BADGE('success', 'On') : BADGE('neutral', 'Off'), on ? 'Turn off…' : 'Turn on…', state === 'none']])}`);
  return dialog ? withDialog(body, dialog) : body;
};
const EMERGENCY = LAYOUT('RingCentral', 'Main company · changes on · signed in as the emergency administrator.', `h(U.Alert, { tone: 'info', title: 'Emergency administrator' }, 'You can turn the main company’s checks and changes off, nothing else: no Test changes, no buttons on checklists, nothing of MC connections.'),
    h(U.Card, { title: 'Checks' }, h('div', { className: 'switches' }, h(U.Switch, { label: 'Read-only checks', description: 'On. Turning it off empties the stored copy and the marks made on it, and turns the main company’s changes off; it asks first. Off only for you.', checked: true }))),
    h(U.Card, { title: 'Changes', description: 'Buttons on IT’s checklists: Choose a number, and Turn on or off recording in RingCentral.' }, h(U.DescriptionList, { layout: 'rows', items: [{ label: 'Last test', value: 'Today 9:00 AM: passed' }] })),
    ${DANGER('Turning off hides the buttons at once. It never asks for a code.', [['Changes in RingCentral', 'On. Choose a number and the recording buttons on IT’s setup and removal checklists.', BADGE('success', 'On'), 'Turn off…']])}`);
const TEST = `h(U.Dialog, { title: 'Test changes: main company', description: 'Asked RingCentral as “UGEM Workspace Change”, today 9:00 AM. Nothing was changed: the test only read RingCentral.', cancelLabel: 'Close' },
    h('ul', { className: 'rcscopes' },
      ${SCOPE('ok', 'Signed in', 'The change app’s JWT accepted · expires Mar 22, 2027')},
      ${SCOPE('ok', 'Not an administrator', '“UGEM Workspace Change” has the role “Workspace change”, not an administrator role')},
      ${SCOPE('ok', 'Look up new numbers', 'Found new numbers for 312 - Chicago · nothing bought')},
      ${SCOPE('ok', 'RingCentral allows buying numbers', 'NumberLookup is on for the app')},
      ${SCOPE('ok', 'The role allows giving out numbers', 'Edit Company Phone Numbers is on the role. RingCentral can still refuse the first Buy and assign if it hasn’t turned this on for the account.')},
      ${SCOPE('ok', 'Recording is possible', 'Plan Advanced')},
      ${SCOPE('ok', 'Callers are told', 'Inbound greeting on · outbound announcement on')},
      ${SCOPE('wa', 'The role can do more than this', 'It can also edit company info. Remove that in the Admin Portal and test again: changes can’t be turned on until it passes.')}),
    h('p', { className: 'small muted', style: { margin: 0 } }, 'Changes can be turned on once a test passes with nothing extra on the role.'))`;
const TURN_ON = `h(U.Dialog, { title: 'Turn on changes in RingCentral?', description: 'Main company’s account', actions: h(U.Button, { icon: 'lock' }, 'Turn on changes') },
    h('div', { className: 'stack' },
      h('ul', { className: 'bullets small' }, h('li', null, 'IT gets Choose a number, and Turn on and off recording in RingCentral, on setup and removal checklists.'), h('li', null, 'Last test passed today 9:00 AM with this credential.')),
      ${CODE}))`;

// ── 2. The setup: Choose a number, recording, SMS ──────────────────────────────────────────────────────────────────────
const h_note = (t) => `h('p', { className: 'small muted', style: { margin: 0 } }, ${T(t)})`;
const RC_STEP = (s) => s === 'unknown'
  ? TASK('RingCentral', 'Set up a user, number and extension, then record them.', 'I', SAYS('warning', 'RingCentral didn’t answer', 'a buy of (555) 010-0142 for ext. 118 · 9:20 AM · no direct number seen yet'), h_note('Choose a number is off on this checklist until someone checks the Admin Portal: a second buy could pay for two numbers.'), `${OUTLINE('Checked in the Admin Portal')}, ${BTN('Update')}`)
  : s === 'found'
  ? TASK('RingCentral', 'Set up a user, number and extension, then record them.', 'I', SAYS('info', 'Found in RingCentral', 'by the company email, ext. 118, enabled; no direct number yet'), null, `${OUTLINE('Choose a number', ", icon: 'search'")}, ${BTN('Update')}`)
  : TASK('RingCentral', 'Set up a user, number and extension, then record them.', 'I', SAYS('success', 'Bought and assigned in RingCentral', '(555) 010-0142 on ext. 118, enabled · 9:20 AM'));
const SMS_STEP = (s) => TASK('SMS', 'Turn on SMS for the number.', 'P', (s === 'found' || s === 'unknown') ? null : SAYS('neutral', 'Not in the SMS campaign', '(555) 010-0142 · checked 9:20 AM'), (s === 'found' || s === 'unknown') ? null : GUIDE('Add a number to the SMS campaign', 'Admin Portal (Super Admin) › Phone System › Phone Numbers › SMS registration › the approved campaign › Assign numbers. RingCentral can take up to a day. Then Update this step.'));
const REC_STEP = (s) => s === 'recorded'
  ? TASK('Call recording', 'Turn on inbound and outbound recording.', 'I', SAYS('success', 'Calls recorded in RingCentral', 'inbound and outbound · turned on by the workspace 9:24 AM'))
  : TASK('Call recording', 'Turn on inbound and outbound recording.', 'P', SAYS('neutral', 'Calls not recorded in RingCentral', 'checked 9:12 AM'), null, `${OUTLINE('Turn on recording in RingCentral')}, ${BTN('Update')}`);
const SETUP = (s, dialog) => {
  const status = s === 'unknown' ? 'RingCentral didn’t answer 9:20 AM. Check in the Admin Portal whether (555) 010-0142 was bought for ext. 118 before trying again.' : s === 'assigned' ? 'Bought and assigned 9:20 AM: (555) 010-0142 to ext. 118.' : s === 'recorded' ? 'Calls recorded 9:24 AM: inbound and outbound for ext. 118.' : 'Checked 9:12 AM: RingCentral has a user for their company email, with no direct number yet.';
  const acts = [['Setup created', 'Approved by Avery Quinn', 'Dec 21']];
  if (s === 'unknown') acts.unshift(['Buy and assign: no answer from RingCentral', '(555) 010-0142 for ext. 118, by Morgan Ellis · counted as bought', 'Dec 22, 9:20 AM']);
  else if (s !== 'found') acts.unshift(['New number bought and assigned in RingCentral', '(555) 010-0142 for ext. 118, by Morgan Ellis', 'Dec 22, 9:20 AM']);
  if (s === 'recorded') acts.unshift(['Recording turned on in RingCentral', 'Inbound and outbound, by Morgan Ellis', 'Dec 22, 9:24 AM']);
  const body = shell('it', crumbs('IT', 'IT tasks', 'Riley Stone'), `${HEADER('Riley Stone', BADGE('warning', 'Setup due Dec 23'), ['Dispatcher · Northwind Freight · Green team'], status)},
  h('div', { className: 'two' },
    ${RS('Setup checklist', CARD_DESC, [1, 6], [
      TASK('Google Workspace', 'Create riley.stone@example.test and record it.', 'C', SAYS('success', 'Confirmed in Google', 'active · checked 9:12 AM')),
      RC_STEP(s), SMS_STEP(s), REC_STEP(s),
      TASK('Approved business software', 'Load board seats and approved apps.', 'P'),
      TASK('Equipment (optional)', 'Laptop and headset, or Not needed.', 'P')])},
    h('div', { className: 'stack' },
      ${ACCOUNTS([['Company email', 'riley.stone@example.test'], ['RingCentral number', (s === 'found' || s === 'unknown') ? 'Not recorded yet' : '(555) 010-0142 · ext. 118'], ['In RingCentral', (s === 'found' || s === 'unknown') ? 'Ext. 118 · enabled · no direct number' : `Enabled · not in the SMS campaign · ${s === 'recorded' ? 'calls recorded' : 'calls not recorded'}`]])},
      ${ACTIVITY(acts)}))`);
  return dialog ? withDialog(body, dialog) : body;
};
// The picker: RingCentral's New Numbers, as its own Select Number window: State, then Area code (each "312 - Chicago"), then a set of
// numbers (Show 20, 60 or 100; Change set). The user, Dec 23: "no need for number inventory"; 708 numbers show under 312 when few 312 are free.
const NUM = (num, area, checked) => `h('label', { className: 'pick${checked ? ' on' : ''}' }, h('input', { type: 'radio', name: 'num', defaultChecked: ${checked} }), h('span', { className: 'pn' }, ${T(num)}), h('span', { className: 'muted small' }, ${T(area)}))`;
const SET = (taken) => Array.from({ length: 20 }, (_, i) => i).filter((i) => !(taken && i === 2)).map((i) => NUM(`(555) 010-01${String(40 + i).padStart(2, '0')}`, i < 5 ? '312' : '708', !taken && i === 2)).join(', ');
const PICKER = (mode) => {
  const empty = mode === 'empty', taken = mode === 'taken', start = mode === 'start';
  const state = `h(U.Select, { label: 'State', value: '${start ? '' : empty ? 'tx' : 'il'}', width: 'full', options: [${start ? "{ value: '', label: 'Choose a state' }, " : ''}{ value: 'il', label: 'Illinois' }, { value: 'tx', label: 'Texas' }] })`;
  const area = start
    ? `h(U.Select, { label: 'Area code', value: '', width: 'full', disabled: true, hint: 'Choose a state first', options: [{ value: '', label: 'Choose a state first' }] })`
    : `h(U.Combobox, { label: 'Area code', value: '${empty ? '512au' : '312ch'}', hint: 'Type a city or an area code', options: [${empty
      ? "{ value: '512au', label: '512 - Austin' }, { value: '737au', label: '737 - Austin' }, { value: '214da', label: '214 - Dallas' }"
      : "{ value: '224al', label: '224 - Algonquin' }, { value: '630au', label: '630 - Aurora' }, { value: '312ch', label: '312 - Chicago' }, { value: '773ch', label: '773 - Chicago' }, { value: '847ev', label: '847 - Evanston' }"}] })`;
  const count = taken ? "'19 new numbers: 4 in 312 - Chicago, 15 in a nearby area code (708) · read again 9:21 AM'" : "'20 new numbers: 5 in 312 - Chicago, 15 in a nearby area code (708)'";
  const shown = `h('div', { className: 'setbar' }, h('span', { className: 'small muted' }, 'Show'), h(U.Button, { size: 'sm', variant: 'secondary', 'aria-pressed': true }, '20'), h(U.Button, { size: 'sm', variant: 'ghost', 'aria-pressed': false }, '60'), h(U.Button, { size: 'sm', variant: 'ghost', 'aria-pressed': false }, '100'), ${OUTLINE('Change set', ", icon: 'refresh-cw'")})`;
  const list = start
    ? `h('p', { className: 'small muted', style: { margin: 0, padding: '16px', border: '1px dashed var(--border)', borderRadius: 'var(--radius-md)', textAlign: 'center' } }, 'Choose a state and an area code to see RingCentral’s new numbers.')`
    : empty
      ? `h(U.Alert, { tone: 'info', title: 'No new numbers for 512 - Austin right now' }, 'RingCentral has none free in this area code. Pick another area code, or try again later.')`
      : `h('p', { className: 'small', role: 'status', style: { margin: 0 } }, ${count}),
      ${shown},
      h('p', { className: 'small muted', style: { margin: 0 } }, 'Few 312 numbers are free, so RingCentral also offers numbers from nearby area codes, such as 708.'),
      h('fieldset', { className: 'picks picks4' }, h('legend', { className: 'small muted' }, 'New numbers'), ${SET(taken)})`;
  const button = empty || taken || start ? "'Buy and assign'" : "'Buy and assign (555) 010-0142 to Riley Stone'";
  return `h(U.Dialog, { title: 'Choose a new number for Riley Stone', size: 'lg', description: 'RingCentral’s new numbers for the main company’s account, read 9:19 AM', actions: h(U.Button, { disabled: ${empty || taken || start} }, ${button}) },
    h('div', { className: 'stack' },${taken ? `
      h('div', { role: 'alert' }, h(U.Alert, { tone: 'danger', title: 'Not bought' }, '(555) 010-0142 was just taken by someone else in RingCentral. Pick another. Nothing was bought, and nothing changed for Riley Stone.')),` : ''}
      h('div', { className: 'grid2f' }, ${state}, ${area}),
      ${list},
      h('p', { className: 'small muted', style: { margin: 0 } }, 'Buying adds the number to the main company’s RingCentral account, and it may add to the bill, as buying it in the Admin Portal does. 1 of 5 bought today in this account. Ext. 118 (riley.stone@example.test) gets it as its direct number, and it is recorded on this step, which stays In progress until you complete it. The workspace can’t take the number off them or release it; only the Admin Portal can.')))`;
};
const NOTICE = (ok) => ok
  ? `h(U.Alert, { tone: 'success', title: 'Callers are told' }, 'Callers hear an announcement on inbound and outbound calls · read 9:23 AM.')`
  : `h('div', { role: 'alert' }, h(U.Alert, { tone: 'danger', title: 'Not turned on' }, 'Callers aren’t told calls are recorded: the outbound announcement and tones are off for the account. Turn on the announcement for inbound and outbound calls in the Admin Portal first. Nothing was changed.'))`;
const RECORDING = (kind) => kind === 'off'
  ? `h(U.Dialog, { title: 'Turn off recording in RingCentral for Casey Hart?', description: 'Ext. 231 · (555) 010-0177', actions: h(U.Button, { variant: 'destructive' }, 'Turn off recording in RingCentral') },
    h('div', { className: 'stack' }, h('p', { className: 'small', style: { margin: 0 } }, 'Inbound and outbound calls stop being recorded. Earlier recordings stay in RingCentral; the workspace never reads them. The removal’s two recording ticks are set when RingCentral confirms.')))`
  : `h(U.Dialog, { title: 'Turn on recording in RingCentral for Riley Stone?', description: 'Ext. 118 · (555) 010-0142', actions: h(U.Button, { disabled: ${kind === 'nonotice'} }, 'Turn on recording in RingCentral') },
    h('div', { className: 'stack' },
      h('p', { className: 'small', style: { margin: 0 } }, 'Inbound and outbound calls are recorded automatically, as the company rule says.'),
      ${NOTICE(kind !== 'nonotice')}))`;

// ── 3. Removal: Turn off recording, SMS by hand ────────────────────────────────────────────────────────────────────────
const REMOVAL = (done, dialog) => {
  const body = shell('it', crumbs('IT', 'IT tasks', 'Casey Hart'), `${HEADER('Casey Hart', BADGE('danger', 'Removal due today'), ['Last day Dec 22, 2026', 'Marked as leaving by Avery Quinn'], done ? 'Turned off 9:30 AM: recording for ext. 231, inbound and outbound.' : 'Checked 9:12 AM: RingCentral says ext. 231 is enabled and its calls are recorded.')},
  h('div', { className: 'two' },
    ${RS('Removal checklist', 'The manager chose Archive for the email.', [2, 5], [
      TASK('Google Workspace', 'Archive casey.hart@example.test.', 'C', SAYS('success', 'Archived in Google', 'checked 9:12 AM')),
      TASK('RingCentral', 'Disable the user, with SMS and call recording (inbound and outbound) turned off. Don’t delete it: the number stays with the disabled user.', 'I',
        done ? `${SAYS('warning', 'Enabled in RingCentral', 'ext. 231 · in the SMS campaign · checked 9:30 AM')}, h(U.Badge, { tone: 'success' }, 'Calls not recorded in RingCentral'), h('span', { className: 'muted' }, 'inbound and outbound · turned off by the workspace 9:30 AM')` : SAYS('warning', 'Enabled in RingCentral', 'ext. 231 · calls recorded · in the SMS campaign · checked 9:12 AM'),
        `${GUIDE('Take a number out of the SMS campaign', 'Admin Portal (Super Admin) › Phone System › Phone Numbers › SMS registration › the campaign › Assigned numbers › untick the number. Then Update this step.')}${done ? `, h('p', { className: 'small muted', style: { margin: 0 } }, 'Ticked by the workspace: Inbound recording off, Outbound recording off. Still to tick in Update: User disabled, SMS off.')` : ''}`,
        done ? BTN('Update') : `${OUTLINE('Turn off recording in RingCentral')}, ${BTN('Update')}`),
      TASK('Business software', 'End their seats and app access.', 'P'),
      TASK('Shared passwords', 'Change shared passwords they knew.', 'P')])},
    h('div', { className: 'stack' },
      ${ACCOUNTS([['Company email', 'casey.hart@example.test'], ['RingCentral number', '(555) 010-0177 · ext. 231'], ['In RingCentral', `Enabled · in the SMS campaign · ${done ? 'calls not recorded' : 'calls recorded'}`]])},
      ${NOTE('Still by hand', 'Disable the user in the Admin Portal; the workspace only turns recording off. SMS is taken out of the campaign in the Admin Portal: see the IT guide on the step.')}))`);
  return dialog ? withDialog(body, dialog) : body;
};

// ── 4. The lines, and refusals ─────────────────────────────────────────────────────────────────────────────────────────
const LINE = (title, says, text) => `h('div', null, h('h3', null, ${T(title)}), h('div', { className: 'rcsays' }, ${says}), h('p', { className: 'small muted', style: { margin: '6px 0 0' } }, ${T(text)}))`;
const STATES = shell('it', crumbs('Design', 'Section 91', 'Lines'), `h(U.PageHeader, { title: 'Numbers, SMS and recording: what the steps show', meta: ['A design page'] }),
  h('div', { className: 'two' },
    h(U.Card, { title: 'RingCentral step' }, h('div', { className: 'states' },
      ${LINE('No user for the company email yet', SAYS('neutral', 'Not in RingCentral yet', 'no user with riley.stone@example.test · checked 9:12 AM'), 'No Choose a number: the user is added in the Admin Portal first.')},
      ${LINE('A user with no number', SAYS('info', 'Found in RingCentral', 'ext. 118, enabled; no direct number yet'), 'Choose a number shows, outline, beside Update.')},
      ${LINE('A user who already has a number (a restore, too)', SAYS('info', 'Found in RingCentral', '(555) 010-0152 on ext. 118; not recorded here'), 'Use these (section 85), never Choose a number: changing a number stays in the Admin Portal.')},
      ${LINE('Changes off', SAYS('info', 'Found in RingCentral', 'ext. 118, enabled; no direct number yet'), 'As section 85: no buttons.')})),
    h(U.Card, { title: 'SMS (read, never switched)' }, h('div', { className: 'states' },
      ${LINE('In the campaign', SAYS('success', 'In the SMS campaign', '(555) 010-0142 · checked 9:12 AM'), 'The number has RingCentral’s SMS feature and its campaign is confirmed.')},
      ${LINE('Not in the campaign', SAYS('neutral', 'Not in the SMS campaign', '(555) 010-0142 · checked 9:12 AM'), 'With the IT guide on the step.')},
      ${LINE('Completed, but not in the campaign', SAYS('danger', 'Completed here, not in the SMS campaign', 'RingCentral can take up to a day · checked 9:30 AM'), 'Red, as section 85’s DIFFERS lines, through stepVerdict().')})),
    h(U.Card, { title: 'Recording' }, h('div', { className: 'states' },
      ${LINE('After a press', SAYS('success', 'Calls recorded in RingCentral', 'inbound and outbound · turned on by the workspace 9:24 AM'), 'What the workspace set, with when.')},
      ${LINE('From the read', SAYS('success', 'Calls recorded in RingCentral', 'checked 9:12 AM'), 'No direction claimed unless RingCentral gives one (to verify).')},
      ${LINE('Not recorded', SAYS('neutral', 'Calls not recorded in RingCentral', 'checked 9:12 AM'), 'On a setup, Turn on recording in RingCentral beside it.')},
      ${LINE('Callers not told', SAYS('warning', 'Calls not recorded in RingCentral', 'callers aren’t told calls are recorded: outbound announcement off'), 'The button shows; pressing it is refused until the Admin Portal setting is on.')},
      ${LINE('On the Core plan', SAYS('neutral', 'Checked by hand', 'automatic recording needs the Advanced or Ultra plan; this account is on Core'), 'No button.')})),
    h(U.Card, { title: 'On Overview, under Needs you', flush: true }, h('ul', { className: 'need' }, h('li', null, h(U.Icon, { name: 'circle-alert', className: 'd' }), h('div', null, h('b', null, 'RingCentral refused the workspace’s change sign-in'), h('span', null, 'Choose a number and the recording buttons are hidden until an administrator runs Test changes in Settings › RingCentral. The checks still run.')), ${OUTLINE('Open RingCentral settings')}))))`);
const REF = (when, words) => `{ w: ${T(when)}, s: ${T(words)} }`;
const REFUSALS = shell('it', crumbs('Design', 'Section 91', 'Refusals'), `h(U.PageHeader, { title: 'RingCentral changes: what is refused, in words', meta: ['A design page: never a code. Every refusal comes before RingCentral is asked to change anything.'] }),
  h(U.Card, { flush: true }, h(U.Table, { caption: 'Refusals', columns: [{ key: 'w', label: 'When' }, { key: 's', label: 'What IT sees' }], rows: [
    ${[
      ['Changes off, or the credential untested', 'Changes in RingCentral are off. An administrator turns them on in Settings › RingCentral.'],
      ['The number was taken meanwhile', '(555) 010-0142 was just taken by someone else in RingCentral. Pick another. Nothing was bought, and nothing changed for Riley Stone. (An alert in the dialog; the set is read again with nothing picked.)'],
      ['5 numbers bought today in this account', 'The workspace has bought 5 numbers in the main company’s RingCentral today. Buy more in the Admin Portal, or try again tomorrow.'],
      ['RingCentral doesn’t allow buying', 'RingCentral doesn’t let the workspace buy numbers for this account. Buy the number in the Admin Portal. (Test changes shows it; Choose a number is hidden.)'],
      ['No user for the company email', 'Riley Stone has no RingCentral user with riley.stone@example.test. Add the user in the Admin Portal first.'],
      ['An administrator’s user', 'Riley Stone’s RingCentral user is an administrator, so the workspace doesn’t change it. Change it by hand in the Admin Portal.'],
      ['A user shared with someone working here', 'This RingCentral user is also Jordan Vale’s. Change it by hand in the Admin Portal.'],
      ['Callers aren’t told', 'Callers aren’t told calls are recorded. Turn on the announcement for inbound and outbound calls in the Admin Portal first.'],
      ['The Core plan', 'Automatic recording needs the Advanced or Ultra plan, and this account is on Core. Set it up by hand and update the step.'],
      ['RingCentral refuses the call', 'RingCentral didn’t let the workspace make this change. Do it by hand in the Admin Portal. An administrator can see which permission is missing with Test changes in Settings › RingCentral.'],
      ['RingCentral didn’t answer a buy', 'RingCentral didn’t answer. Check in the Admin Portal whether (555) 010-0142 was bought for ext. 118, then press Checked in the Admin Portal. Until then Choose a number is off on this checklist.'],
      ['Another press is running', 'Someone is already changing RingCentral on this checklist.'],
      ['Someone else changed the checklist', 'Someone else changed this checklist. The page has reloaded.'],
      ['The step is Completed', 'This step is Completed. To change it, set it back to In progress with Update.'],
      ['The checklist is finished', 'This setup is finished, so it can’t be changed here. Change it in the Admin Portal and ask their manager to correct the record.'],
      ['30 presses in an hour (with Google’s)', 'You’ve made 30 changes in Google and RingCentral in the last hour. Try again later this hour.']].map(([w, s]) => REF(w, s)).join(',\n    ')}] })),
  ${NOTE('Nothing half done', 'A refused press changes nothing. If RingCentral answered but the workspace couldn’t record the result, the status line says what RingCentral did, Activity keeps the entry, and the next read shows it.')}`);

// ── Phones ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
const PICKER_PHONE = `h('div', { className: 'phone-dlg' }, h('div', { className: 'dlgbg' }, ${PICKER('normal')}))`;
const SETUP_PHONE = shell('it', crumbs('IT tasks', 'Riley Stone'), `h(U.PageHeader, { title: 'Riley Stone', badge: ${BADGE('warning', 'Setup due Dec 23')}, actions: h(U.Button, { size: 'sm', variant: 'outline', icon: 'refresh-cw' }, 'Check now') }),
  h('p', { className: 'rcstatus', role: 'status' }, 'Checked 9:12 AM: RingCentral has a user for their company email, with no direct number yet.'),
  h(U.Card, { title: 'Setup checklist', flush: true }, h('ul', { className: 'gtask' },
    ${TASK('RingCentral', 'Set up a user, number and extension, then record them.', 'I', SAYS('info', 'Found in RingCentral', 'ext. 118, enabled; no direct number yet'), null, `h(U.Button, { block: true, variant: 'outline', icon: 'search' }, 'Choose a number'), h(U.Button, { block: true, variant: 'outline' }, 'Update')`)},
    ${TASK('Call recording', 'Turn on inbound and outbound recording.', 'P', SAYS('neutral', 'Calls not recorded in RingCentral', 'checked 9:12 AM'), null, `h(U.Button, { block: true, variant: 'outline' }, 'Turn on recording in RingCentral'), h(U.Button, { block: true, variant: 'outline' }, 'Update')`)}))`);

// An MC person: a new number bought in Bluebird's own RingCentral, by Part 1's expected rule (merged sections 89 and 91).
const MC_PICK = SETUP('found', PICKER('normal')).split('Northwind Freight').join('Bluebird Logistics').split('riley.stone@example.test').join('riley.stone@bluebird.example.test').split('the main company’s account').join('Bluebird’s account').split('the main company’s RingCentral account').join('Bluebird’s RingCentral account').split('Choose a new number for Riley Stone').join('Choose a new number for Riley Stone in Bluebird’s RingCentral');
module.exports = [
  page('RcActOptionsScreen', 1440, 900, 'A design page: what RingCentral’s API allows: buy a new number for someone with none and record calls from the workspace; changing numbers and SMS in the Admin Portal', OPTIONS),
  setPage('RcActSettingsScreen', 1366, 1000, 'Settings › RingCentral › Changes, on: the change credential, its last test, and the switch in the Danger zone', SETTINGS('on')),
  setPage('RcActSettingsNoneScreen', 1366, 1000, 'Changes not set up: the four RingCentral-side steps, Test changes off, Turn on disabled', SETTINGS('none')),
  setPage('RcActSettingsEmergencyScreen', 1366, 900, 'The emergency administrator: Turn off only; no Test changes, no buttons on checklists', EMERGENCY),
  setPage('RcActTestScreen', 1366, 1000, 'Test changes: the change credential, not an administrator, new numbers looked up, buying allowed, the role, the plan, the announcement read; a role with extra rights blocks turning on', SETTINGS('off', TEST)),
  setPage('RcActTurnOnScreen', 1366, 1000, 'Turn on changes: after a passed test with this credential, with a fresh authenticator code', SETTINGS('off', TURN_ON)),
  page('RcActSetupScreen', 1440, 1050, 'Setup: the RingCentral step offers Choose a number (outline) for a user with no number; the recording step offers Turn on recording in RingCentral (outline)', SETUP('found')),
  page('RcActPickerStartScreen', 1440, 1100, 'Choose a new number as it opens: Choose a state; Area code waits for it; numbers show once an area code is chosen', SETUP('found', PICKER('start'))),
  page('RcActPickerScreen', 1440, 1100, 'Choose a new number, as RingCentral’s Select Number › New Numbers: State, Area code with its city (searchable), a set of 20 with Show 20, 60, 100 and Change set, nearby area codes when few are free; after IT picks a number (a fresh set has nothing picked and Buy and assign is disabled, as on the start screen); one main button: Buy and assign', SETUP('found', PICKER('normal'))),
  page('RcActPickerTakenScreen', 1440, 1100, 'Refused: the number was taken meanwhile; nothing bought, an alert in the dialog, the set read again with nothing selected', SETUP('found', PICKER('taken'))),
  page('RcActPickerMcScreen', 1440, 1100, 'An MC person (Bluebird): the new number is bought in Bluebird’s own RingCentral, with its change credential', MC_PICK),
  page('RcActPickerEmptyScreen', 1440, 1100, 'No new numbers in the area code right now: pick another area code', SETUP('found', PICKER('empty'))),
  page('RcActBuyUnknownScreen', 1440, 1100, 'RingCentral didn’t answer a buy: the status line, the step says so, Choose a number off on this checklist until IT presses Checked in the Admin Portal; Activity counts it as bought', SETUP('unknown')),
  page('RcActAssignedScreen', 1440, 1150, 'After Buy and assign: the status line, Bought and assigned in RingCentral, the number recorded, the Activity entry; SMS shows Not in the SMS campaign with IT’s guide', SETUP('assigned')),
  page('RcActRecordingScreen', 1440, 1150, 'Turn on recording in RingCentral: inbound and outbound, as the rule says; the announcement read shows callers are told', SETUP('assigned', RECORDING('on'))),
  page('RcActRecordingNoNoticeScreen', 1440, 1150, 'Refused: the account doesn’t tell callers on outbound calls; nothing changed until the Admin Portal setting is on', SETUP('assigned', RECORDING('nonotice'))),
  page('RcActRecordedScreen', 1440, 1150, 'After Turn on recording: Calls recorded in RingCentral on the step, still In progress until IT completes it; the Activity entry', SETUP('recorded')),
  page('RcActRemovalScreen', 1440, 1050, 'Removal: Turn off recording in RingCentral on the RingCentral step; SMS out of the campaign by hand with IT’s guide; Disable stays by hand', REMOVAL(false)),
  page('RcActRemovalDialogScreen', 1440, 1050, 'Turn off recording in RingCentral asks first, both directions', REMOVAL(false, RECORDING('off'))),
  page('RcActRemovalDoneScreen', 1440, 1100, 'After Turn off: Not recorded, and the removal’s two recording ticks set by the workspace; User disabled and SMS off still ticked by IT', REMOVAL(true)),
  setPage('RcActLinesScreen', 1440, 1350, 'A design page: what the RingCentral, SMS and recording steps show in each state, Core and callers-not-told included, and the Needs you row', STATES),
  page('RcActRefusalsScreen', 1440, 1100, 'A design page: every refusal, in the words IT sees', REFUSALS),
  page('RcActPickerPhoneScreen', 390, 1500, 'Phone: Choose a new number full screen, after IT picks a number; filters stack, the list and one main button', PICKER_PHONE),
  page('RcActSetupPhoneScreen', 390, 1000, 'Phone: the RingCentral and recording steps with their outline buttons full width', SETUP_PHONE),
];
