// Section 95 (drawn Dec 24, 2026, for approval; rules sheet docs/workflow/sheets/section-95-it-task-window.md): an IT task opens
// in a window over the list or board, and IT ticks the user, SMS and call recording wherever a number is closed.
// Built pages (sections 33, 40, 73 and 88) kept otherwise. Fictional people, example.test and 555-01xx only.
const base = require('./pages80.cjs').find(p => p.name === 'GoogleCheckedSetupScreen');
const G = 'IT tasks in a window, and what was turned off in RingCentral';
const EXTRA = '.over{position:fixed;inset:0;z-index:50;display:grid;grid-template-columns:minmax(0,1fr);place-items:center;padding:var(--space-6);background:rgb(0 0 0 / .45)}.over>.uo-overlay{background:transparent;padding:0;width:100%}'
  + '.twin dd,.nlist .nb{overflow-wrap:anywhere;min-width:0}.twin{position:relative;display:flex;flex-direction:column;width:100%;max-width:1120px;max-height:90vh;border:1px solid var(--border);border-radius:var(--radius-lg);background:var(--background);box-shadow:var(--shadow-lg);overflow:hidden}'
  + '.twin>header{display:flex;align-items:flex-start;gap:var(--space-4);padding:var(--space-4) var(--space-6);border-bottom:1px solid var(--border);background:var(--card)}.twin>header>div:first-child{flex:1;min-width:0}'
  + '.twin h2{margin:0;font:600 18px/26px var(--font-sans)}.twin .ttl{display:flex;flex-wrap:wrap;align-items:center;gap:var(--space-1) var(--space-3)}.twin .meta{margin:2px 0 0;font:400 13px/20px var(--font-sans);color:var(--muted-foreground)}'
  + '.twin .hacts{display:flex;align-items:center;gap:var(--space-2);flex:none}.twin .tbody{overflow:auto;padding:var(--space-6) var(--space-6) 96px;display:grid;gap:var(--space-6);align-content:start}.twin .two{grid-template-columns:minmax(0,1fr) 372px}'
  + '.tools{display:flex;flex-wrap:wrap;gap:var(--space-2)}.onlyphone{display:none}'
  + '.cod{position:fixed;right:24px;bottom:24px;z-index:60;display:inline-flex;align-items:center;gap:8px;height:56px;padding:0 20px;border:0;border-radius:999px;background:var(--primary);color:var(--primary-foreground);font:600 14px/20px var(--font-sans);box-shadow:var(--shadow-lg)}'
  + '.offs{margin-top:var(--space-3);padding:var(--space-3) var(--space-4);border:1px solid var(--border);border-radius:var(--radius-md);background:var(--card)}body .offs .h,body .nums>.h{margin:0 0 var(--space-2);font:600 13px/20px var(--font-sans);color:var(--foreground)}'
  + '.ol{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:var(--space-1) var(--space-4)}.ol li{display:flex;align-items:flex-start;gap:var(--space-2);font:400 13px/20px var(--font-sans);color:var(--muted-foreground)}.ol li.on{color:var(--foreground)}.ol li .uo-icon{width:16px;height:16px;margin-top:2px;flex:none}.ol li.on .uo-icon{color:var(--success)}'
  + '.nums{margin-top:var(--space-4)}.nlist{list-style:none;margin:0;padding:0;border:1px solid var(--border);border-radius:var(--radius-md);background:var(--card)}.nlist>li{display:grid;gap:var(--space-2);padding:var(--space-3) var(--space-4);border-top:1px solid var(--border)}.nlist>li:first-child{border-top:0}'
  + '.nlist .co{display:block;font:600 14px/20px var(--font-sans)}.nlist .co span{font-weight:400;color:var(--muted-foreground)}.nlist .nb{display:block;font:400 13px/20px var(--font-mono)}.nlist .ln{display:block;font:400 13px/20px var(--font-sans);color:var(--muted-foreground)}.nlist .ok{display:flex;gap:var(--space-2);align-items:flex-start;font:400 13px/20px var(--font-sans)}.nlist .ok .uo-icon{width:16px;height:16px;margin-top:2px;flex:none;color:var(--success)}'
  + 'body .cap{margin:var(--space-2) 0 0;font:400 13px/20px var(--font-sans);color:var(--muted-foreground)}.ticks{display:grid;gap:var(--space-2);margin:0;padding:0;border:0}.ticks legend{margin-bottom:var(--space-2);padding:0;font:600 14px/20px var(--font-sans)}'
  + '.brd{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:var(--space-4);align-items:start}.bcol{background:var(--muted);border-radius:var(--radius-lg);padding:var(--space-3);display:grid;gap:var(--space-2);align-content:start;min-height:420px}.bcol>h3{margin:0;font:600 14px/20px var(--font-sans)}.bcard{display:grid;gap:6px;padding:10px 12px;border:1px solid var(--border);border-radius:var(--radius-md);background:var(--card)}.bcard b{font:600 14px/20px var(--font-sans)}.bcard p{margin:0;font:400 13px/18px var(--font-sans);color:var(--muted-foreground)}.bcard>div{display:flex;flex-wrap:wrap;gap:6px}'
  + '.states{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:var(--space-6);align-items:start}.states>section{display:grid;gap:var(--space-3);align-content:start}.states h3{margin:0;font:600 14px/20px var(--font-sans)}.states .twin{max-height:none;box-shadow:none}.states .twin .tbody{padding:var(--space-5)}.states .uo-overlay{background:var(--muted);padding:var(--space-4);border-radius:var(--radius-lg)}'
  + '.talk{list-style:none;margin:0;padding:0;display:grid;gap:var(--space-3)}.talk li{padding:var(--space-3);border:1px solid var(--border);border-radius:var(--radius-md);font:400 14px/20px var(--font-sans)}.talk small{display:block;font:400 12px/18px var(--font-sans);color:var(--muted-foreground)}'
  + '.mark{flex:none;width:34px;height:34px;border-radius:50%;background:var(--primary);color:var(--primary-foreground);display:grid;place-items:center}.mark svg,.fab.round svg{width:22px;height:22px}.fab svg{width:20px;height:20px}'
  + '.chat{position:fixed;right:24px;bottom:24px;z-index:70;width:440px;height:calc(100vh - 160px);max-height:820px;display:flex;flex-direction:column;background:var(--card);color:var(--card-foreground);border:1px solid var(--border);border-radius:16px;box-shadow:0 18px 48px rgba(0,0,0,.25);overflow:hidden}'
  + '.chat.phone{position:fixed;inset:0;width:auto;height:auto;max-height:none;border-radius:0;border:0;box-shadow:none}'
  + '.chat__head{display:flex;align-items:center;gap:10px;padding:12px 12px 12px 16px;border-bottom:1px solid var(--border)}.chat__head .t{flex:1;min-width:0}.chat__head b{display:block;font:600 15px/20px var(--font-sans)}.chat__head span{display:block;font:400 12px/16px var(--font-sans);color:var(--muted-foreground)}'
  + '.chat__ctx{display:grid;gap:8px;padding:10px 16px;border-bottom:1px solid var(--border);background:var(--muted)}.chip{display:inline-flex;align-items:center;gap:6px;max-width:100%;padding:4px 6px 4px 10px;border-radius:999px;border:1px solid var(--border);background:var(--card);font:500 13px/18px var(--font-sans)}.chip span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.chat__ctx p{margin:0;font:400 12px/17px var(--font-sans);color:var(--muted-foreground)}'
  + '.chat__body{flex:1;overflow:auto;padding:14px 16px;display:flex;flex-direction:column;gap:12px}'
  + '.me{align-self:flex-end;max-width:85%;display:grid;gap:6px;padding:8px 12px;border-radius:14px 14px 4px 14px;background:color-mix(in srgb,var(--primary) 14%,var(--card));font:400 14px/20px var(--font-sans)}.me .img{width:160px;height:90px}'
  + '.bot{display:grid;gap:10px;padding:12px;border:1px solid color-mix(in srgb,var(--primary) 22%,var(--border));border-radius:14px 14px 14px 4px;background:color-mix(in srgb,var(--primary) 4%,var(--card))}'
  + '.bot p{margin:0;font:400 14px/21px var(--font-sans)}.bot ol,.bot ul{margin:0;padding-left:20px;display:grid;gap:5px;font:400 14px/20px var(--font-sans)}.bot h4{margin:0;font:600 13px/18px var(--font-sans)}'
  + '.bot .sect{display:grid;gap:6px}.bot .cause{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px;align-items:start}'
  + '.bot .acts{display:flex;flex-wrap:wrap;gap:2px;align-items:center;margin:0 -6px -4px}.bot .meta{font:400 12px/16px var(--font-sans);color:var(--muted-foreground)}'
  + '.chat__foot{display:grid;gap:6px;padding:10px 12px 12px;border-top:1px solid var(--border)}.compose{display:flex;align-items:flex-end;gap:6px;padding:8px 8px 8px 12px;border:1px solid var(--input,var(--border));border-radius:12px;background:var(--background)}.compose .ph{flex:1;min-height:40px;font:400 14px/20px var(--font-sans);color:var(--muted-foreground)}.compose.off{opacity:.55}.chat__foot p{margin:0;font:400 12px/16px var(--font-sans);color:var(--muted-foreground)}'
  + '.chat__head .mark{display:grid;color:var(--primary-foreground)}'
  + '.askb{position:fixed;top:12px;left:50%;transform:translateX(-50%);z-index:80;width:420px;max-width:calc(100vw - 32px);display:grid;gap:var(--space-4);padding:var(--space-5);border:1px solid var(--border);border-radius:var(--radius-lg);background:var(--card);box-shadow:var(--shadow-lg)}.askb p{margin:0;font:400 14px/20px var(--font-sans)}.askb small{display:block;margin-bottom:4px;font:600 13px/18px var(--font-sans)}.askb div{display:flex;justify-content:flex-end;gap:var(--space-2)}'
  + '@media (max-width:639px){.over{padding:0;place-items:stretch}.twin{max-width:none;max-height:none;height:100vh;border:0;border-radius:0}.twin>header{padding:var(--space-4)}.twin .tbody{padding:var(--space-4) var(--space-4) 96px}.twin .two,.states,.brd,.ol{grid-template-columns:minmax(0,1fr)}.onlywide{display:none!important}.onlyphone{display:flex}.tools .uo-btn,.gtask .acts .uo-btn,.nlist .uo-btn{min-height:44px;flex:1 1 auto;width:100%}.onlyphone .uo-btn{width:auto;flex:1}.twin>header .uo-btn{min-height:44px;min-width:44px}.over .uo-dialog{min-height:100vh;border:0;border-radius:0;max-width:none;display:flex;flex-direction:column}.over .uo-dialog__body{flex:1;align-content:start}.over .uo-dialog .uo-btn{min-height:44px}.ticks .uo-choice{min-height:44px;align-items:center}.cod{width:56px;padding:0;justify-content:center}.cod span:last-child{display:none}}';
const page = (name, width, height, subtitle, body) => ({ name, group: G, width, height, subtitle, body, style: base.style + EXTRA, pre: base.pre });
const T = text => `'${String(text).replace(/'/g, '’')}'`;
const BADGE = (tone, label) => `h(U.Badge, { tone: '${tone}', dot: true }, ${T(label)})`;
const BTN = (label, { icon, about, variant = 'outline', size = 'sm' } = {}) => `h(U.Button, { size: '${size}', variant: '${variant}'${icon ? `, icon: '${icon}'` : ''}${about ? `, 'aria-label': ${T(`${label}: ${about}`)}` : ''} }, ${T(label)})`;
const MAIN = label => `h(U.Button, { key: 'a' }, ${T(label)})`;
const ICONB = (icon, label) => `h(U.Button, { size: 'sm', variant: 'ghost', icon: '${icon}', 'aria-label': ${T(label)}, title: ${T(label)} })`;
const P = (text, cls = 'cap') => `h('p', { className: '${cls}' }, ${T(text)})`;
const ALERT = (tone, title, text, actions) => `h(U.Alert, { tone: '${tone}', title: ${T(title)}${actions ? `, actions: ${actions}` : ''} }, ${T(text)})`;
const ROWS = items => `h(U.DescriptionList, { layout: 'rows', items: [${items.map(([a, b]) => `{ label: ${T(a)}, value: ${T(b)} }`).join(', ')}] })`;
const CARD = (title, body, more = '') => `h(U.Card, { title: ${T(title)}${more} }, ${body})`;
const shell = (crumbs, body) => `h(Shell, { active: 'it', sections: ADM_NAV, user: ADMIN, crumbs: [${crumbs.map(c => `{ label: ${T(c)} }`).join(', ')}] },
  ${body})`;
const STATUS = { P: ['neutral', 'Not started'], I: ['info', 'In progress'], C: ['success', 'Completed'] };
const STEP = (title, text, status, extra, acts) => `h('li', null, h('div', { className: 'top' }, h('b', null, ${T(title)}), ${BADGE(...STATUS[status])}), h('p', null, ${T(text)})${extra ? `, ${extra}` : ''}${acts ? `, h('div', { className: 'acts' }, ${acts})` : ''})`;
const CHECKLIST = (title, desc, [done, max], steps) => `h(U.Card, { title: ${T(title)}, description: ${T(desc)}, flush: true, actions: h('div', { style: { width: 150 } }, h(U.Progress, { label: 'Progress', value: ${done}, max: ${max} })) }, h('ul', { className: 'gtask' }, ${steps.join(',\n    ')}))`;
const HISTORY = items => CARD('Activity', `h(U.Timeline, { items: [${items.map(([t, b, w]) => `{ title: ${T(t)}, body: ${T(b)}, time: ${T(w)} }`).join(', ')}] })`);
const UPDATE = about => BTN('Update', { about });

// The four parts, on the step: words change with the state, not only the icon.
const PART = [['Disable the user', 'User disabled'], ['Turn off SMS', 'SMS off'], ['Turn off inbound call recording', 'Inbound call recording off'], ['Turn off outbound call recording', 'Outbound call recording off']];
const LIST = on => `h('ul', { className: 'ol' }, ${PART.map(([todo, done], i) => `h('li', { className: '${on[i] ? 'on' : ''}' }, h(U.Icon, { name: '${on[i] ? 'circle-check' : 'circle-dashed'}' }), ${T(on[i] ? done : todo)})`).join(', ')})`;
const OFFS = (on, title = 'In RingCentral') => `h('div', { className: 'offs' }, h('p', { className: 'h' }, ${T(`${title} · ${on.filter(Boolean).length} of 4 done`)}), ${LIST(on)})`;
const NONE = [0, 0, 0, 0], TWO = [1, 1, 0, 0], ALL = [1, 1, 1, 1];
const TICKS = (on, legend = 'Turned off', help = 'Completed needs all four ticked. Something that was never on counts as off.') => `h('fieldset', { className: 'ticks' }, h('legend', null, ${T(legend)}), ${['User disabled', 'SMS', 'Inbound call recording', 'Outbound call recording'].map((label, i) => `h(U.Checkbox, { label: '${label}', checked: ${!!on[i]} })`).join(', ')}, ${P(help)})`;

// The window: the task's own page, with its title in the header.
const COD = "h('button', { type: 'button', className: 'cod', 'aria-label': 'Co-driver' }, h(U.Icon, { name: 'co-driver' }), h('span', null, 'Co-driver'))";
const WIN = ({ title, badge, meta, tools = [], body, close = true, cod }) => `h('div', { className: 'twin', role: 'dialog', 'aria-modal': 'true', 'aria-label': ${T(title)} },
  h('header', null, h('div', null, h('div', { className: 'ttl' }, h('h2', null, ${T(title)}), ${badge || 'null'}), ${meta ? P(meta, 'meta') : 'null'}),
    h('div', { className: 'hacts' }, h('div', { className: 'hacts onlywide' }, ${tools.length ? tools.join(', ') : 'null'}), ${close === 'only' ? 'null' : `h('span', { className: 'onlywide' }, ${ICONB('maximize', 'Open as a page')})`}, ${ICONB('x', 'Close')})),
  h('div', { className: 'tbody' }, ${tools.length ? `h('div', { className: 'tools onlyphone' }, ${tools.join(', ')}), ` : ''}${body}))${cod ? `, ${COD}` : ''}`;
const OVER = (behind, front) => behind.replace(/\)\s*$/, `,\n  h('div', { className: 'over' }, ${front}))`);
const REFRESH = BTN('Refresh', { icon: 'refresh-cw' }), CHECK = BTN('Check now');

// Behind: the board and the list ------------------------------------------------------------------------------------------------
const BC = (kind, who, what, tone, due) => `h('div', { className: 'bcard' }, h('b', null, ${T(who)}), h('p', null, ${T(what)}), h('div', null, h(U.Badge, { tone: 'neutral' }, ${T(kind)}), ${BADGE(tone, due)}))`;
const COL = (title, cards) => `h('section', { className: 'bcol' }, h('h3', null, ${T(`${title} (${cards.length})`)}), ${cards.join(', ')})`;
const HEAD = "h(U.PageHeader, { title: 'IT tasks', description: 'Every IT task on one board.', actions: h(U.Button, { icon: 'plus', variant: 'outline' }, 'New help request') })";
const BOARD = shell(['IT', 'IT tasks'], `${HEAD},
  h('div', { className: 'brd' }, ${COL('To do', [BC('Close account', 'Riley Stone', 'Lakeside Carriers', 'warning', 'Due today'), BC('Help · Load board', 'Casey Morgan', 'DAT keeps logging me out', 'neutral', 'Due Dec 28')])}, ${COL('In progress', [BC('Removal', 'Casey Hart', 'Last day Dec 23 · Northwind Freight', 'danger', 'Overdue 1 day'), BC('Setup', 'Taylor Brooks', 'Northwind Freight', 'neutral', 'Due Dec 28')])}, ${COL('Waiting', [BC('Help · Email', 'Lee Carter', 'Did the new password work?', 'neutral', 'Due Dec 29')])}, ${COL('Done, last 7 days', [BC('Setup', 'Sky Patel', 'Northwind Freight', 'success', 'Finished')])})`);

// 1. A close request ------------------------------------------------------------------------------------------------------------
const NAME = 'Close Riley Stone’s Lakeside Carriers account', META = 'Asked by Avery Quinn on Dec 22, 2026';
const NUM_TEXT = 'Disable the RingCentral user and turn off SMS and call recording. Don’t delete it: the number stays with the disabled user.';
const request = (on, { email = 'C', number = on.some(Boolean) ? 'I' : 'P', shared = 'P', done = 1, closed, note } = {}) => `${closed ? ALERT('success', 'Finished', 'Finished Dec 24, 2026, 10:42 AM. Avery Quinn was notified and this checklist is read-only.') + ',\n  ' : ''}h('div', { className: 'two' },
    h('div', { className: 'stack' }, ${CHECKLIST('Checklist', closed ? 'Every task is finished.' : 'Finishing the last task updates their record and lets the manager know.', [done, 3], [
      STEP('Close the email', 'Archive riley@lakeside.example.test. Avery Quinn chose Archive.', email, null, closed ? null : UPDATE('Close the email')),
      STEP('Close the number', NUM_TEXT, number, note || OFFS(on), closed ? null : UPDATE('Close the number')),
      STEP('Shared passwords', 'Change any shared password sent to this email.', shared, null, closed ? null : UPDATE('Shared passwords'))])},
      ${HISTORY([...(on.some(Boolean) ? [['Task updated · Close the number · ' + (closed ? 'Completed' : 'In progress'), closed ? 'User, SMS, inbound and outbound call recording off' : 'User and SMS off', 'Dec 24, 10:31 AM']] : []), ['Request created', '', 'Dec 22']])}),
    ${CARD('Close', ROWS([['Company email', 'riley@lakeside.example.test'], ['RingCentral number', '(555) 010-0142']]))})`;
const REQ_WIN = WIN({ title: NAME, badge: BADGE('info', 'In progress'), meta: META, tools: [CHECK, REFRESH], body: request(NONE), cod: true });
const SELECT = value => `h(U.Select, { label: 'Status', options: ['Not started', 'In progress', 'Blocked', 'Completed'], value: '${value}' })`;
const NOTES = "h(U.Textarea, { label: 'Notes', optional: true, rows: 3, value: '', hint: 'Never passwords.' })";
const NUM_DIALOG = (on, status, error) => `h(U.Dialog, { title: 'Update Close the number', description: 'Riley Stone · Lakeside Carriers · (555) 010-0142', actions: [${MAIN('Save task')}] }, ${SELECT(status)}, ${TICKS(on)}, ${NOTES}${error ? `, ${ALERT('danger', 'Not saved', error)}` : ''})`;

// 2. A removal ------------------------------------------------------------------------------------------------------------------
const NROW = ({ co, as, num, body, act }) => `h('li', null, h('div', null, h('span', { className: 'co' }, ${T(co)}${as ? `, h('span', null, ${T(` · as ${as}`)})` : ''}), h('span', { className: 'nb' }, ${T(num)})), ${body}${act ? `, h('div', { className: 'tools' }, ${act})` : ''})`;
const LAKE = { co: 'Lakeside Carriers', as: 'Cody Hart', num: '(555) 010-0163 · ext. 14' }, HARBOR = { co: 'Harbor Line', num: '(555) 010-0188 · ext. 12' }, RIDGE = { co: 'Ridgeline Freight', num: '(555) 010-0119' };
const DONE_LINE = text => `h('span', { className: 'ok' }, h(U.Icon, { name: 'circle-check' }), h('span', null, ${T(text)}))`;
const RECORD = co => BTN('Record what I turned off', { about: co });
const LAKE_DONE = NROW({ ...LAKE, body: DONE_LINE('User, SMS and call recording off · Morgan Ellis · Dec 24, 9:20 AM'), act: BTN('Change', { icon: 'pen-line', about: 'what I turned off at Lakeside Carriers' }) });
const HARBOR_OPEN = NROW({ ...HARBOR, body: LIST(NONE), act: RECORD('Harbor Line') });
const RIDGE_KEPT = NROW({ ...RIDGE, body: `h('div', null, ${BADGE('warning', 'Keep open')}, h('span', { className: 'ln' }, 'Handed over to Jordan Vale. Keep the number: remove Casey’s user and give the number to Jordan’s.'))` });
const NUMS = (rows, caption) => `h('div', { className: 'nums' }, h('p', { className: 'h' }, ${T(`Numbers at other companies · ${rows.length}`)}), h('ul', { className: 'nlist' }, ${rows.join(', ')}), ${caption ? P(caption) : 'null'})`;
const RC_TEXT = 'Disable the user and turn off SMS and call recording. Don’t delete it: the number stays with the disabled user. Do the same for each number below, except one marked Keep open.';
const REMOVAL = `h('div', { className: 'two' },
    h('div', { className: 'stack' }, ${CHECKLIST('Removal checklist', 'Finishing the last task closes the request and lets the manager know.', [4, 6], [
      STEP('Google Workspace', 'Archive casey.hart@example.test. Avery Quinn chose Archive.', 'C', null, UPDATE('Google Workspace')),
      STEP('Dispatch group membership', 'Remove them from the Dispatch group.', 'C', null, UPDATE('Dispatch group membership')),
      STEP('RingCentral', RC_TEXT, 'I', `h('div', null, ${OFFS(ALL, 'Main number (555) 010-0177')}, ${NUMS([LAKE_DONE, HARBOR_OPEN, RIDGE_KEPT], 'Still to record: Harbor Line.')})`, UPDATE('RingCentral')),
      STEP('Business software', 'Remove their access to every business app they had.', 'C', null, UPDATE('Business software')),
      STEP('Shared passwords', 'Change any shared password they knew.', 'C', null, UPDATE('Shared passwords')),
      STEP('Equipment (optional)', 'Record the laptop and headset as returned.', 'P', null, UPDATE('Equipment'))])}),
    h('div', { className: 'stack' }, ${CARD('Accounts to remove', ROWS([['Company email', 'casey.hart@example.test'], ['RingCentral number', '(555) 010-0177'], ['Extension', '231'], ['RingCentral afterwards', 'User disabled · SMS and call recording off']]))}, ${CARD('Accounts at other companies', ROWS([['Lakeside Carriers', '(555) 010-0163 · ext. 14'], ['Harbor Line', '(555) 010-0188 · ext. 12'], ['Ridgeline Freight', '(555) 010-0119']]), `, description: ${T('Their numbers are in the RingCentral step.')}`)}, ${HISTORY([['Number at Lakeside Carriers: user, SMS and call recording off', 'Morgan Ellis', 'Dec 24, 9:20 AM'], ['Task updated · RingCentral', 'User, SMS, inbound and outbound call recording off', 'Dec 24, 9:12 AM'], ['Removal request created', 'Recorded by Avery Quinn', 'Dec 23']])}))`;
const REM_WIN = WIN({ title: 'Casey Hart', badge: BADGE('danger', 'Remove access'), meta: 'Left Dec 23, 2026 · Remove by end of Dec 23, 2026 · Recorded by Avery Quinn', tools: [CHECK, REFRESH], body: REMOVAL, cod: true });
const REM_OPEN = REM_WIN.replace(`, ${COD}`, '');
const OTHER_DIALOG = `h(U.Dialog, { title: 'Record what you turned off at Harbor Line', description: 'Casey Hart · (555) 010-0188 · ext. 12', actions: [${MAIN('Save')}] }, h('p', { className: 'small' }, 'Do it in Harbor Line’s RingCentral first. Nothing changes there from here.'), ${TICKS(TWO, 'Turned off', 'Completed needs all four ticked for each number. Something that was never on counts as off.')}, ${P('You can save some now and tick the rest later. You can change this until the step is completed.')})`;
const WAIT_DIALOG = `h(U.Dialog, { title: 'Update RingCentral', description: 'Casey Hart · main number (555) 010-0177', actions: [${MAIN('Save task')}] }, h(U.Select, { label: 'Status', options: ['Not started', 'In progress', 'Blocked'], value: 'In progress', hint: 'Completed comes back when each number at another company is recorded (1 left: Harbor Line). Use its button in the step.' }), ${TICKS(ALL, 'Turned off for the main number (555) 010-0177')}, ${NOTES})`;

// 3. A help request with a typed answer -------------------------------------------------------------------------------------------
const ASK = "h('div', { className: 'askb', role: 'alertdialog', 'aria-label': 'The browser asks' }, h('p', null, h('small', null, 'The browser asks'), 'Leave without sending what you typed?'), h('div', null, h(U.Button, null, 'OK'), h(U.Button, { variant: 'outline' }, 'Cancel')))";
const TICKET = () => WIN({ cod: true, title: 'H-0021', badge: `h(React.Fragment, null, ${BADGE('warning', 'Waiting for IT')}, ${BADGE('info', 'Load board')})`, meta: 'From Casey Morgan · Dispatch managers · Dec 24, 9:02 AM · Answer by Dec 28, 11:00 AM', body: `${ALERT('warning', 'Check who it is first', 'Never reset a password, unlock an account or reset two-step verification from a ticket alone. Call the number on their record, or check in person, first.')},
  h('div', { className: 'two' }, ${CARD('Conversation', `h('div', { className: 'stack' }, h('ul', { className: 'talk' }, h('li', null, h('small', null, 'Casey Morgan · 9:02 AM'), 'DAT keeps logging me out')), h(U.Textarea, { label: 'Answer', rows: 4, value: 'Hi Casey, please sign out of DAT on your other computer, then', hint: 'Sent in the chat, signed IT. Never send passwords or codes.' }), h('div', { className: 'tools' }, h(U.Button, null, 'Send'), h(U.Button, { variant: 'outline' }, 'Send and wait for them'), h(U.Button, { variant: 'ghost' }, 'Internal note')))`)},
    h('div', { className: 'stack' }, ${CARD('Who asked', ROWS([['Name', 'Casey Morgan · Staff'], ['Matched', 'Staff, connected Telegram']]))}, ${CARD('Sort and close', `h('div', { className: 'stack' }, h(U.Select, { label: 'What it’s about', options: ['Load board'], value: 'Load board' }), h(U.Button, { variant: 'outline', block: true }, 'Close request'))`)}))` });

// 4. Every other case -------------------------------------------------------------------------------------------------------------
const S = (title, body) => `h('section', null, h('h3', null, ${T(title)}), ${body})`;
const SMALL = (title, body) => WIN({ title, body, close: 'only' });
const WSTATES = shell(['IT', 'IT tasks', 'States'], `h(U.PageHeader, { title: 'The window: every other case' }), h('div', { className: 'states' },
  ${S('Loading', SMALL('Loading the task…', "h('p', { className: 'small muted', role: 'status' }, 'This can take up to a minute if the service is starting up.')"))},
  ${S('Couldn’t load', SMALL('IT task', ALERT('danger', 'The task couldn’t load', 'The service may be starting up, which can take up to a minute. Your saved work is safe. Try again in a moment.', BTN('Try again', { icon: 'refresh-cw' }))))},
  ${S('Not there any more', SMALL('This task isn’t here', "h('p', { className: 'small' }, 'It may have been removed since the list loaded. Close this and refresh the list.')"))},
  ${S('Your session ended', WIN({ title: NAME, meta: META, body: ALERT('warning', 'Your session ended. Sign in again.', 'Copy anything you have not saved before signing in. Steps you already saved are kept.', BTN('Sign in')) }))},
  ${S('The GM: read only', WIN({ title: NAME, badge: BADGE('info', 'In progress'), meta: META, body: `${ALERT('info', 'View only', 'IT keeps this checklist. You can read it; IT records the changes.')}, h('ul', { className: 'gtask' }, ${STEP('Close the number', NUM_TEXT, 'I', OFFS(TWO))})` }))},
  ${S('Someone else changed it', `h(U.Dialog, { title: 'Update Close the number', actions: [${MAIN('Reload')}] }, ${ALERT('danger', 'Not saved', 'This request changed. Reload before saving.')})`)})`);
const BOX = (title, status, extra, acts, text = NUM_TEXT) => S(title, `h(U.Card, { flush: true }, h('ul', { className: 'gtask' }, ${STEP('Close the number', text, status, extra, acts)}))`);
const NSTATES = shell(['IT', 'IT tasks', 'States'], `h(U.PageHeader, { title: 'Closing a number: every other case' }), h('div', { className: 'states' },
  ${BOX('Nothing ticked yet', 'P', OFFS(NONE), UPDATE('Close the number'))},
  ${BOX('Some saved, the rest later', 'I', OFFS(TWO), UPDATE('Close the number'))},
  ${BOX('All four: Completed', 'C', OFFS(ALL), UPDATE('Close the number'))},
  ${BOX('Completed before this was added', 'C', P('Completed before the workspace asked for each part.'))},
  ${S('Completed without all four', NUM_DIALOG(TWO, 'Completed', 'Tick each one turned off first: the user, SMS, and inbound and outbound call recording.'))},
  ${S('A page opened before the update', `h(U.Dialog, { title: 'Update Close the number', actions: [${MAIN('Reload')}] }, ${ALERT('danger', 'Not saved', 'Reload the page, then tick each one turned off.')})`)},
  ${S('Every number recorded, the step not completed yet', `h(U.Card, { flush: true }, h('ul', { className: 'gtask' }, ${STEP('RingCentral', RC_TEXT, 'I', `h('div', null, ${OFFS(ALL, 'Main number (555) 010-0177')}, ${NUMS([LAKE_DONE], 'Everything is recorded. Mark the step Completed with Update.')})`, UPDATE('RingCentral'))}))`)},
  ${S('An older page completing a removal', `h(U.Dialog, { title: 'Update RingCentral', description: 'Casey Hart · main number (555) 010-0177', actions: [${MAIN('Reload')}] }, ${ALERT('danger', 'Not saved', 'Record each number at other companies first. Reload if you don’t see them.')})`)},
  ${S('Another company’s number, before their last day', `h('ul', { className: 'nlist' }, ${NROW({ ...HARBOR, body: "h('span', { className: 'ln' }, 'Record it from Dec 31, 2026, their last day.')" })})`)},
  ${S('Another company’s number, some saved', `h('ul', { className: 'nlist' }, ${NROW({ ...HARBOR, body: LIST(TWO), act: RECORD('Harbor Line') })})`)})`);

const CHAT = phone => `h('section', { className: 'chat${phone ? ' phone' : ''}', 'aria-label': 'Co-driver' }, h('div', { className: 'chat__head' }, h('span', { className: 'mark' }, h(U.Icon, { name: 'co-driver' })), h('div', { className: 't' }, h('b', null, 'Co-driver'), h('span', null, 'Claude · suggests, you decide')), ${ICONB('rotate-ccw', 'New conversation')}, ${ICONB(phone ? 'x' : 'chevron-down', 'Close')}), h('div', { className: 'chat__ctx' }, h('div', null, h('span', { className: 'chip' }, h(U.Icon, { name: 'eye' }), h('span', null, 'Reading RingCentral (In progress)')))), h('div', { className: 'chat__body' }, h('div', { className: 'me' }, 'Where do I turn off call recording?'), h('div', { className: 'bot' }, h('p', null, 'It is in your checked guide for this step, points 3 and 4. Turn off both inbound and outbound, then tick them in Update.'))), h('div', { className: 'chat__foot' }, h('div', { className: 'compose' }, h('span', { className: 'ph' }, 'Ask about this step, or anything IT…'), h(U.Button, { size: 'sm', icon: 'send', 'aria-label': 'Ask' }))))`;

const FULL = shell(['IT', 'IT tasks', 'Riley Stone'], `h(U.PageHeader, { title: ${T(NAME)}, badge: ${BADGE('success', 'Completed')}, meta: [${T(META)}] }), ${request(ALL, { number: 'C', shared: 'C', done: 3, closed: true })}`);
module.exports = [
  page('TaskWindowBoardScreen', 1440, 1000, 'A click on a card opens the task in a window; the board stays behind it', OVER(BOARD, REQ_WIN)),
  page('NumberOffUpdateScreen', 1440, 1000, 'Close the number: Update asks for the user, SMS and both kinds of call recording. The dialog takes the task window’s place until it is saved or closed', OVER(BOARD, NUM_DIALOG(TWO, 'In progress'))),
  page('TaskWindowRemovalScreen', 1440, 1800, 'A removal in the window: the RingCentral step shows what is off for the main number and for each number at another company', OVER(BOARD, REM_WIN)),
  page('NumberOffOtherScreen', 1440, 1000, 'A number at another company: the same four ticks', OVER(BOARD, OTHER_DIALOG)),
  page('NumberOffWaitsScreen', 1440, 1000, 'The RingCentral step waits for every number: Completed isn’t offered, and Update says which is left', OVER(BOARD, WAIT_DIALOG)),
  page('TaskWindowTicketScreen', 1440, 1100, 'A help request: leaving with a typed answer asks first, with the browser’s own question, as other pages do', OVER(BOARD, `${TICKET()}, ${ASK}`)),
  page('TaskWindowCoDriverScreen', 1440, 1000, 'Co-driver open over the window: Esc closes Co-driver first, then the window', OVER(BOARD, `${REM_OPEN}, ${CHAT(false)}`)),
  page('TaskWindowFullPageScreen', 1440, 1000, 'From a Telegram link, a new tab or a refresh: the same task as a full page. Here finished, with each part recorded', FULL),
  page('TaskWindowStatesScreen', 1440, 1300, 'The window while loading, when it can’t load, not found, signed out, read only and changed by someone else', WSTATES),
  page('NumberOffStatesScreen', 1440, 1500, 'Closing a number: nothing yet, some, all, recorded before, and refused', NSTATES),
  page('TaskWindowPhoneScreen', 390, 1500, 'Phone: the window fills the screen', OVER(BOARD, REQ_WIN)),
  page('NumberOffUpdatePhoneScreen', 390, 844, 'Phone: the four ticks, 44px high', OVER(BOARD, NUM_DIALOG(TWO, 'In progress'))),
  page('TaskWindowRemovalPhoneScreen', 390, 2600, 'Phone: a removal, with the numbers at other companies stacked', OVER(BOARD, REM_WIN)),
  page('TaskWindowCoDriverPhoneScreen', 390, 844, 'Phone: Co-driver fills the screen; closing it brings the task back', OVER(BOARD, `${REM_OPEN}, ${CHAT(true)}`)),
  page('TaskWindowTicketPhoneScreen', 390, 1500, 'Phone: a help request, asking before a typed answer is lost', OVER(BOARD, `${TICKET()}, ${ASK}`)),
];
