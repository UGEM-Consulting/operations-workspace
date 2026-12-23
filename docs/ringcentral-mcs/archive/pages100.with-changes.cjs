// ARCHIVED Dec 23, 2026: not approved, not to be built. See docs/workflow/sheets/archive/section-91-ringcentral-changes.md.
// Section 89 (drawn Dec 22, 2026, for approval; rules sheet docs/workflow/sheets/section-89-ringcentral-mcs.md):
// RingCentral for other MCs' accounts, section 85's option D. Every MC has its own RingCentral account (the user, Dec 21), so
// each gets its own connection: a private JWT app made in that MC's account by its Super Admin, the credentials pasted
// here once and stored encrypted, and the same read-only checks the main account has. Follows Google's MC path (sections
// 75 and 79): a list in Settings, an Add dialog with a step-by-step guide, an account picker on the compare page.
// Built from the approved section 85 screens (pages96.cjs) and the section 78 Settings layout. Fictional MCs, people,
// example.test addresses and 555-01xx numbers only.
const p80 = require('./pages80.cjs');
const p89 = require('./pages89.cjs');
const find = (list, name) => { const p = list.find(x => x.name === name); if (!p) throw new Error('No screen ' + name); return p; };
const base = find(p80, 'GoogleCheckedSetupScreen');
const setBase = find(p89, 'SettingsGoogleMainScreen');
const G = 'RingCentral for MCs';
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
  + '@media (max-width:1023px){.opts{grid-template-columns:minmax(0,1fr)}}'
  + '@media (max-width:639px){.guide>li{grid-template-columns:24px minmax(0,1fr);gap:var(--space-2);padding:var(--space-3)}.guide .n{width:24px;height:24px}.how{padding-left:var(--space-4)}.opt dl{grid-template-columns:minmax(0,1fr)}}'
  + '.dlgover .uo-overlay,.dlgbg .uo-overlay{position:static;inset:auto;background:none;padding:0;min-height:0}.dlgbg{min-height:100vh}'
  + '.two .need li,.stack .need li{grid-template-columns:24px minmax(0,1fr);align-items:start}.two .need li>.uo-btn,.stack .need li>.uo-btn{grid-column:2;justify-self:start;width:auto}.need .uo-icon{margin-top:2px}'
  + '.grid2,.grid2f,.grid4f{align-items:end}'
  + '.rcsays{display:grid;justify-items:start;align-items:start;gap:var(--space-1)}.rcsays .uo-badge--neutral{background:var(--card)}'
  + '.uo-dl--rows dd{display:block;overflow-wrap:anywhere;margin-top:0}.uo-dl--rows .uo-dl__item{align-items:baseline}'
  + '.uo-card>.uo-card__body--flush:first-child{padding-top:0}.uo-card__actions:has(.uo-progress){margin-top:0}'
  + '.gtask .uo-disclosure summary,.gtask .uo-disclosure__body{padding-left:0;padding-right:0}'
  + '.rcnowrap{white-space:nowrap}.rccards .hd>.stack-sm{min-width:0}.rctiles{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:var(--space-3)}'
  + '.uo-dialog__foot>.uo-btn--ghost:first-child{margin-left:calc(-1 * var(--space-3))}'
  + '@media (max-width:639px){.uo-card__body--flush{padding:var(--space-3) 0 0}}';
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

// ── 0. Decision 1: a private app per MC, or one public app ─────────────────────────────────────────────────────────────
const OPT = (title, badge, rec, rows) => `h('section', { className: 'opt${rec ? ' rec' : ''}', 'aria-label': ${T(title)} },
    h('div', { className: 'row' }, ${badge}), h('h2', null, ${T(title)}),
    h('dl', null, ${rows.map(([k, v]) => `h('dt', null, ${T(k)}), h('dd', null, ${T(v)})`).join(', ')}))`;
const CHOICE = shell('settings', crumbs('Design', 'Section 89', 'How each MC connects'), `h(U.PageHeader, { title: 'RingCentral for MCs: how each account connects', description: 'A design page, not one to build. A RingCentral private app works with its own account only, so every MC needs its own app, or we publish one app that every account approves. Decision 1 in the sheet.' }),
  h('div', { className: 'opts' },
    ${OPT('A private app in each MC’s account', BADGE('success', 'Recommended'), true, [
      ['Who does what', 'Each MC’s Super Admin adds the integration user, the “Workspace read” role, a private JWT app and a JWT, as on the main account. About 20 minutes per MC, with the guide.'],
      ['RingCentral review', 'None. A private app’s credentials work at once.'],
      ['Stored here', 'Client ID, secret and JWT per MC, the secret and JWT encrypted.'],
      ['Whose rights', 'The integration user’s view-only role. A leak reaches one MC’s account, read only.'],
      ['What we build', 'Nothing new to connect: the same client as the main account, with credentials from the database.'],
      ['When it breaks', 'The JWT reaches its expiry date or is revoked. Overview says so 14 days before.']])},
    ${OPT('One public app that every account approves', BADGE('neutral', 'Not recommended'), false, [
      ['Who does what', 'We make one app once. In each MC, someone signs in to RingCentral and approves it.'],
      ['RingCentral review', 'A public app is reviewed before other accounts can use it: weeks, and a listing.'],
      ['Stored here', 'A refresh token per MC, encrypted. It lapses when unused for about a week (to verify), so a pause means signing in again.'],
      ['Whose rights', 'Whoever approved it. If that is a Super Admin, the token can do whatever the app’s permissions allow.'],
      ['What we build', 'A second way to connect: a sign-in redirect, a callback, token storage and renewal.'],
      ['When it breaks', 'The token lapses or the approval is withdrawn: somebody signs in again.']])}),
  h(U.Alert, { tone: 'info', title: 'Either way' }, 'Each MC is its own connection, with the same checks, kept fields and never-read list as the main account, and, with its own change credential, the same changes (Choose a number, recording). Disable and Enable (option B) is still a separate approval.')`);

// ── 1. Settings › RingCentral: the connections, then the main account's settings below (Google's layout) ─────────────────
// Revised after the design review (docs/reviews/section-89-ringcentral-mcs-design.md): Add in the page's title, each row one
// main button and a More menu, the main account's settings below the list, Replace as the main button when refused.
const PAGES = [['overview', 'Overview'], ['signin', 'Sign-in'], ['it', 'IT work'], ['help', 'Help requests'], ['claude', 'Claude'], ['google', 'Google Workspace'], ['ringcentral', 'RingCentral']];
const SIDE = (dot) => `h('div', { className: 'side' },
    h(U.Input, { 'aria-label': 'Search settings', icon: 'search', size: 'sm', placeholder: 'Search settings', value: '' }),
    h(U.Card, { flush: true }, h('nav', { className: 'listnav', 'aria-label': 'Settings' }, ${PAGES.map(([key, label]) => `h('a', { key: '${key}', href: '#', className: 'listnav__item${key === 'ringcentral' ? ' is-active' : ''}'${key === 'ringcentral' ? ", 'aria-current': 'page'" : ''} }, h('span', null, ${T(label)})${dot && key === 'ringcentral' ? `, h('span', { className: 'dotd', role: 'img', 'aria-label': 'Broken: needs you' })` : ''})`).join(', ')})))`;
// The settings title: an h2 with its description and, on the right, the page's one action (Google's SettingsTitle).
const LAYOUT = (crumb, title, description, content, dot, action) => shell('settings', crumbs('Admin', 'Settings', ...crumb), `h(U.PageHeader, { title: 'Settings', description: 'Workspace-wide settings. Administrators only.' }),
  h('div', { className: 'listsgrid' }, ${SIDE(dot)},
    h('div', { className: 'col' }, h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '12px', justifyContent: 'space-between', alignItems: 'flex-start' } }, h('div', { style: { minWidth: 0, flex: '1 1 320px' } }, h('h2', { style: { margin: 0, font: '600 20px/28px var(--font-sans)' } }, ${T(title)}), h('p', { className: 'foot', style: { marginTop: '4px' } }, ${T(description)}))${action ? `, ${action}` : ''}), ${content}))`);
const MORE = (who, items) => `h(U.DropdownMenu, { triggerIcon: 'ellipsis', label: ${T(`More for ${who}`)}, align: 'end', items: [${items.map(item => item === '-' ? '{ separator: true }' : `{ label: ${T(item[0])}, icon: '${item[1]}'${item[2] ? ', danger: true' : ''} }`).join(', ')}] })`;
const ROWACT = (button, who, items) => `h('div', { style: { display: 'flex', gap: '8px', justifyContent: 'flex-end' } }, ${button}, ${MORE(who, items)})`;
const MC_MORE = (main) => [['Open', 'arrow-right'], ...(main === 'test' ? [] : [['Test connection', 'refresh-cw']]), ['Replace read credentials', 'key-round'], '-', ['Remove connection', 'trash-2', true]];
const CONN = (name, secondary, state, sub, actions) => `{ c: h(U.Person, { name: ${T(name)}, secondary: ${T(secondary)} }), s: h('div', { style: { display: 'grid', gap: '4px', justifyItems: 'start' } }, ${state}, h('span', { className: 'small muted' }, ${T(sub)})), x: ${actions} }`;
const ROWS_CONN = [
  CONN('Main company', 'From the server’s settings', BADGE('success', 'Connected'), 'Checks on · read 9:12 AM', ROWACT("h(U.Button, { size: 'sm', variant: 'outline' }, 'Settings below')", 'Main company', [['Test connection', 'refresh-cw'], ['Read now', 'refresh-cw']])),
  CONN('Lakeside Carriers', 'MC 700404', BADGE('danger', 'RingCentral refused the JWT'), 'Checks paused since Dec 21, 7:00 AM', ROWACT("h(U.Button, { size: 'sm', icon: 'key-round', 'aria-label': 'Replace read credentials for Lakeside Carriers' }, 'Replace read credentials')", 'Lakeside Carriers', MC_MORE())),
  CONN('Bluebird Logistics', 'MC 700202', BADGE('success', 'Connected'), 'Checks on · read 9:12 AM · JWT expires Jan 2', ROWACT(BTN('Open', 'outline', null, ", 'aria-label': 'Open Bluebird Logistics’ connection'"), 'Bluebird Logistics', MC_MORE().slice(1))),
  CONN('Ridgeline Freight', 'MC 700505', BADGE('neutral', 'Not tested'), 'Checks off', ROWACT("h(U.Button, { size: 'sm', icon: 'refresh-cw', 'aria-label': 'Test connection for Ridgeline Freight' }, 'Test connection')", 'Ridgeline Freight', MC_MORE('test')))];
const ADD_BTN = (disabled) => `h(U.Button, { icon: 'plus'${disabled ? ', disabled: true' : ''} }, 'Add an MC’s RingCentral account')`;
const DANGER = (description, rows) => `h('section', { className: 'dz', 'aria-label': 'Danger zone' }, h('div', { className: 'dz__head' }, h('h2', null, 'Danger zone'), h('p', null, ${T(description)})),
      ${rows.map(([title, text, button]) => `h('div', { className: 'dz__row' }, h('div', { className: 'dz__text' }, h('b', null, ${T(title)}), h('p', null, ${T(text)})), ${BTN(button, 'destructive')})`).join(',\n      ')})`;
// The main account's settings, as built in section 85, now below the list (its Only-the-main-company alert goes).
const MAIN_SETTINGS = `h('section', { 'aria-labelledby': 'rc-main', className: 'stack' }, h('h2', { id: 'rc-main', style: { margin: 0, font: '600 16px/24px var(--font-sans)' } }, 'Main company'),
      h(U.Card, { title: 'Checks', description: 'Reads RingCentral every hour from 7 AM to 7 PM Eastern and when a checklist opens. The read app never changes RingCentral.', actions: ${BTN('Test connection', 'outline', 'refresh-cw')} },
        h('div', { className: 'switches' }, ${SW('Read-only checks', 'Shows what RingCentral says on IT’s checklists and in Compared with RingCentral. Turning it off empties the stored copy of RingCentral’s users and the marks made on it, and turns the main company’s changes off; it asks first.', true)})),
      h(U.Disclosure, { title: 'Technical details', summary: 'The read app, the integration user, what it keeps' }, h('p', { className: 'small muted' }, 'As section 85: the read credential in the server’s settings, never shown here.')),
      h(U.Card, { title: 'Changes', description: 'Add to RingCentral, Choose a number and Change recording on IT’s setup and removal checklists, with the main company’s change credential (server settings).', actions: ${BTN('Test changes', 'outline', 'refresh-cw')} }, h(U.DescriptionList, { layout: 'rows', items: [{ label: 'Change credential', value: 'In the server’s settings · JWT expires Mar 22, 2027' }, { label: 'Last test', value: 'Today 9:00 AM: passed · plan Advanced · callers told on inbound and outbound calls' }] })),
      ${DANGER('Turning changes on needs a passed Test changes and your authenticator code; off never asks for a code.', [['Changes in RingCentral', 'On for the main company’s people.', 'Turn off…']])})`;
const LIST_BODY = (table, extra = '') => `${extra}h(U.Card, { title: 'Connections', description: 'A number is compared with the account it is in. Numbers at an MC with no connection are checked by hand.', flush: true }, ${table}),
    h('p', { className: 'small', style: { margin: 0 } }, h('a', { href: '#' }, 'How to connect an MC’s RingCentral account')),
    ${MAIN_SETTINGS},
    h(U.Disclosure, { title: 'Why one app per MC, and where credentials live' }, h('p', { className: 'small muted' }, 'A RingCentral private app works only with the account it was made in, so each MC makes its own, used by its own view-only integration user. A leaked credential then reaches one MC’s account, read only. The main account’s credentials stay in the server’s settings; an MC’s secret and JWT are pasted here once, stored encrypted and never shown again.'))`;
const TABLE = (rows) => `h(U.Table, { caption: 'RingCentral connections', columns: [{ key: 'c', label: 'Account' }, { key: 's', label: 'State' }, { key: 'x', label: 'Actions', srOnly: true, align: 'right' }], rows: [${rows.join(',\n          ')}] })`;
const LIST_DESC = 'One connection per RingCentral account: the main company’s and each MC’s own. Checks only read; changes happen only when IT presses a button on a checklist (Changes, on each connection).';
const LIST = LAYOUT(['RingCentral'], 'RingCentral', LIST_DESC, LIST_BODY(TABLE(ROWS_CONN)), true, ADD_BTN(false));
// After Remove: back on the list, focus on its heading, one status line.
const LIST_REMOVED = LAYOUT(['RingCentral'], 'RingCentral', LIST_DESC, LIST_BODY(TABLE(ROWS_CONN.filter(row => !row.includes('Bluebird'))), `h('p', { className: 'rcstatus', role: 'status' }, 'Bluebird Logistics’ connection was removed. Delete its app and JWT in Bluebird’s developer console too.'),
    `), true, ADD_BTN(false));
// The list's own states: no encryption key, no MC yet.
const LIST_NOKEY = LAYOUT(['RingCentral'], 'RingCentral', LIST_DESC, LIST_BODY(`h('div', null, ${TABLE([ROWS_CONN[0]])}, h('p', { className: 'small muted', style: { margin: 0, padding: '12px 20px' } }, 'No MC accounts yet.'))`, `h(U.Alert, { tone: 'info', title: 'Adding an MC needs an encryption key' }, 'Add RINGCENTRAL_KEYS_ENCRYPTION_KEY in the API’s settings first: 32 random bytes, different from every other key. The main company’s account works without it.'),
    `), false, ADD_BTN(true));

// ── 2. Add an MC’s RingCentral account: step 1, the guide (the built main-account guide’s words, per MC) ──────────────────
const WHERE = { admin: ['neutral', 'Admin Portal · Super Admin'], devme: ['info', 'Developer console · as yourself'], devit: ['info', 'Developer console · as UGEM Workspace'], here: ['neutral', 'Here, in the workspace'] };
const HOW = (n, title, open, clicks) => `h(U.Disclosure, { title: 'How to do it', 'aria-label': ${T(`How to do step ${n}: ${title}`)}, defaultOpen: ${open} },
          h('ol', { className: 'how' }, ${clicks.map(click => `h('li', ${click.startsWith('~') ? "{ className: 'hw-note' }" : 'null'}, ${rich(click.replace(/^~/, ''))})`).join(', ')}))`;
const STEP = (n, title, where, line, open, clicks, here = false) => `h('li', ${here ? "{ className: 'here' }" : 'null'},
        h('span', { className: 'n' }, '${n}'),
        h('div', null,
          h('div', { className: 't' }, h('b', null, ${T(title)}), h(U.Badge, { tone: '${WHERE[where][0]}' }, ${T(WHERE[where][1])})),
          h('p', { className: 'gl' }, ${rich(line)}),
          ${HOW(n, title, open, clicks)}))`;
const steps = (open, mc) => [
  STEP(1, `Sign in to ${mc}’s own RingCentral account`, 'admin',
    'Everything below happens in that one account, never the main company’s.', open.includes(1), [
      'Open **service.ringcentral.com** and sign in as a Super Admin of that account.',
      `Check the company name and main number at the top: they must be ${mc}’s. An app made in another account is refused here.`]),
  STEP(2, 'Create the role “Workspace read”', 'admin',
    'Developer Portal Access and Third Party Apps, nothing that changes users. The app acts with this role, so it is the real limit.', open.includes(2), [
      '**Users › Roles** › **New role**, or copy **Standard** and remove everything.',
      'Name: `Workspace read`. Allow **Developer Portal Access** and **Third Party Apps**. Nothing that edits, adds, deletes or manages users, and no access to settings, billing, call logs or recordings.',
      '~The same role as on the main company’s account. Test connection warns if it can do more than read.']),
  STEP(3, 'Add the integration user “UGEM Workspace”', 'admin',
    'Not a person and never a Super Admin. It needs no phone number.', open.includes(3), [
      '**Users › Users with extension › Add user**. Name: `UGEM Workspace`. Email: a mailbox IT reads. If a licence is needed, use a spare one.',
      'Give it the role **Workspace read** only. Set its password and sign in once, so it is activated.']),
  STEP(4, 'Create a private app', 'devme',
    'Server-only, JWT auth, this account only, and the Read Accounts permission only.', open.includes(4), [
      'Open **developers.ringcentral.com**, signed in as yourself in this account.',
      '**Console › Apps › Register app › REST API app**. Name: `UGEM Workspace read`.',
      'Auth: **JWT auth flow**. Platform: **Server-only (no UI)**. Who will use it: **Private: only my own account**. Permissions: **Read Accounts** only. **Create**.',
      'Keep its **Credentials** tab open: step 6 needs the Client ID and Client secret.']),
  STEP(5, 'Signed in as UGEM Workspace, make a JWT for that app', 'devit',
    'The app acts as the user who made the JWT, so that user’s role is the real limit. Give it an expiry date: a JWT never expires unless you set one.', open.includes(5), [
      'Sign in to **developers.ringcentral.com** as UGEM Workspace. **Profile › Credentials › Create JWT**.',
      'Label: `UGEM Workspace`. Expiry: a date about 90 days ahead. Apps: **Only specific apps of my choice**, and paste the app’s Client ID.',
      'Copy the JWT now: it isn’t shown again. Paste it here yourself the same day, or share it through a password manager. Never by email or Telegram.',
      '~On staging: make a separate app and JWT for staging, and add a test user to this account with a made-up name, such as `Workspace Test Ridgeline`. Staging reads only that user.']),
  STEP(6, 'Then here: add the credentials and test', 'here',
    'Each part waits for the one before it, and each says what is missing.', open.includes(6), [
      '**Next: the read credentials** › Client ID, Client secret, JWT and your authenticator code › **Save and test**. The MC’s page opens with the result.',
      'The test passes › on that page turn on **Read-only checks** and **Save changes**. Then **Read Ridgeline now**: the number of users should look right.',
      '~If the test fails: **Signed in** failed → the JWT or client was copied wrong, the JWT is for another app, or it expired (steps 4–5). **Read users** failed → the role can’t view users, or the app lacks Read Accounts (steps 2 and 4). **Another account** → the app was made in the wrong account (step 1). **More than read** → remove the extra permissions from Workspace read (step 2); the checks work either way.'], true)];
const GUIDE = (open, mc) => `h('ol', { className: 'guide', 'aria-label': ${T(`Steps to connect ${mc}’s RingCentral account`)} },
      ${steps(open, mc).join(',\n      ')})`;
const ADD = (open) => `h('div', { className: 'dlgbg' }, h(U.Dialog, { title: 'Add an MC’s RingCentral account', size: 'lg', description: 'Do these in the MC’s RingCentral first, in this order. Nothing here reaches RingCentral yet.', actions: h(U.Button, { iconRight: 'arrow-right' }, 'Next: the read credentials') },
    h('div', { className: 'stack' },
      h(U.Stepper, { compact: true, steps: ['Set up in RingCentral', 'Credentials'], current: 0 }),
      h(U.Select, { label: 'MC', value: 'r', width: 'full', options: [{ value: 'r', label: 'Ridgeline Freight · MC 700505' }, { value: 'p', label: 'Pinecrest Logistics · MC 700606' }], hint: 'One connection per MC. MCs that already have one aren’t listed. Its numbers are matched by its Google domain and the accounts recorded at it.' }),
      h('p', { className: 'intro' }, 'You need a Super Admin of that MC’s RingCentral account. About 20 minutes the first time. Open each step’s How to do it for the exact clicks.'),
      ${GUIDE(open, 'Ridgeline')},
      h(U.Alert, { tone: 'info', title: 'Nothing changes in RingCentral' }, 'The app can only read. It reads every user in Ridgeline’s account, people who don’t work with us included; they show only as Nobody here. Checks stay off until the test passes and you turn them on.'))))`;

// ── 3. Step 2: the credentials and a fresh code; a refusal keeps what was typed ───────────────────────────────────────────
const CREDS = (refused) => `h('div', { className: 'dlgbg' }, h(U.Dialog, { title: 'Ridgeline Freight: read credentials', size: 'lg', description: 'The secret and JWT are stored encrypted and never shown again.', footerStart: h(U.Button, { variant: 'ghost', icon: 'arrow-left' }, 'Back'), actions: h(U.Button, { icon: 'lock' }, 'Save and test') },
    h('div', { className: 'stack' },
      h(U.Stepper, { compact: true, steps: ['Set up in RingCentral', 'Credentials'], current: 1 }),${refused ? `
      h(U.Alert, { tone: 'danger', title: 'Not saved', role: 'alert' }, 'That Client ID is already used by another connection. Nothing was stored and your code wasn’t used.'),` : ''}
      h('div', { className: 'grid2' },
        h(U.Input, { label: 'Client ID', value: 'rT8kQ2…example', ${refused ? "error: 'That Client ID is already used by another connection. Make a new app in Ridgeline’s own RingCentral account (steps 4–5).', 'aria-invalid': true" : "hint: 'From the app’s Credentials tab (step 4).'"} }),
        h(U.Input, { label: 'Client secret', type: 'password', value: '••••••••••••••••', hint: 'Same tab.' })),
      h(U.Textarea, { label: 'JWT', rows: 4, ${refused ? "value: 'eyJraWQiOiJ…'" : "placeholder: 'eyJraWQiOi…'"}, hint: 'Made in step 5 for this app, with an expiry date.' }),
      h(U.CodeInput, { label: 'Your authenticator code', length: 6 }),
      h('p', { className: 'small muted', style: { margin: 0 } }, 'On staging a fourth field, Test users’ emails, is required: staging reads only them.'))))`;

// ── 4. One MC’s connection (Google's MC page: Test and More in the title, Remove alone in the Danger zone) ────────────────
const TECH = (mc, refused) => `h(U.Disclosure, { title: 'Technical details', summary: 'The app, the integration user, the credentials, what it keeps' }, h(U.DescriptionList, { layout: 'rows', items: [
      { label: 'App', value: 'UGEM Workspace read (private, server only), in ${mc}’s developer console · Client ID rT8kQ2…example' },
      { label: 'Account', value: '${mc}’s RingCentral account (its id is checked by each test)' },
      { label: 'Signs in as', value: 'The integration user “UGEM Workspace” in ${mc}’s account, with the role “Workspace read”' },
      { label: 'Read credential', value: 'Secret and JWT stored encrypted, never shown · added Dec 3, 2026 by Morgan Ellis · JWT ${refused ? 'refused Dec 21' : 'expires Jan 2, 2027; Overview reminds you 14 days before'}' },
      { label: 'Whose numbers', value: 'People with a ${mc.toLowerCase()}.example.test company email, and accounts recorded at ${mc}' },
      { label: 'Keeps', value: 'Each user’s name, email, extension and status, and their direct numbers. The rest is dropped before saving' },
      { label: 'Never reads', value: 'Calls, recordings, voicemail, SMS, contacts, presence, devices, emergency addresses, forwarding' },
      { label: 'The read app changes', value: 'Nothing in RingCentral; changes use the change credential below' }] }))`;
const MC_ACTIONS = (refused) => `h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap' } }, ${refused ? `h(U.Button, { icon: 'key-round' }, 'Replace read credentials'), h(U.Button, { variant: 'outline', icon: 'refresh-cw' }, 'Test connection')` : `h(U.Button, { variant: 'outline', icon: 'refresh-cw' }, 'Test connection')`}, ${refused ? 'null' : "h(U.DropdownMenu, { triggerIcon: 'ellipsis', label: 'More', align: 'end', items: [{ label: 'Replace read credentials', icon: 'key-round' }] })"})`;
// An MC's Changes card: its own change credential, with Replace and Remove on the card's own More menu.
const MC_CHANGES = (state) => state === 'on'
  ? `h(U.Card, { title: 'Changes', description: 'Add to RingCentral, Choose a number and Change recording on IT’s checklists for Bluebird’s people, with Bluebird’s own change credential, “UGEM Workspace Change”, made in Bluebird’s account.', actions: h('div', { style: { display: 'flex', gap: '8px' } }, ${BTN('Test changes', 'outline', 'refresh-cw')}, h(U.DropdownMenu, { triggerIcon: 'ellipsis', label: 'More for the change credential', align: 'end', items: [{ label: 'Replace change credential', icon: 'key-round' }, { separator: true }, { label: 'Remove change credential', icon: 'trash-2', danger: true }] })) }, h(U.DescriptionList, { layout: 'rows', items: [{ label: 'Change credential', value: 'Stored encrypted · added Dec 22 by Morgan Ellis · JWT expires Mar 22, 2027' }, { label: 'Last test', value: 'Today 9:05 AM: passed · plan Advanced · callers told on inbound and outbound calls' }] }))`
  : `h(U.Card, { title: 'Changes', description: 'Off. Add to RingCentral, Choose a number and Change recording for Bluebird’s people need Bluebird’s own change credential.', actions: h(U.Button, { size: 'sm', icon: 'plus' }, 'Add the change credential') }, h('ol', { className: 'bullets small' },
        h('li', null, 'In Bluebird’s Admin Portal, a Super Admin adds a user “UGEM Workspace Change” with the role “Workspace change”: view and add users, edit company phone numbers, call recording. Never an administrator role. Then ask RingCentral support to grant Edit Accounts and NumberLookup to the change app (step 2).'),
        h('li', null, 'As yourself, in Bluebird’s developer console, a private server-only app named “UGEM Workspace Change” with JWT auth, Read Accounts and Edit Accounts. Not the read app.'),
        h('li', null, 'Signed in as “UGEM Workspace Change”, a JWT for that app only, with an expiry date.'),
        h('li', null, 'Add the change credential here, then Test changes, then turn changes on in the Danger zone.')))`;
const MC_PAGE = (dialog, statusLine, changes = 'on') => {
  const body = LAYOUT(['RingCentral', 'Bluebird Logistics'], 'Bluebird Logistics · MC 700202', 'Connected · last test Dec 22, 9:00 AM, everything passed · last read 9:12 AM, 23 users.', `h('a', { href: '#', className: 'back' }, h(U.Icon, { name: 'chevron-left' }), 'RingCentral'),
    h(U.Card, { title: 'Checks', description: 'Reads Bluebird’s RingCentral every hour from 7 AM to 7 PM Eastern and when a checklist opens.', actions: ${BTN('Read Bluebird now', 'outline', 'refresh-cw')} },
      h('div', { className: 'switches' }, ${SW('Read-only checks', 'Shows what Bluebird’s RingCentral says on IT’s checklists and in Compared with RingCentral. Turning it off empties Bluebird’s stored copy and the marks made on it, and turns its changes off; it asks first.', true)}),
      h('p', { className: 'rcstatus', role: 'status', style: { marginTop: '12px' } }, ${T(statusLine || '')})),
    ${TECH('Bluebird')},
    ${MC_CHANGES(changes)},
    ${DANGER('Changes, and removing, each ask first. Turning changes on needs a passed Test changes and your authenticator code.', [
      changes === 'on' ? ['Changes in RingCentral', 'On: Add to RingCentral, Choose a number and Change recording for Bluebird’s people. Turning off never asks for a code.', 'Turn off…'] : ['Changes in RingCentral', 'Off: add Bluebird’s change credential and pass Test changes first.', 'Turn on…'],
      ['Remove this connection', 'Bluebird’s numbers go back to checked by hand. Its stored read, marks and both credentials are deleted; who added and removed it stays.', 'Remove connection…']])}`, false, MC_ACTIONS(false));
  return dialog ? withDialog(body, dialog) : body;
};
const CHANGE_CREDS = (refused) => `h(U.Dialog, { title: 'Bluebird Logistics: change credential', size: 'lg', description: 'The change app’s Client ID, secret and JWT, made in Bluebird’s account. The secret and JWT are stored encrypted and never shown again.', actions: h(U.Button, { icon: 'lock' }, 'Save and test changes') },
    h('div', { className: 'stack' },${refused ? `
      h('div', { role: 'alert' }, h(U.Alert, { tone: 'danger', title: 'Not saved' }, 'That Client ID is already used. The change credential needs its own app, made by UGEM Workspace Change. Nothing was stored and your code wasn’t used.')),` : ''}
      h('div', { className: 'grid2' },
        h(U.Input, { label: 'Change app’s Client ID', value: '${refused ? 'rT8kQ2…example' : 'zC5nW1…example'}'${refused ? ", error: 'This is Bluebird’s read app. Use the change app’s Client ID.', 'aria-invalid': true" : ", hint: 'From the change app’s Credentials tab.'"} }),
        h(U.Input, { label: 'Change app’s Client secret', type: 'password', value: '••••••••••••••••' })),
      h(U.Textarea, { label: 'Change JWT', rows: 3, placeholder: 'eyJraWQiOi…', hint: 'Made signed in as UGEM Workspace Change, for the change app only, with an expiry date.' }),
      h(U.CodeInput, { label: 'Your authenticator code', length: 6 }),
      h('p', { className: 'small muted', style: { margin: 0 } }, 'On staging two more fields are required: Test users’ emails and Test numbers. Staging changes only those users, with only those numbers.')))`;
const TEST_OK = `h(U.Dialog, { title: 'Test connection: Bluebird Logistics', description: 'Asked Bluebird’s RingCentral as its integration user, today 9:00 AM. Nothing was changed.', cancelLabel: 'Close' },
    h('ul', { className: 'rcscopes' },
      ${SCOPE('ok', 'Signed in to RingCentral', 'JWT accepted for Bluebird’s own app · expires Jan 2, 2027')},
      ${SCOPE('ok', 'Bluebird’s own account', 'Not the main company’s account, nor another MC’s')},
      ${SCOPE('ok', 'Read users', '23 users (call queues and other kinds are skipped)')},
      ${SCOPE('ok', 'Read direct numbers', '21 numbers on users · 2 company numbers')},
      ${SCOPE('ok', 'Only the fields we keep', 'Contact details are dropped before saving; calls, messages and recordings are never asked for')},
      ${SCOPE('wa', 'The integration user can do more than read', 'Its role can also edit users. Remove that from Workspace read in Bluebird’s Admin Portal (step 2 of the guide); the checks work either way.')}),
    h('p', { className: 'small muted', style: { margin: 0 } }, 'Checks are on.'))`;
// A first test that failed: the connection is saved as Not tested; each failed line names the guide step.
const RIDGE_PAGE = (dialog) => withDialog(LAYOUT(['RingCentral', 'Ridgeline Freight'], 'Ridgeline Freight · MC 700505', 'RingCentral refused the JWT · credentials added today 9:30 AM by Morgan Ellis.', `h('a', { href: '#', className: 'back' }, h(U.Icon, { name: 'chevron-left' }), 'RingCentral'),
    h(U.Alert, { tone: 'danger', title: 'RingCentral refused Ridgeline’s JWT' }, 'Nothing is read until new read credentials pass the test. Check steps 4–5 of the guide, then replace them.', h('div', { style: { marginTop: '8px' } }, h(U.Button, { size: 'sm', icon: 'key-round' }, 'Replace read credentials'))),
    h(U.Card, { title: 'Checks', description: 'Turns on after Test connection passes.' }, h('div', { className: 'switches' }, ${SW('Read-only checks', 'Turns on after Test connection passes.', false, ', disabled: true')})),
    ${TECH('Ridgeline', true)}`, true, MC_ACTIONS(true)), dialog);
const TEST_FAIL = `h(U.Dialog, { title: 'Test connection: Ridgeline Freight', description: 'Saved. Asked Ridgeline’s RingCentral today 9:30 AM. Nothing was changed.', cancelLabel: 'Close' },
    h('ul', { className: 'rcscopes' },
      ${SCOPE('no', 'Signed in to RingCentral', 'RingCentral refused the JWT. It may be for another app, copied wrong, or expired. See steps 4–5 of the guide, then Replace read credentials on this page.')},
      ${SCOPE('todo', 'Not tried: Read users and direct numbers', 'They run once signing in works.')}),
    h('p', { className: 'small muted', style: { margin: 0 } }, 'The connection shows RingCentral refused the JWT until new read credentials pass. A failure after signing in leaves it Not tested.'))`;
// Lakeside: credentials refused. Replace read credentials is the page’s main button and sits in the alert.
const REFUSED_PAGE = LAYOUT(['RingCentral', 'Lakeside Carriers'], 'Lakeside Carriers · MC 700404', 'RingCentral refused the JWT · since Dec 21, 7:00 AM · last good read Dec 21, 6:12 AM.', `h('a', { href: '#', className: 'back' }, h(U.Icon, { name: 'chevron-left' }), 'RingCentral'),
    h(U.Alert, { tone: 'danger', title: 'RingCentral refused Lakeside’s JWT' }, 'Lakeside’s checks are paused, and its numbers show “Checked by hand” on checklists until new read credentials pass the test. Make a new JWT for UGEM Workspace in Lakeside’s developer console, then replace it here. The stored copy is emptied after 30 days without a good read (Jan 20).', h('div', { style: { marginTop: '8px' } }, h(U.Button, { size: 'sm', icon: 'key-round' }, 'Replace read credentials'))),
    h(U.Card, { title: 'Checks' }, h('div', { className: 'switches' }, ${SW('Read-only checks', 'Paused while RingCentral refuses the JWT. Resumes by itself after a passed test.', true)})),
    ${TECH('Lakeside', true)},
    ${DANGER('Removing deletes both credentials and Lakeside’s stored read. It asks first.', [['Remove this connection', 'Lakeside’s numbers go back to checked by hand.', 'Remove connection…']])}`, true, MC_ACTIONS(true));
const REPLACE = `h(U.Dialog, { title: 'Replace read credentials for Lakeside Carriers', description: 'RingCentral refused the stored JWT at 7:00 AM on Dec 21. Usually it reached its expiry date or was revoked in Lakeside’s developer console.', actions: h(U.Button, { icon: 'lock' }, 'Replace and test') },
    h('div', { className: 'stack' },
      h(U.Input, { label: 'Client ID', value: 'mW4pZ9…example', hint: 'The same app’s, unless you made a new one.' }),
      h(U.Input, { label: 'Client secret', type: 'password', optional: true, hint: 'Leave empty to keep the stored one.' }),
      h(U.Textarea, { label: 'New JWT', rows: 3, placeholder: 'eyJraWQiOi…', hint: 'Step 5 of the guide: limited to this app, with an expiry date.' }),
      h(U.CodeInput, { label: 'Your authenticator code', length: 6 }),
      h(U.Alert, { tone: 'info', title: 'What happens' }, 'The old JWT, and the old secret if you enter a new one, are deleted here at once. Lakeside then shows as Not tested until the test passes. Revoke the old JWT in Lakeside’s developer console too.')))`;
// Remove, over the connection's own page: what goes, what stays, the MC's name typed (Google asks for its domain), no code.
const REMOVE = `h(U.Dialog, { title: 'Remove Bluebird Logistics’ connection?', tone: 'danger', description: 'Its numbers go back to Checked by hand on checklists and Not checked in Compared with RingCentral.', actions: h(U.Button, { variant: 'destructive', icon: 'trash-2', disabled: true }, 'Remove connection') },
    h('div', { className: 'stack' },
      h('ul', { className: 'bullets small' },
        h('li', null, 'Deleted now: the client secret and JWT, the latest read of Bluebird’s 23 users and 23 numbers, and 1 mark as known.'),
        h('li', null, 'Kept: the MC, who added and removed this connection, and when. Nothing changes in RingCentral: delete the app and the JWT in Bluebird’s developer console too.')),
      h(U.Input, { label: 'Type Bluebird Logistics to confirm', value: '', hint: 'Remove connection waits until it matches.' })))`;

// ── 5. States of a connection, and Overview ────────────────────────────────────────────────────────────────────────────
const ST = (title, badge, text) => `h('div', null, h('h3', null, ${T(title)}), h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' } }, ${badge}), h('p', { className: 'small muted', style: { margin: '6px 0 0' } }, ${T(text)}))`;
const NEED = (icon, tone, title, text, button, label) => `h('li', null, h(U.Icon, { name: '${icon}', className: '${tone}' }), h('div', null, h('b', null, ${T(title)}), h('span', null, ${T(text)})), ${BTN(button, 'outline', null, `, 'aria-label': ${T(label)}`)})`;
const STATES = shell('settings', crumbs('Design', 'Section 89', 'Connection states'), `h(U.PageHeader, { title: 'An MC’s RingCentral connection: its states', meta: ['A design page: what the list, the MC’s page and Overview show'] }),
  h('div', { className: 'two' },
    h(U.Card, null, h('div', { className: 'states' },
      ${ST('Not tested', BADGE('neutral', 'Not tested'), 'Credentials saved, checks off. Test connection is the row’s main button, Open and Remove in its More menu.')},
      ${ST('Connected, checks off', `${BADGE('success', 'Connected')}, h('span', { className: 'small muted' }, 'Checks off')`, 'The last test passed. Turn on Read-only checks on the MC’s page and Save changes, as everywhere in Settings.')},
      ${ST('Connected, checks on', `${BADGE('success', 'Connected')}, h('span', { className: 'small muted' }, 'Checks on · read 9:12 AM')`, 'Read hourly with its own lease, and its own line on System health: RC_READ · Bluebird.')},
      ${ST('Credentials refused', `${BADGE('danger', 'RingCentral refused the JWT')}, ${BADGE('danger', 'RingCentral refused the client ID or secret')}`, 'Each with its own words, since the fix differs. Checks pause; the switch stays on and resumes after Replace read credentials and a passed test. Replace read credentials becomes the row’s and the page’s main button. A mark in the Settings list.')},
      ${ST('JWT expiring', BADGE('warning', 'JWT expires Jan 2'), 'From 14 days before the date in the JWT itself, under the row’s state and on Overview. Danger once it has passed: “JWT expired Jan 2”.')},
      ${ST('Can’t reach RingCentral', BADGE('warning', 'Couldn’t read since 9:12 AM'), 'Shows that read; tries again in 15 minutes. Checklist lines say “as of 9:12 AM”.')},
      ${ST('Removed', BADGE('neutral', 'Not listed'), 'Kept as history only. Adding the MC again starts at Not tested.')})),
    h('div', { className: 'stack' },
      h(U.Card, { title: 'On Overview, under Needs you', flush: true }, h('ul', { className: 'need' },
        ${NEED('circle-alert', 'd', 'RingCentral refused Lakeside’s JWT', 'Lakeside’s numbers are checked by hand until new read credentials pass the test. Since Dec 21, 7:00 AM.', 'Replace read credentials', 'Replace read credentials for Lakeside Carriers')},
        ${NEED('circle-alert', 'd', 'RingCentral refused Cedar Line’s client ID or secret', 'Check them against the app in Cedar Line’s developer console, then replace them.', 'Replace read credentials', 'Replace read credentials for Cedar Line Carriers')},
        ${NEED('circle-alert', 'd', 'RingCentral refused Lakeside’s change sign-in', 'Add to RingCentral, Choose a number and Change recording for Lakeside’s people are hidden until an administrator runs Test changes on Lakeside’s page in Settings › RingCentral. The checks still run.', 'Open Lakeside’s connection', 'Open Lakeside Carriers’ connection')},
        ${NEED('triangle-alert', 'w', 'Bluebird’s RingCentral JWT expires Jan 2', 'Make a new one in Bluebird’s developer console and replace it before then.', 'Open Bluebird’s connection', 'Open Bluebird’s connection')})),
      ${NOTE('Who sees MC connections', 'Administrators. The emergency administrator sees only the main company’s settings, as today; MC connections answer 404 for them, as Google’s MC connections do.')},
      ${NOTE('Every MC already connected', 'Add is disabled, as on Google’s page, with “Every MC in Lists has a RingCentral connection.” under the list.')}))`);

// ── 6. IT’s checklist: the line names the MC’s account ─────────────────────────────────────────────────────────────────
const STATUS = { C: ['success', 'Completed'], I: ['info', 'In progress'], P: ['neutral', 'Not started'] };
const TASK = (title, text, status, says) => `h('li', null, h('div', { className: 'top' }, h('b', null, ${T(title)}), ${BADGE(...STATUS[status])}), h('p', null, ${T(text)})${says ? `, h('div', { className: 'rcsays' }, ${says})` : ''},
    h('div', { className: 'acts' }, ${BTN('Update')}))`;
const SETUP = shell('it', crumbs('IT', 'IT tasks', 'Riley Stone'), `h(U.PageHeader, { title: 'Riley Stone', badge: ${BADGE('warning', 'Setup due Dec 23')}, meta: ['Dispatcher · Bluebird Logistics · Green team'], actions: [h(U.Button, { key: 'c', variant: 'outline', icon: 'refresh-cw' }, 'Check Google and RingCentral now'), h(U.Button, { key: 'r', variant: 'ghost' }, 'Refresh')] }),
  h('p', { className: 'rcstatus', role: 'status' }, 'Checked 9:12 AM: Bluebird’s Google and RingCentral match this checklist.'),
  h('div', { className: 'two' },
    h(U.Card, { title: 'Setup checklist', description: 'What Google and RingCentral say shows under their steps. It never completes a step by itself.', flush: true, actions: h('div', { style: { width: 176 } }, h(U.Progress, { label: 'Progress', value: 3, max: 6 })) },
      h('ul', { className: 'gtask' },
        ${TASK('Google Workspace', 'Create riley.stone@bluebird.example.test and record it.', 'C', SAYS('success', 'Confirmed in Bluebird’s Google', 'active · checked 9:12 AM'))},
        ${TASK('RingCentral', 'Set up a user, number and extension in Bluebird’s RingCentral, then record them.', 'C', SAYS('success', 'Confirmed in Bluebird’s RingCentral', '(555) 010-0152 on ext. 118, enabled · checked 9:12 AM'))},
        ${TASK('SMS', 'Turn on SMS for the number.', 'C')},
        ${TASK('Call recording', 'Turn on inbound and outbound recording.', 'P')},
        ${TASK('Approved business software', 'Load board seats and approved apps.', 'P')},
        ${TASK('Equipment (optional)', 'Laptop and headset, or Not needed.', 'P')})),
    h('div', { className: 'stack' },
      h(U.Card, { title: 'Accounts' }, h(U.DescriptionList, { layout: 'rows', items: [{ label: 'Company email', value: 'riley.stone@bluebird.example.test' }, { label: 'RingCentral number', value: '(555) 010-0152 · ext. 118' }, { label: 'In RingCentral', value: 'Bluebird’s account · enabled · checked 9:12 AM' }] })),
      h(U.Card, { title: 'The same line at other MCs' }, h('div', { className: 'states' },
        h('div', null, h('h3', null, 'No connection'), h('div', { className: 'rcsays' }, ${SAYS('neutral', 'Checked by hand', 'Pinecrest’s RingCentral isn’t connected')})),
        h('div', null, h('h3', null, 'Credentials refused'), h('div', { className: 'rcsays' }, ${SAYS('neutral', 'Checked by hand', 'RingCentral refused Lakeside’s JWT on Dec 21')})),
        h('div', null, h('h3', null, 'Not recorded yet (Use these)'), h('div', { className: 'rcsays' }, ${SAYS('info', 'Found in Bluebird’s RingCentral', 'by the company email, ext. 118, enabled; no number recorded here')})))),
      ${NOTE('Which account', 'The one whose read has the number. Before it is recorded: the MC of their account at another company, then the MC whose Google domain is their company email’s. Otherwise Checked by hand.')}))`);

// ── 7. Compared with RingCentral, per account (Google's built picker: toggle buttons, a select on a phone) ────────────────
const MENU = (who) => `h(U.DropdownMenu, { triggerIcon: 'ellipsis', label: ${T(`More for ${who}`)}, align: 'end', items: [{ label: 'Mark as known', icon: 'check' }] })`;
const ACT = (button, num) => `h('div', { style: { display: 'flex', gap: '8px', justifyContent: 'flex-end' } }, ${button ? BTN(button, 'outline', null, `, 'aria-label': ${T(`${button}: ${num}`)}`) : ''}${button ? ', ' : ''}${MENU(num)})`;
const PICK = (chosen) => `h('div', { role: 'group', 'aria-label': 'RingCentral account', style: { display: 'flex', flexWrap: 'wrap', gap: '8px' } }, ${[['all', 'All · 10'], ['main', 'Main company · 6'], ['blue', 'Bluebird · 4'], ['lake', 'Lakeside · paused']].map(([key, label]) => `h(U.Button, { size: 'sm', variant: '${key === chosen ? 'secondary' : 'outline'}', 'aria-pressed': ${key === chosen} }, ${T(label)})`).join(', ')})`;
const CROW = (what, acct, num, who, says, button) => `{ w: ${what}, c: ${T(acct)}, n: h('span', { className: 'rcnowrap' }, ${T(num)}), p: ${T(who)}, r: ${T(says)}, a: ${ACT(button, num)} }`;
const ALL_ROWS = [
  CROW(BADGE('danger', 'Left, still enabled'), 'Main company', '(555) 010-0177 · ext. 231', 'Casey Hart · left Dec 19 · removal open', 'Enabled, ext. 231', 'Open removal'),
  CROW(BADGE('danger', 'Left, still enabled'), 'Bluebird', '(555) 010-0156 · ext. 121', 'Sam Ortiz · left Dec 18 · removal open', 'Enabled, ext. 121', 'Open removal'),
  CROW(BADGE('warning', 'Extension differs'), 'Bluebird', '(555) 010-0158 · ext. 124', 'Quinn Avery · Active', 'Ext. 142, enabled', 'Open their page'),
  CROW(BADGE('info', 'In two accounts'), 'Bluebird and Main company', '(555) 010-0161 · ext. 130', 'Morgan Lee · Active · at Bluebird', 'Bluebird: ext. 130, enabled. Main company: ext. 260, enabled', null),
  CROW(BADGE('info', 'Nobody here'), 'Bluebird', '(555) 010-0159 · ext. 100', 'No record', 'Enabled, “Bluebird front desk”', 'Record as company line')];
const TILES = (left, missing, differs, nobody) => `h('div', { className: 'tiles4' },
    h(U.StatCard, { label: 'Left, still enabled', value: ${left[0]}, hint: ${T(left[1])}, tone: 'danger', href: '#' }),
    h(U.StatCard, { label: 'Not in RingCentral', value: ${missing}, hint: 'A typo, or a number released', tone: '${missing ? 'warning' : 'neutral'}', href: '#' }),
    h(U.StatCard, { label: 'Differs or disabled', value: ${differs}, hint: 'Extension, user, or disabled while working', tone: 'warning', href: '#' }),
    h(U.StatCard, { label: 'In RingCentral, nobody here', value: ${nobody}, hint: 'Not recorded, or a company line', tone: 'info', href: '#' }))`;
const COMPARE_ALL = shell('register', crumbs('IT', 'Accounts register', 'Compared with RingCentral'), `h(U.PageHeader, { title: 'Accounts register · Compared with RingCentral', description: 'Every RingCentral number recorded here, against the account it is in. Nothing here changes RingCentral.', actions: h(U.Button, { variant: 'outline', icon: 'refresh-cw' }, 'Read all now') }),
  ${PICK('all')},
  h('p', { className: 'small muted', style: { margin: 0 } }, 'Main company: last read 9:12 AM · Bluebird: last read 9:12 AM · Lakeside: RingCentral refused its JWT, showing its read of Dec 21, 6:12 AM.'),
  h('p', { className: 'rcstatus', role: 'status' }, 'Read 9:14 AM: Main company and Bluebird. Lakeside skipped: RingCentral refused its JWT.'),
  ${TILES([2, 'Casey Hart and Sam Ortiz'], 1, 3, 3)},
  h(U.Card, { flush: true },
    h(U.FilterBar, { statuses: [{ key: 'a', label: 'Needs a look', count: 10 }, { key: 'k', label: 'Marked as known', count: 3 }, { key: 'm', label: 'Matching', count: 68 }, { key: 'n', label: 'Not checked', count: 4 }], status: 'a', searchLabel: 'Search number, extension or person', query: '' }),
    h(U.Table, { caption: 'Differences in every RingCentral account (part)', columns: [{ key: 'w', label: 'What' }, { key: 'c', label: 'Account' }, { key: 'n', label: 'Number' }, { key: 'p', label: 'Here' }, { key: 'r', label: 'RingCentral says' }, { key: 'a', label: 'Actions', srOnly: true, align: 'right' }],
      rows: [${ALL_ROWS.join(',\n        ')}] })),
  ${NOTE('Same rules, per account', 'Each number is compared only with the account it is in; someone with numbers at two MCs has a row in each. A number two accounts hold shows In two accounts under All and under each of them, counted once in All. IT’s Needs you count opens All, filtered to Left, still enabled.')}`);
const COMPARE_ONE = shell('register', crumbs('IT', 'Accounts register', 'Compared with RingCentral'), `h(U.PageHeader, { title: 'Accounts register · Compared with RingCentral', description: 'Every RingCentral number recorded here, against the account it is in. Nothing here changes RingCentral.', actions: h(U.Button, { variant: 'outline', icon: 'refresh-cw' }, 'Read Bluebird now') }),
  ${PICK('blue')},
  h('p', { className: 'small muted', style: { margin: 0 } }, 'Bluebird’s account · last read today 9:14 AM (23 users, 23 numbers) · next 10:14 AM.'),
  h('p', { className: 'rcstatus', role: 'status' }, 'Read 9:14 AM: 23 users, 23 numbers.'),
  ${TILES([1, 'Sam Ortiz · last day Dec 18'], 0, 1, 2)},
  h(U.Card, { flush: true },
    h(U.FilterBar, { statuses: [{ key: 'a', label: 'Needs a look', count: 4 }, { key: 'k', label: 'Marked as known', count: 1 }, { key: 'm', label: 'Matching', count: 19 }, { key: 'n', label: 'Not checked', count: 4 }], status: 'a', searchLabel: 'Search number, extension or person', query: '' }),
    h(U.Table, { caption: 'Differences in Bluebird’s RingCentral', columns: [{ key: 'w', label: 'What' }, { key: 'n', label: 'Number' }, { key: 'p', label: 'Here' }, { key: 'r', label: 'Bluebird’s RingCentral says' }, { key: 'a', label: 'Actions', srOnly: true, align: 'right' }],
      rows: [${ALL_ROWS.filter(row => row.includes("'Bluebird")).map(row => row.replace(/c: '[^']*', /, '')).join(',\n        ')}] })),
  h(U.Card, { title: 'When the chosen account has no good read' }, h('div', { className: 'states' },
    h('div', null, h('h3', null, 'Lakeside, credentials refused'), h(U.Alert, { tone: 'danger', title: 'RingCentral refused Lakeside’s JWT' }, 'Showing the last good read, Dec 21, 6:12 AM. Anything that changed since isn’t here. An administrator replaces the credentials in Settings › RingCentral.')),
    h('div', null, h('h3', null, 'Connected, nothing read yet'), h(U.Alert, { tone: 'info', title: 'Nothing read yet' }, 'The first read starts within a minute. Read Ridgeline now starts it at once.'))))`);

// ── 8. Refusals ────────────────────────────────────────────────────────────────────────────────────────────────────────
const REF = (when, words) => `{ w: ${T(when)}, s: ${T(words)} }`;
const REFUSALS = shell('settings', crumbs('Design', 'Section 89', 'Refusals'), `h(U.PageHeader, { title: 'RingCentral for MCs: what is refused, in words', meta: ['A design page: never a code. Every refusal is checked before the authenticator code, so a refused request never spends one.'] }),
  h(U.Card, { flush: true }, h(U.Table, { caption: 'Refusals', columns: [{ key: 'w', label: 'When' }, { key: 's', label: 'What the person sees' }], rows: [
    ${[
      ['No MC chosen', 'Choose the MC.'],
      ['The MC already has a connection', 'Bluebird already has a RingCentral connection.'],
      ['The main company chosen', 'That’s the main connection, set in the server’s settings.'],
      ['Not a JWT', 'That isn’t a JWT. Copy it again from the developer console.'],
      ['A JWT with no expiry', 'This JWT never expires. Make one with an expiry date.'],
      ['Over 4 KB', 'That’s too long for a JWT. Copy it again from the developer console.'],
      ['A Client ID another connection uses', 'That Client ID is already used by another connection. Make a new app in Ridgeline’s own RingCentral account (steps 4–5).'],
      ['The test finds an account already connected (a failed test line, the connection stays Not tested)', 'These credentials are for Bluebird’s account. Make the app in Ridgeline’s own account (step 1).'],
      ['No encryption key in the API’s settings', 'Add RINGCENTRAL_KEYS_ENCRYPTION_KEY in the API’s settings first.'],
      ['No authenticator code, or a wrong one', 'Enter the code from your authenticator app. (What you typed stays, except the code.)'],
      ['Turning checks on before a passed test, or while refused', 'Run Test connection first.'],
      ['Staging with no test users listed', 'List the test users’ emails first: staging reads only them.'],
      ['Test users given in production', 'Test users are for staging only. Leave the field empty.'],
      ['Read now within a minute of a read', 'Read a moment ago: showing that read.'],
      ['More than 10 tests in 15 minutes', 'Too many tests. Try again in a few minutes.'],
      ['Someone else changed the connection', 'Someone else changed this connection. The page has reloaded. (A dialog with a pasted JWT stays open.)'],
      ['The emergency administrator, any MC connection route', 'Not found, as Google’s MC connections.']].map(([w, s]) => REF(w, s)).join(',\n    ')}] })),
  ${NOTE('Never refused', 'Turning checks off (it asks first when there are marks), and Remove once the MC’s name is typed. Remove never waits for a read: a read that finishes after it writes nothing.')}`);

// ── Phones ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
const PCARD = (name, sub, state, text, button, primary) => `h(U.Card, { title: ${T(name)}, actions: ${state} }, h('div', { className: 'stack-sm' }, h('p', { className: 'small muted', style: { margin: 0 } }, ${T(sub)})${text ? `, h('p', { className: 'small', style: { margin: 0 } }, ${T(text)})` : ''}, h('div', { style: { display: 'flex', gap: '8px' } }, h(U.Button, { block: true, ${primary ? '' : "variant: 'outline', "}'aria-label': ${T(`${button}: ${name}`)} }, ${T(button)})${name === 'Main company' ? '' : `, ${MORE(name, [['Open', 'arrow-right'], ['Remove connection', 'trash-2', true]])}`})))`;
const LIST_PHONE = shell('settings', crumbs('Settings', 'RingCentral'), `h(U.PageHeader, { title: 'RingCentral', description: 'One connection per account.' }),
  h(U.Button, { block: true, icon: 'plus' }, 'Add an MC’s RingCentral account'),
  h('div', { className: 'pcards' },
    ${PCARD('Main company', 'From the server’s settings', BADGE('success', 'Connected'), 'Checks on · read 9:12 AM', 'Settings below')},
    ${PCARD('Lakeside Carriers', 'MC 700404', BADGE('danger', 'RingCentral refused the JWT'), 'Checks paused since Dec 21, 7:00 AM.', 'Replace read credentials', true)},
    ${PCARD('Bluebird Logistics', 'MC 700202', BADGE('success', 'Connected'), 'Checks on · read 9:12 AM · JWT expires Jan 2', 'Open')},
    ${PCARD('Ridgeline Freight', 'MC 700505', BADGE('neutral', 'Not tested'), 'Checks off', 'Test connection', true)}),
  h('p', { className: 'small', style: { margin: 0 } }, h('a', { href: '#' }, 'How to connect an MC’s RingCentral account'))`);
const GUIDE_PHONE = `h('div', { className: 'phone-dlg' }, ${ADD([5])})`;
const CREDS_PHONE = `h('div', { className: 'phone-dlg' }, ${CREDS(true)})`;
const PCMP = (badge, num, text, button) => `h('li', null, h('div', { className: 'hd' }, h('div', { className: 'stack-sm' }, ${badge}, h('b', null, ${T(num)})), ${MENU(num)}), h('p', null, ${T(text)})${button ? `, h(U.Button, { block: true, variant: 'outline', 'aria-label': ${T(`${button}: ${num}`)} }, ${T(button)})` : ''})`;
const COMPARE_PHONE = shell('register', crumbs('Accounts register', 'RingCentral'), `h(U.PageHeader, { title: 'Compared with RingCentral', actions: h(U.Button, { size: 'sm', variant: 'outline', icon: 'refresh-cw' }, 'Read Bluebird now') }),
  h(U.Select, { label: 'RingCentral account', value: 'b', width: 'full', options: [{ value: 'a', label: 'All · 10' }, { value: 'm', label: 'Main company · 6' }, { value: 'b', label: 'Bluebird · 4' }, { value: 'l', label: 'Lakeside · paused' }] }),
  h('p', { className: 'small muted', style: { margin: 0 } }, 'Bluebird · last read 9:14 AM · every hour, 7 AM to 7 PM'),
  h('p', { className: 'rcstatus', role: 'status' }, 'Read 9:14 AM: 23 users, 23 numbers.'),
  h('div', { className: 'rctiles' },
    h(U.StatCard, { label: 'Left, still enabled', value: 1, tone: 'danger', href: '#' }),
    h(U.StatCard, { label: 'Not in RingCentral', value: 0, tone: 'neutral', href: '#' }),
    h(U.StatCard, { label: 'Differs or disabled', value: 1, tone: 'warning', href: '#' }),
    h(U.StatCard, { label: 'Nobody here', value: 2, tone: 'info', href: '#' })),
  h(U.Field, { label: 'Show' }, h(U.Select, { options: [{ value: 'a', label: 'Needs a look (4)' }, { value: 'k', label: 'Marked as known (1)' }, { value: 'm', label: 'Matching (19)' }, { value: 'n', label: 'Not checked (4)' }], value: 'a' })),
  h(U.Input, { 'aria-label': 'Search number, extension or person', icon: 'search', placeholder: 'Search number, extension or person' }),
  h('ul', { className: 'rccards', 'aria-label': 'Differences in Bluebird’s RingCentral' },
    ${PCMP(BADGE('danger', 'Left, still enabled'), '(555) 010-0156 · ext. 121', 'Sam Ortiz left Dec 18. Bluebird’s RingCentral: enabled.', 'Open removal')},
    ${PCMP(BADGE('warning', 'Extension differs'), '(555) 010-0158 · ext. 124', 'Quinn Avery. Bluebird’s RingCentral: ext. 142, enabled.', 'Open their page')},
    ${PCMP(BADGE('info', 'In two accounts'), '(555) 010-0161 · ext. 130', 'Morgan Lee. Bluebird: ext. 130. Main company: ext. 260.', null)},
    ${PCMP(BADGE('info', 'Nobody here'), '(555) 010-0159 · ext. 100', 'No record. Enabled, “Bluebird front desk”.', 'Record as company line')})`);

module.exports = [
  page('RcMcAppChoiceScreen', 1440, 900, 'Decision 1, a design page: a private app in each MC’s account (recommended) or one public app every account approves', CHOICE),
  setPage('RcMcConnectionsScreen', 1366, 1150, 'Settings › RingCentral: Add in the title; one row per account with its state, one main button and a More menu; the main company’s settings below the list, as on Google’s page', LIST),
  setPage('RcMcListStatesScreen', 1366, 1000, 'The list with no encryption key in the API’s settings (Add disabled, an info alert) and no MC connected yet', LIST_NOKEY),
  setPage('RcMcGuideScreen', 1366, 1750, 'Add an MC’s RingCentral account, step 1: the MC and six steps in order, with where each happens and How to do it (step 4 open), in the built main-account guide’s words', ADD([4])),
  setPage('RcMcGuideAllOpenScreen', 1366, 2700, 'The same guide with every How to do it open, to review the exact clicks for the MC’s Super Admin', ADD([1, 2, 3, 4, 5, 6])),
  setPage('RcMcCredentialsScreen', 1366, 1000, 'Step 2: Client ID, secret, JWT and a fresh authenticator code; the secret and JWT stored encrypted', CREDS(false)),
  setPage('RcMcCredentialsRefusedScreen', 1366, 1050, 'Step 2 refused before the code was used: the alert, the field marked with its words, everything typed kept except the code', CREDS(true)),
  setPage('RcMcConnectionScreen', 1366, 1000, 'One MC’s connection: Test connection and More (Replace read credentials) in the title; the checks switch, Read Bluebird now with its status line; Technical details; Remove alone in the Danger zone', MC_PAGE(null, 'Read 9:14 AM: 23 users, 23 numbers.')),
  setPage('RcMcChangesNoneScreen', 1366, 1150, 'An MC with no change credential yet: the Changes card with the four RingCentral-side steps and Add the change credential; Turn on disabled until a test passes', MC_PAGE(null, '', 'none')),
  setPage('RcMcChangeCredsScreen', 1366, 1150, 'Adding an MC’s change credential: the change app’s Client ID, secret, JWT and a fresh code; staging adds test users and test numbers', MC_PAGE(CHANGE_CREDS(false), '', 'none')),
  setPage('RcMcChangeCredsRefusedScreen', 1366, 1150, 'Refused before the code is used: the read app’s Client ID pasted as the change app’s', MC_PAGE(CHANGE_CREDS(true), '', 'none')),
  setPage('RcMcTestScreen', 1366, 1000, 'Test connection on a connection whose checks are on: signed in, its own account, users and numbers read, a role warning; Close only', MC_PAGE(TEST_OK)),
  setPage('RcMcTestFailedScreen', 1366, 1000, 'Save and test whose sign-in RingCentral refused: saved, Credentials refused with Replace read credentials as the main button, the failed line naming the guide steps', RIDGE_PAGE(TEST_FAIL)),
  setPage('RcMcReplaceScreen', 1366, 1000, 'RingCentral refused an MC’s JWT: Replace read credentials is the page’s main button and in the alert; the dialog replaces at once, with a fresh code', withDialog(REFUSED_PAGE, REPLACE)),
  setPage('RcMcRemoveScreen', 1366, 1000, 'Remove, from the connection’s Danger zone: what is deleted and kept, the MC’s name typed to confirm', MC_PAGE(REMOVE)),
  setPage('RcMcRemovedScreen', 1366, 1150, 'After Remove: the list, focus on its heading, a status line saying what to delete in RingCentral', LIST_REMOVED),
  setPage('RcMcStatesScreen', 1440, 1100, 'A design page: a connection’s states, the Overview rows under Needs you, and who sees MC connections', STATES),
  page('RcMcSetupScreen', 1440, 1250, 'An MC dispatcher’s setup: the RingCentral line names the MC’s account; Checked by hand when that MC has no connection or is refused', SETUP),
  page('RcMcCompareScreen', 1440, 1250, 'Compared with RingCentral on All: the account picker as Google’s, an Account column, and a number two accounts hold', COMPARE_ALL),
  page('RcMcCompareAccountScreen', 1440, 1300, 'One account chosen: its own read line and status, tiles and rows; what a refused or unread account shows', COMPARE_ONE),
  page('RcMcRefusalsScreen', 1440, 1150, 'A design page: every refusal for MC connections, in the words shown', REFUSALS),
  setPage('RcMcConnectionsPhoneScreen', 390, 1100, 'Phone: Settings › RingCentral as cards, one button and a More menu each; Add works on a phone (the credentials are pasted text)', LIST_PHONE),
  setPage('RcMcGuidePhoneScreen', 390, 2400, 'Phone: the Add dialog full screen, step 5 open', GUIDE_PHONE),
  setPage('RcMcCredentialsPhoneScreen', 390, 1100, 'Phone: the credentials step full screen, refused with the field marked', CREDS_PHONE),
  page('RcMcComparePhoneScreen', 390, 1500, 'Phone: Compared with RingCentral with an account select, the tiles two by two, Show, search and a card per row', COMPARE_PHONE),
];
