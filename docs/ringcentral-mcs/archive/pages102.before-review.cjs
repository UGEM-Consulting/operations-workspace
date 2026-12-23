// ARCHIVED Dec 23, 2026: not approved, not to be built. See docs/workflow/sheets/archive/section-91-ringcentral-changes.md.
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
  + '.grid4f{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:var(--space-3)}.picks{margin:0;padding:0;border:0;display:grid;gap:var(--space-2)}.picks legend{margin-bottom:var(--space-2)}.pick{display:grid;grid-template-columns:20px minmax(0,1fr) auto;gap:var(--space-3);align-items:center;padding:var(--space-3) var(--space-4);border:1px solid var(--border);border-radius:var(--radius-md);cursor:pointer}.pick.on{border-color:var(--primary);box-shadow:inset 3px 0 0 var(--primary)}.pn{font:600 14px/20px var(--font-sans)}'
  + '@media (max-width:1023px){.opts{grid-template-columns:minmax(0,1fr)}.grid4f{grid-template-columns:repeat(2,minmax(0,1fr))}}'
  + '@media (max-width:639px){.grid4f{grid-template-columns:minmax(0,1fr)}.pick{grid-template-columns:20px minmax(0,1fr)}.pick .muted{grid-column:2}}'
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

// ── Shared pieces for section 91 ───────────────────────────────────────────────────────────────────────────────────────
const PAGES = [['overview', 'Overview'], ['signin', 'Sign-in'], ['it', 'IT work'], ['help', 'Help requests'], ['claude', 'Claude'], ['google', 'Google Workspace'], ['ringcentral', 'RingCentral']];
const SIDE = `h('div', { className: 'side' },
    h(U.Input, { 'aria-label': 'Search settings', icon: 'search', size: 'sm', placeholder: 'Search settings', value: '' }),
    h(U.Card, { flush: true }, h('nav', { className: 'listnav', 'aria-label': 'Settings' }, ${PAGES.map(([key, label]) => `h('a', { key: '${key}', href: '#', className: 'listnav__item${key === 'ringcentral' ? ' is-active' : ''}'${key === 'ringcentral' ? ", 'aria-current': 'page'" : ''} }, h('span', null, ${T(label)}))`).join(', ')})))`;
const LAYOUT = (title, description, content) => shell('settings', crumbs('Admin', 'Settings', 'RingCentral'), `h(U.PageHeader, { title: 'Settings', description: 'Workspace-wide settings. Administrators only.' }),
  h('div', { className: 'listsgrid' }, ${SIDE},
    h('div', { className: 'col' }, h('div', null, h('h2', { style: { margin: 0, font: '600 20px/28px var(--font-sans)' } }, ${T(title)}), h('p', { className: 'foot', style: { marginTop: '4px' } }, ${T(description)})), ${content}))`);
const DANGER = (description, rows) => `h('section', { className: 'dz', 'aria-label': 'Danger zone' }, h('div', { className: 'dz__head' }, h('h2', null, 'Danger zone'), h('p', null, ${T(description)})),
      ${rows.map(([title, text, state, button]) => `h('div', { className: 'dz__row' }, h('div', { className: 'dz__text' }, h('b', null, ${T(title)}), ' ', ${state}, h('p', null, ${T(text)})), ${BTN(button, 'destructive')})`).join(',\n      ')})`;
const STATUS = { C: ['success', 'Completed'], I: ['info', 'In progress'], P: ['neutral', 'Not started'] };
const TASK = (title, text, status, says, extra, acts) => `h('li', null, h('div', { className: 'top' }, h('b', null, ${T(title)}), ${BADGE(...STATUS[status])}), h('p', null, ${T(text)})${says ? `, h('div', { className: 'rcsays' }, ${says})` : ''}${extra ? `, ${extra}` : ''},
    h('div', { className: 'acts' }, ${acts || BTN('Update')}))`;
const HEADER = (name, badge, meta, status) => `h(U.PageHeader, { title: ${T(name)}, badge: ${badge}, meta: [${meta.map(T).join(', ')}], actions: [h(U.Button, { key: 'c', variant: 'outline', icon: 'refresh-cw' }, 'Check Google and RingCentral now'), h(U.Button, { key: 'r', variant: 'ghost' }, 'Refresh')] }),
  h('p', { className: 'rcstatus', role: 'status' }, ${T(status)})`;
const HOW = (title, clicks, open = false) => `h(U.Disclosure, { title: 'How to do it', 'aria-label': ${T(`How to do it: ${title}`)}, defaultOpen: ${open} }, h('ol', { className: 'how' }, ${clicks.map(c => `h('li', null, ${rich(c)})`).join(', ')}))`;
const SMS_ADD = ['In the **Admin Portal** (Super Admin): **Phone System › Phone Numbers › SMS registration** (in some plans **Settings › Messaging › SMS registration**).', 'Open the approved campaign › **Assign numbers** › tick **(555) 010-0164** › **Save**. RingCentral can take a few minutes, sometimes a day.', 'Then **Update** this step as Completed. The workspace’s next read confirms it.'];
const SMS_REMOVE = ['In the **Admin Portal** (Super Admin): **Phone System › Phone Numbers › SMS registration**.', 'Open the campaign › **Assigned numbers** › untick **(555) 010-0177** › **Save**. The number then can’t send SMS.', 'Then **Update** this step. The workspace’s next read confirms it.'];
const ACTIVITY = (items) => `h(U.Card, { title: 'Activity' }, h(U.Timeline, { items: [${items.map(([t, b, time]) => `{ title: ${T(t)}, body: ${T(b)}, time: ${T(time)} }`).join(', ')}] }))`;
const ACCOUNTS = (rows) => `h(U.Card, { title: 'Accounts' }, h(U.DescriptionList, { layout: 'rows', items: [${rows.map(([l, v]) => `{ label: ${T(l)}, value: ${T(v)} }`).join(', ')}] }))`;
const RS = (title, desc, progress, items) => `h(U.Card, { title: ${T(title)}, description: ${T(desc)}, flush: true, actions: h('div', { style: { width: 176 } }, h(U.Progress, { label: 'Progress', value: ${progress[0]}, max: ${progress[1]} })) }, h('ul', { className: 'gtask' }, ${items.join(',\n        ')}))`;

// ── 0. What RingCentral allows: the design page ────────────────────────────────────────────────────────────────────────
const CAN = (what, yes, how) => `{ w: ${T(what)}, y: ${yes === true ? BADGE('success', 'From the workspace') : yes === 'read' ? BADGE('info', 'Shown, done by hand') : BADGE('neutral', 'Admin Portal only')}, h: ${T(how)} }`;
const OPTIONS = shell('settings', crumbs('Design', 'Section 91', 'What RingCentral allows'), `h(U.PageHeader, { title: 'RingCentral changes: what the workspace can do', description: 'A design page, not one to build. Checked against RingCentral’s public API on Dec 22, 2026. Calls marked Limited are tried on the real account before their slice ships.' }),
  h(U.Card, { flush: true }, h(U.Table, { caption: 'What can be done from the workspace', columns: [{ key: 'w', label: 'Task' }, { key: 'y', label: 'Where' }, { key: 'h', label: 'How' }], rows: [
    ${CAN('Choose a number by user type, state, city or area code', true, 'From the account’s own unassigned numbers (inventory). Area code is a RingCentral filter; state comes from the area code; city only if RingCentral gives a location (to verify). Assigning is a “Limited” call: tried first.')},
    ${CAN('Buy a new number', false, 'Not in RingCentral’s public API. The picker links to the Admin Portal when nothing fits.')},
    ${CAN('Put a number back into inventory', false, 'No API. The number stays with the disabled user (section 40).')},
    ${CAN('Add to or remove from SMS', 'read', 'SMS follows the number’s place in the approved 10DLC campaign, changed in the Admin Portal by a Super Admin. The workspace shows whether it can text, and the step guides the clicks.')},
    ${CAN('Record inbound and outbound calls', true, 'A user’s automatic recording, by direction. Needs the Advanced or Ultra plan; hidden on Core.')},
    ${CAN('Account-wide recording settings, on-demand recording', false, 'Never changed by the workspace.')}] })),
  h(U.Alert, { tone: 'warning', title: 'A second credential, with more rights' }, 'Changes use their own app and integration user, “UGEM Workspace Change”, with a role that can move numbers and set recording, and nothing else. A leak could move numbers between users or change who is recorded; it can’t create or delete users, buy numbers, read calls or change passwords. The read credential stays view-only.')`);

// ── 1. Settings › RingCentral: Changes and Number rules (below the main company's checks) ─────────────────────────────
const RULE_ROW = (type, codes, states) => `{ t: ${T(type)}, c: ${T(codes)}, s: ${T(states)}, x: ${BTN('Edit', 'ghost', null, `, 'aria-label': ${T(`Edit the rule for ${type}`)}`)} }`;
const RULES = `h(U.Card, { title: 'Number rules', description: 'Which numbers Choose a number offers first, by user type. IT can still pick any number in the account.', flush: true },
      h(U.Table, { caption: 'Number rules for the main company’s account', columns: [{ key: 't', label: 'User type' }, { key: 'c', label: 'Area codes, in order' }, { key: 's', label: 'States' }, { key: 'x', label: 'Actions', srOnly: true, align: 'right' }], rows: [
        ${RULE_ROW('Dispatcher', '312, 773', 'Illinois')},
        ${RULE_ROW('Support', 'Any', 'Any')},
        ${RULE_ROW('Team lead', '312', 'Illinois')}] }))`;
const SETTINGS = (dialog) => {
  const body = LAYOUT('RingCentral', 'Main company · read-only checks on · changes on since Dec 22 by Morgan Ellis.', `h('a', { href: '#', className: 'back' }, h(U.Icon, { name: 'chevron-down' }), 'Checks and connections (above)'),
    h(U.Card, { title: 'Changes', description: 'Buttons on IT’s checklists: Choose a number, and Turn on or off recording. They use their own credential, “UGEM Workspace Change”. SMS stays in the Admin Portal.', actions: ${BTN('Test changes', 'outline', 'refresh-cw')} },
      h(U.DescriptionList, { layout: 'rows', items: [
        { label: 'Credential', value: 'In the server’s settings (RINGCENTRAL_CHANGE_…) · JWT expires Mar 22, 2027' },
        { label: 'Last test', value: 'Today 9:00 AM: can move numbers and set recording; plan Advanced' },
        { label: 'May change', value: 'Which user a number is on (from inventory), and who is recorded, inbound and outbound' },
        { label: 'Never', value: 'Creating or deleting users, buying or releasing numbers, SMS, account-wide recording settings, calls and recordings' }] })),
    ${RULES},
    ${DANGER('These change RingCentral. Turning on asks for your authenticator code.', [['Changes in RingCentral', 'Choose a number and recording buttons on IT’s setup, restore and removal checklists. Each press is recorded on the checklist.', BADGE('success', 'On'), 'Turn off…']])}`);
  return dialog ? withDialog(body, dialog) : body;
};
const TEST = `h(U.Dialog, { title: 'Test changes: main company', description: 'Asked RingCentral as “UGEM Workspace Change”, today 9:00 AM. Nothing was changed: each call was tried read-only.', cancelLabel: 'Close' },
    h('ul', { className: 'rcscopes' },
      ${SCOPE('ok', 'Signed in', 'The change app’s JWT accepted · expires Mar 22, 2027')},
      ${SCOPE('ok', 'Read the number inventory', '14 unassigned numbers · city and state given for local numbers')},
      ${SCOPE('ok', 'May move numbers', 'Edit Company Phone Numbers on the role')},
      ${SCOPE('ok', 'May set recording', 'Plan Advanced: automatic recording available')},
      ${SCOPE('wa', 'The role can do more than this', 'It can also edit company info. Remove that in the Admin Portal; the buttons work either way.')}),
    h('p', { className: 'small muted', style: { margin: 0 } }, 'Changes are on.'))`;
const RULE_DLG = `h(U.Dialog, { title: 'Number rule: Dispatcher', description: 'Main company’s account', actions: h(U.Button, null, 'Save rule') },
    h('div', { className: 'stack' },
      h(U.Input, { label: 'Area codes, in order', value: '312, 773', hint: 'Three digits each, separated by commas. Empty means any.' }),
      h(U.Select, { label: 'States', value: 'il', width: 'full', options: [{ value: 'any', label: 'Any' }, { value: 'il', label: 'Illinois' }, { value: 'in', label: 'Indiana' }], hint: 'From the area code; the list offers only states that have a number in inventory.' }),
      h(U.Checkbox, { label: 'Offer toll-free numbers too', checked: false })))`;

// ── 2. The setup: Choose a number, recording, SMS ──────────────────────────────────────────────────────────────────────
const RILEY_STEPS = (state) => [
  TASK('Google Workspace', 'Create riley.stone@example.test and record it.', 'C', SAYS('success', 'Confirmed in Google', 'active · checked 9:12 AM')),
  state === 'assigned'
    ? TASK('RingCentral', 'Set up a user, number and extension, then record them.', 'I', SAYS('success', 'Assigned by the workspace', '(555) 010-0164 on ext. 118, enabled · 9:20 AM'), null, BTN('Update'))
    : TASK('RingCentral', 'Set up a user, number and extension, then record them.', 'I', SAYS('info', 'Found in RingCentral', 'by the company email, ext. 118, enabled; no direct number yet'), null, `h(U.Button, { size: 'sm', icon: 'search' }, 'Choose a number'), ${BTN('Update')}`),
  TASK('SMS', 'Turn on SMS for the number.', 'P', state === 'assigned' ? SAYS('neutral', 'Not in the SMS campaign', '(555) 010-0164 can’t send SMS yet · checked 9:20 AM') : null, state === 'assigned' ? HOW('add the number to the SMS campaign', SMS_ADD) : null),
  state === 'recorded'
    ? TASK('Call recording', 'Turn on inbound and outbound recording.', 'C', SAYS('success', 'Recording on in RingCentral', 'inbound and outbound · set by the workspace 9:24 AM'))
    : TASK('Call recording', 'Turn on inbound and outbound recording.', 'P', null, null, `h(U.Button, { size: 'sm' }, 'Turn on recording'), ${BTN('Update')}`),
  TASK('Approved business software', 'Load board seats and approved apps.', 'P'),
  TASK('Equipment (optional)', 'Laptop and headset, or Not needed.', 'P')];
const SETUP = (state, dialog) => {
  const status = state === 'assigned' ? 'Assigned 9:20 AM: (555) 010-0164 to ext. 118.' : state === 'recorded' ? 'Recording on 9:24 AM: inbound and outbound for ext. 118.' : 'Checked 9:12 AM: RingCentral has a user for their company email, with no direct number yet.';
  const body = shell('it', crumbs('IT', 'IT tasks', 'Riley Stone'), `${HEADER('Riley Stone', BADGE('warning', 'Setup due Dec 23'), ['Dispatcher · Northwind Freight · Green team'], status)},
  h('div', { className: 'two' },
    ${RS('Setup checklist', 'Buttons change RingCentral only when pressed, and each press is recorded below. A step’s status stays IT’s.', [1, 6], RILEY_STEPS(state))},
    h('div', { className: 'stack' },
      ${ACCOUNTS([['Company email', 'riley.stone@example.test'], ['RingCentral number', state ? '(555) 010-0164 · ext. 118' : 'Not recorded yet'], ['In RingCentral', state ? 'Enabled · SMS not yet · recording ' + (state === 'recorded' ? 'on' : 'off') : 'Ext. 118, enabled, no direct number']])},
      ${ACTIVITY(state === 'recorded' ? [['RingCentral · recording on', 'Inbound and outbound, by Morgan Ellis', 'Dec 22, 9:24 AM'], ['RingCentral · number assigned', '(555) 010-0164 to ext. 118, by Morgan Ellis', 'Dec 22, 9:20 AM'], ['Setup created', 'Approved by Avery Quinn', 'Dec 21']] : state === 'assigned' ? [['RingCentral · number assigned', '(555) 010-0164 to ext. 118, by Morgan Ellis', 'Dec 22, 9:20 AM'], ['Setup created', 'Approved by Avery Quinn', 'Dec 21']] : [['Setup created', 'Approved by Avery Quinn', 'Dec 21']])}))`);
  return dialog ? withDialog(body, dialog) : body;
};
// The picker: user type fills the filters from Number rules; one radio list; the main button names the number and person.
const NUM = (num, area, place, checked) => `h('label', { className: 'pick${checked ? ' on' : ''}' }, h('input', { type: 'radio', name: 'num', defaultChecked: ${checked} }), h('span', { className: 'pn' }, ${T(num)}), h('span', { className: 'muted small' }, ${T(`${area} · ${place}`)}))`;
const PICKER = (empty) => `h(U.Dialog, { title: 'Choose a number for Riley Stone', size: 'lg', description: 'From the main company’s unassigned numbers in RingCentral · read 9:19 AM', actions: h(U.Button, { disabled: ${empty} }, ${empty ? "'Assign'" : "'Assign (555) 010-0164 to Riley Stone'"}) },
    h('div', { className: 'stack' },
      h('div', { className: 'grid4f' },
        h(U.Select, { label: 'User type', value: 'd', width: 'full', options: [{ value: 'd', label: 'Dispatcher' }, { value: 's', label: 'Support' }, { value: 't', label: 'Team lead' }], hint: 'Fills in the rest from Number rules.' }),
        h(U.Select, { label: 'State', value: '${empty ? 'tx' : 'il'}', width: 'full', options: [{ value: 'any', label: 'Any' }, { value: 'il', label: 'Illinois' }, { value: 'tx', label: 'Texas' }] }),
        h(U.Input, { label: 'City', value: '${empty ? 'Austin' : ''}', placeholder: 'Any' }),
        h(U.Input, { label: 'Area code', value: '${empty ? '512' : '312, 773'}', inputMode: 'numeric' })),
      ${empty
        ? `h(U.Alert, { tone: 'info', title: 'No unassigned number in 512, Austin, Texas' }, 'The account has 14 unassigned numbers, none here. Widen the filters, or buy numbers in the Admin Portal; the workspace never buys them.', h('div', { style: { display: 'flex', gap: '8px', marginTop: '8px', flexWrap: 'wrap' } }, ${BTN('Show any area code', 'outline')}, h(U.Button, { size: 'sm', variant: 'ghost', iconRight: 'external-link' }, 'Open the Admin Portal')))`
        : `h('fieldset', { className: 'picks' }, h('legend', { className: 'small muted' }, '4 of 14 unassigned numbers match'),
        ${NUM('(555) 010-0164', '312', 'Chicago, IL', true)},
        ${NUM('(555) 010-0165', '312', 'Chicago, IL', false)},
        ${NUM('(555) 010-0171', '773', 'Chicago, IL', false)},
        ${NUM('(555) 010-0172', '773', 'Evanston, IL', false)}),
      h('p', { className: 'small muted', style: { margin: 0 } }, 'Ext. 118 (riley.stone@example.test) gets the number as its direct number. The workspace records it on this step; the step stays In progress until you complete it. A number can’t go back to inventory from here.')`}))`;
const RECORDING = (removal) => `h(U.Dialog, { title: ${removal ? "'Turn off recording for Casey Hart?'" : "'Turn on recording for Riley Stone'"}, description: ${removal ? "'Ext. 231 · (555) 010-0177'" : "'Ext. 118 · (555) 010-0164'"}, actions: h(U.Button, ${removal ? "{ variant: 'destructive' }, 'Turn off recording'" : "null, 'Turn on recording'"}) },
    h('div', { className: 'stack' },
      h('fieldset', { className: 'stack-sm' }, h('legend', { className: 'small' }, 'Directions'), h(U.Checkbox, { label: 'Inbound calls', checked: true }), h(U.Checkbox, { label: 'Outbound calls', checked: true })),
      h('p', { className: 'small muted', style: { margin: 0 } }, ${removal ? "'Their calls stop being recorded. Earlier recordings stay in RingCentral; the workspace never reads them.'" : "'Automatic recording, as the company rule says. Callers hear the account’s usual announcement; the workspace never changes account-wide settings or reads recordings.'"})))`;

// ── 3. Removal: Turn off recording, SMS by hand ────────────────────────────────────────────────────────────────────────
const REMOVAL = (dialog) => {
  const body = shell('it', crumbs('IT', 'IT tasks', 'Casey Hart'), `${HEADER('Casey Hart', BADGE('danger', 'Removal due today'), ['Last day Dec 22, 2026', 'Marked as leaving by Avery Quinn'], 'Checked 9:12 AM: RingCentral says ext. 231 is enabled and recorded.')},
  h('div', { className: 'two' },
    ${RS('Removal checklist', 'The manager chose Archive for the email.', [2, 5], [
      TASK('Google Workspace', 'Archive casey.hart@example.test.', 'C', SAYS('success', 'Archived in Google', 'checked 9:12 AM')),
      TASK('RingCentral', 'Disable the user, with SMS and call recording (inbound and outbound) turned off. Don’t delete it: the number stays with the disabled user.', 'P',
        `${SAYS('warning', 'Enabled in RingCentral', 'ext. 231 · recorded · in the SMS campaign · checked 9:12 AM')}`,
        HOW('take the number out of the SMS campaign', SMS_REMOVE),
        `h(U.Button, { size: 'sm', variant: 'outline' }, 'Turn off recording'), ${BTN('Update')}`),
      TASK('Business software', 'End their seats and app access.', 'P'),
      TASK('Shared passwords', 'Change shared passwords they knew.', 'P')])},
    h('div', { className: 'stack' },
      ${ACCOUNTS([['Company email', 'casey.hart@example.test'], ['RingCentral number', '(555) 010-0177 · ext. 231'], ['In RingCentral', 'Enabled · recorded · SMS on']])},
      ${NOTE('Disable stays by hand', 'Disable and Enable are option B, approved separately. This section only turns recording off; SMS is taken out of the campaign in the Admin Portal, with the clicks in How to do it.')}))`);
  return dialog ? withDialog(body, dialog) : body;
};

// ── 4. The lines, and refusals ─────────────────────────────────────────────────────────────────────────────────────────
const LINE = (title, says, text) => `h('div', null, h('h3', null, ${T(title)}), h('div', { className: 'rcsays' }, ${says}), h('p', { className: 'small muted', style: { margin: '6px 0 0' } }, ${T(text)}))`;
const STATES = shell('it', crumbs('Design', 'Section 91', 'Lines'), `h(U.PageHeader, { title: 'SMS and recording: what the lines say', meta: ['A design page'] }),
  h('div', { className: 'two' },
    h(U.Card, { title: 'SMS (read, never switched)' }, h('div', { className: 'states' },
      ${LINE('In the campaign', SAYS('success', 'In the SMS campaign', '(555) 010-0164 can send SMS · checked 9:12 AM'), 'The number has RingCentral’s SMS feature and its campaign is confirmed.')},
      ${LINE('Not in the campaign', SAYS('neutral', 'Not in the SMS campaign', 'can’t send SMS yet · checked 9:12 AM'), 'Info until IT completes the step; then a warning, as section 85’s lines are.')},
      ${LINE('Completed, but not in the campaign', SAYS('warning', 'Not in the SMS campaign', 'marked Completed Dec 22 by Morgan Ellis · checked 9:30 AM'), 'Campaign changes can take a while: the line says so until the next read agrees.')})),
    h(U.Card, { title: 'Recording' }, h('div', { className: 'states' },
      ${LINE('After a press', SAYS('success', 'Recording on in RingCentral', 'inbound and outbound · set by the workspace 9:24 AM'), 'What the workspace set, with when.')},
      ${LINE('From the read', SAYS('success', 'Recorded in RingCentral', 'direction not shown by RingCentral · checked 9:12 AM'), 'RingCentral lists who is recorded, not which direction.')},
      ${LINE('Not recorded', SAYS('neutral', 'Not recorded in RingCentral', 'checked 9:12 AM'), 'On a setup, with Turn on recording beside it.')},
      ${LINE('On the Core plan', SAYS('neutral', 'Recorded by hand', 'automatic recording needs the Advanced or Ultra plan'), 'No button; the step stays by hand.')}))))`);
const REF = (when, words) => `{ w: ${T(when)}, s: ${T(words)} }`;
const REFUSALS = shell('it', crumbs('Design', 'Section 91', 'Refusals'), `h(U.PageHeader, { title: 'RingCentral changes: what is refused, in words', meta: ['A design page: never a code. Every refusal comes before RingCentral is asked.'] }),
  h(U.Card, { flush: true }, h(U.Table, { caption: 'Refusals', columns: [{ key: 'w', label: 'When' }, { key: 's', label: 'What IT sees' }], rows: [
    ${[
      ['Changes off, or no change credential', 'Changes in RingCentral are off. An administrator turns them on in Settings › RingCentral.'],
      ['The number was taken meanwhile', '(555) 010-0164 was just given to someone else in RingCentral. Pick another. (The list reloads.)'],
      ['No RingCentral user for their company email', 'Riley Stone has no RingCentral user with riley.stone@example.test. Add the user in the Admin Portal first.'],
      ['A RingCentral administrator’s user', 'Change it by hand in the Admin Portal.'],
      ['The number is held by someone here', '(555) 010-0164 is recorded for Jordan Vale. Check it in Compared with RingCentral.'],
      ['Recording on the Core plan', 'Automatic recording needs the Advanced or Ultra plan.'],
      ['RingCentral didn’t allow the call', 'RingCentral didn’t allow this change for our app. Do it by hand in the Admin Portal; Test changes says which permission is missing.'],
      ['Someone else changed the checklist', 'Someone else changed this checklist. The page has reloaded.'],
      ['More than 30 presses in an hour (with Google’s)', 'Too many changes. Try again in a few minutes.'],
      ['The step is Completed, or the checklist finished', 'This step is done. Reopen it to change the number.']].map(([w, s]) => REF(w, s)).join(',\n    ')}] })),
  ${NOTE('Nothing half done', 'A refused press changes nothing in RingCentral and records nothing. If RingCentral answers but the workspace can’t record the result, the status line says what RingCentral did and the next read shows it.')}`);

// ── Phones ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
const PICKER_PHONE = `h('div', { className: 'phone-dlg' }, h('div', { className: 'dlgbg' }, ${PICKER(false)}))`;
const SETUP_PHONE = shell('it', crumbs('IT tasks', 'Riley Stone'), `h(U.PageHeader, { title: 'Riley Stone', badge: ${BADGE('warning', 'Setup due Dec 23')}, actions: h(U.Button, { size: 'sm', variant: 'outline', icon: 'refresh-cw' }, 'Check now') }),
  h('p', { className: 'rcstatus', role: 'status' }, 'Checked 9:12 AM: RingCentral has a user for their company email, with no direct number yet.'),
  h(U.Card, { title: 'Setup checklist', flush: true }, h('ul', { className: 'gtask' },
    ${TASK('RingCentral', 'Set up a user, number and extension, then record them.', 'I', SAYS('info', 'Found in RingCentral', 'ext. 118, enabled; no direct number yet'), null, `h(U.Button, { block: true, icon: 'search' }, 'Choose a number'), h(U.Button, { block: true, variant: 'outline' }, 'Update')`)},
    ${TASK('Call recording', 'Turn on inbound and outbound recording.', 'P', null, null, `h(U.Button, { block: true }, 'Turn on recording'), h(U.Button, { block: true, variant: 'outline' }, 'Update')`)}))`);

module.exports = [
  page('RcActOptionsScreen', 1440, 900, 'A design page: what RingCentral’s API allows: choose a number from inventory and record calls from the workspace; buying numbers and SMS in the Admin Portal', OPTIONS),
  setPage('RcActSettingsScreen', 1366, 1150, 'Settings › RingCentral, below the checks: Changes (its own credential, Test changes), Number rules by user type, and the switch in the Danger zone', SETTINGS(null)),
  setPage('RcActTestScreen', 1366, 1150, 'Test changes: each change call tried read-only; the inventory, the permissions and the plan', SETTINGS(TEST)),
  setPage('RcActRuleScreen', 1366, 1150, 'Editing a number rule: area codes in order, states, toll-free', SETTINGS(RULE_DLG)),
  page('RcActSetupScreen', 1440, 1050, 'Setup: the RingCentral step offers Choose a number once the person’s user is found; Turn on recording on the recording step', SETUP(null)),
  page('RcActPickerScreen', 1440, 1050, 'Choose a number: user type fills state and area codes from Number rules; four matching unassigned numbers with city and state; one main button naming the number and the person', SETUP(null, PICKER(false))),
  page('RcActPickerEmptyScreen', 1440, 1050, 'Nothing matches: widen the filters, or buy in the Admin Portal (the workspace never buys)', SETUP(null, PICKER(true))),
  page('RcActAssignedScreen', 1440, 1150, 'After Assign: the status line, the step’s line, the number recorded, the activity entry; SMS shows Not in the SMS campaign with its How to do it', SETUP('assigned')),
  page('RcActRecordingScreen', 1440, 1050, 'Turn on recording: inbound and outbound ticked, as the company rule says', SETUP('assigned', RECORDING(false))),
  page('RcActRecordedScreen', 1440, 1150, 'After Turn on recording: the line, the step completed by IT, the activity entry', SETUP('recorded')),
  page('RcActRemovalScreen', 1440, 1050, 'Removal: Turn off recording on the RingCentral step; SMS out of the campaign by hand, with How to do it; Disable stays by hand (option B)', REMOVAL(null)),
  page('RcActRemovalDialogScreen', 1440, 1050, 'Turn off recording asks first, both directions', REMOVAL(RECORDING(true))),
  page('RcActLinesScreen', 1440, 1000, 'A design page: what the SMS and recording lines say, the Core plan included', STATES),
  page('RcActRefusalsScreen', 1440, 1000, 'A design page: every refusal, in the words IT sees', REFUSALS),
  page('RcActPickerPhoneScreen', 390, 1400, 'Phone: Choose a number full screen; filters stack, the list and one main button', PICKER_PHONE),
  page('RcActSetupPhoneScreen', 390, 900, 'Phone: the RingCentral and recording steps with their buttons full width', SETUP_PHONE),
];
