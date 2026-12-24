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
  h(U.Alert, { tone: 'info', title: 'Either way' }, 'Each MC is its own connection, read only, with the same checks, kept fields and never-read list as the main account. Disable and Enable (option B) is still a separate approval.')`);

// ── 1. Settings › RingCentral: the connections ─────────────────────────────────────────────────────────────────────────
const PAGES = [['overview', 'Overview'], ['signin', 'Sign-in'], ['it', 'IT work'], ['help', 'Help requests'], ['claude', 'Claude'], ['google', 'Google Workspace'], ['ringcentral', 'RingCentral']];
const SIDE = (dot) => `h('div', { className: 'side' },
    h(U.Input, { 'aria-label': 'Search settings', icon: 'search', size: 'sm', placeholder: 'Search settings', value: '' }),
    h(U.Card, { flush: true }, h('nav', { className: 'listnav', 'aria-label': 'Settings' }, ${PAGES.map(([key, label]) => `h('a', { key: '${key}', href: '#', className: 'listnav__item${key === 'ringcentral' ? ' is-active' : ''}'${key === 'ringcentral' ? ", 'aria-current': 'page'" : ''} }, h('span', null, ${T(label)})${dot && key === 'ringcentral' ? `, h('span', { className: 'dotd', role: 'img', 'aria-label': 'Broken: needs you' })` : ''})`).join(', ')})))`;
const LAYOUT = (crumb, title, description, content, dot) => shell('settings', crumbs('Admin', 'Settings', ...crumb), `h(U.PageHeader, { title: 'Settings', description: 'Workspace-wide settings. Administrators only.' }),
  h('div', { className: 'listsgrid' }, ${SIDE(dot)},
    h('div', { className: 'col' }, h('div', null, h('h2', { style: { margin: 0, font: '600 20px/28px var(--font-sans)' } }, ${T(title)}), h('p', { className: 'foot', style: { marginTop: '4px' } }, ${T(description)})), ${content}))`);
const CONN = (name, secondary, state, checks, button) => `{ c: h(U.Person, { name: ${T(name)}, secondary: ${T(secondary)} }), s: h('div', { style: { display: 'grid', gap: '4px', justifyItems: 'start' } }, ${state}, h('span', { className: 'small muted' }, ${T(checks)})), x: ${button} }`;
const ROWS_CONN = [
  CONN('Main company', 'northwind.example.test · server settings', BADGE('success', 'Connected'), 'Checks on · read 9:12 AM', BTN('Open', 'ghost', null, ", 'aria-label': 'Open Main company’s connection'")),
  CONN('Lakeside Carriers', 'lakeside.example.test · MC 700404', BADGE('danger', 'RingCentral refused the JWT'), 'Checks paused since Mar 22', BTN('Replace credentials', 'outline', null, ", 'aria-label': 'Replace credentials for Lakeside Carriers'")),
  CONN('Bluebird Logistics', 'bluebird.example.test · MC 700202', BADGE('success', 'Connected'), 'Checks on · read 9:12 AM', BTN('Open', 'ghost', null, ", 'aria-label': 'Open Bluebird Logistics’ connection'")),
  CONN('Ridgeline Freight', 'ridgeline.example.test · MC 700505', BADGE('neutral', 'Not tested'), 'Checks off', BTN('Test connection', 'outline', null, ", 'aria-label': 'Test connection for Ridgeline Freight'"))];
const LIST = LAYOUT(['RingCentral'], 'RingCentral', 'One connection per RingCentral account: the main company’s and each MC’s own. Read only: nothing here changes RingCentral.', `h(U.Card, { title: 'Accounts', description: 'A number is compared with the account it is in. Numbers at an MC with no connection stay checked by hand.', flush: true, actions: h(U.Button, { size: 'sm', icon: 'plus' }, 'Add an MC’s RingCentral account') },
      h(U.Table, { caption: 'RingCentral connections', columns: [{ key: 'c', label: 'Account' }, { key: 's', label: 'State' }, { key: 'x', label: 'Actions', srOnly: true, align: 'right' }],
        rows: [${ROWS_CONN.join(',\n          ')}] })),
    h('p', { className: 'small', style: { margin: 0 } }, h('a', { href: '#' }, 'How to connect an MC’s RingCentral account')),
    h(U.Disclosure, { title: 'Why one app per MC, and where credentials live' }, h('p', { className: 'small muted' }, 'A RingCentral private app works only with the account it was made in, so each MC makes its own, signed in as its own view-only integration user. A leaked credential then reaches one MC’s account, read only. The main account’s credentials stay in the server’s settings; an MC’s secret and JWT are pasted here once, stored encrypted and never shown again.'))`, true);

// ── 2. Add an MC’s RingCentral account: step 1, the guide ──────────────────────────────────────────────────────────────
const WHERE = { admin: ['neutral', 'Admin Portal · Super Admin'], dev: ['info', 'Developer console · as the integration user'], here: ['neutral', 'Here, in the workspace'] };
const HOW = (open, clicks) => `h(U.Disclosure, { title: 'How to do it', defaultOpen: ${open} },
          h('ol', { className: 'how' }, ${clicks.map(click => `h('li', ${click.startsWith('~') ? "{ className: 'hw-note' }" : 'null'}, ${rich(click.replace(/^~/, ''))})`).join(', ')}))`;
const STEP = (n, title, where, line, how, here = false) => `h('li', ${here ? "{ className: 'here' }" : 'null'},
        h('span', { className: 'n' }, '${n}'),
        h('div', null,
          h('div', { className: 't' }, h('b', null, ${T(title)}), h(U.Badge, { tone: '${WHERE[where][0]}' }, ${T(WHERE[where][1])})),
          h('p', { className: 'gl' }, ${rich(line)}),
          ${how}))`;
const steps = (open, mc) => [
  STEP(1, `Sign in to ${mc}’s own RingCentral account`, 'admin',
    'Everything below happens in that one account, never the main company’s.',
    HOW(open.includes(1), [
      'Open **service.ringcentral.com** and sign in as a Super Admin of that account.',
      `Check the company name and main number at the top: they must be ${mc}’s. A private app made in another account is refused by RingCentral for this one.`])),
  STEP(2, 'Create the role “Workspace read”', 'admin',
    'A custom role that can only view users. The app can do only what this role allows, so it is the real limit.',
    HOW(open.includes(2), [
      '**Users › Roles** (in some plans **Settings › Roles and permissions**) › **New role**, or copy **Standard** and remove everything.',
      'Name: `Workspace read`. Allow viewing users and their numbers only. Nothing that edits, adds, deletes or manages, and no access to the account’s settings, billing, call logs or recordings.',
      '~The exact permission names are checked on the main account in slice 1 and written here then. Test connection warns if the role can do more than read.'])),
  STEP(3, 'Add the integration user “UGEM Workspace”', 'admin',
    'Not a person and never a Super Admin. It needs no phone number.',
    HOW(open.includes(3), [
      '**Users › Users with extension › Add user**. Name: `UGEM Workspace`. Email: a mailbox IT reads. If a licence is needed, use a spare one.',
      'Give it the role **Workspace read** only. Set its password and sign in once, so it is activated.'])),
  STEP(4, 'Create a private app as that user', 'dev',
    'Server-only, JWT auth, this account only, and the Read Accounts permission only.',
    HOW(open.includes(4), [
      'Open **developers.ringcentral.com** and sign in **as UGEM Workspace**, not as yourself: the app acts with its creator’s role.',
      '**Console › Apps › Register app › REST API app**. Name: `UGEM Workspace read`.',
      'Auth: **JWT auth flow**. Platform: **Server-only (no UI)**. Who will use it: **Private: only my own account**.',
      'Permissions: tick **Read Accounts** only. **Create**.',
      'Copy the **Client ID** and **Client secret** from its **Credentials** tab for step 6.'])),
  STEP(5, 'Make a JWT for that app, with an expiry date', 'dev',
    'A JWT never expires unless you set a date. Limit it to this one app.',
    HOW(open.includes(5), [
      'Still as UGEM Workspace: **Profile › Credentials › Create JWT**.',
      'Label: `UGEM Workspace`. Expiry: a date about 90 days ahead. Apps: **Only specific apps of my choice**, and paste this app’s Client ID.',
      'Copy the JWT now: it isn’t shown again. Add it here the same day, then delete any copy you kept.',
      '~On staging: make a separate app and JWT for staging, and add a test user to this account with a made-up name, such as `Workspace Test`. Staging reads only that user.'])),
  STEP(6, 'Then here: add the credentials, test, and turn the checks on', 'here',
    'Each part waits for the one before it, and each says what is missing.',
    HOW(open.includes(6), [
      '**Next: the credentials** › Client ID, Client secret, JWT and your authenticator code › **Save and test**.',
      'The test passes › on the MC’s page turn on **Read-only checks** and **Save changes**.',
      '**Read now** on the MC’s page: the number of users should look right.',
      '~If the test fails: **Signed in** failed → the JWT or client was copied wrong, the JWT is for another app, or it expired (steps 4–5). **Read users** failed → the role can’t view users, or the app lacks Read Accounts (steps 2 and 4). **More than read** → remove the extra permissions from Workspace read (step 2); the checks work either way.']), true)];
const GUIDE = (open, mc) => `h('ol', { className: 'guide', 'aria-label': ${T(`Steps to connect ${mc}’s RingCentral account`)} },
      ${steps(open, mc).join(',\n      ')})`;
const ADD = (open) => `h('div', { className: 'dlgbg' }, h(U.Dialog, { title: 'Add an MC’s RingCentral account', size: 'lg', description: 'Do these in the MC’s RingCentral first, in this order. Nothing here reaches RingCentral yet.', actions: h(U.Button, { iconRight: 'arrow-right' }, 'Next: the credentials') },
    h('div', { className: 'stack' },
      h(U.Stepper, { compact: true, steps: ['Set up in RingCentral', 'Credentials'], current: 0 }),
      h('div', { className: 'grid2' },
        h(U.Select, { label: 'MC', value: 'r', width: 'full', options: [{ value: 'r', label: 'Ridgeline Freight · MC 700505' }, { value: 'p', label: 'Pinecrest Logistics · MC 700606' }], hint: 'One connection per MC. MCs that already have one aren’t listed.' }),
        h(U.Input, { label: 'Its staff’s email domains', value: 'ridgeline.example.test', hint: 'From Ridgeline’s Google connection. Separate several with commas.' })),
      h('p', { className: 'intro' }, 'You need a Super Admin of that MC’s RingCentral account. About 20 minutes the first time. Open each step’s How to do it for the exact clicks.'),
      ${GUIDE(open, 'Ridgeline')},
      h(U.Alert, { tone: 'info', title: 'Nothing changes in RingCentral' }, 'The app can only read. Checks stay off until the test passes and you turn them on.'))))`;

// ── 3. Step 2: the credentials and a fresh code ────────────────────────────────────────────────────────────────────────
const CREDS = `h('div', { className: 'dlgbg' }, h(U.Dialog, { title: 'Ridgeline Freight: credentials', size: 'lg', description: 'The secret and JWT are stored encrypted and never shown again.', footerStart: h(U.Button, { variant: 'ghost', icon: 'arrow-left' }, 'Back'), actions: h(U.Button, { icon: 'lock' }, 'Save and test') },
    h('div', { className: 'stack' },
      h(U.Stepper, { compact: true, steps: ['Set up in RingCentral', 'Credentials'], current: 1 }),
      h('div', { className: 'grid2' },
        h(U.Input, { label: 'Client ID', value: 'rT8kQ2…example' , hint: 'From the app’s Credentials tab (step 4).' }),
        h(U.Input, { label: 'Client secret', type: 'password', value: '••••••••••••••••', hint: 'Same tab.' })),
      h(U.Textarea, { label: 'JWT', rows: 4, placeholder: 'eyJraWQiOi…', hint: 'Made in step 5 for this app, with an expiry date. Refused if it never expires, or if the Client ID is the main company’s or another MC’s.' }),
      ${CODE},
      h(U.Alert, { tone: 'neutral', title: 'On staging' }, 'A fourth field asks for the test users’ emails. Staging reads only them, and refuses to connect without them.'))))`;

// ── 4. One MC’s connection ─────────────────────────────────────────────────────────────────────────────────────────────
const DANGER = (description, rows) => `h('section', { className: 'dz', 'aria-label': 'Danger zone' }, h('div', { className: 'dz__head' }, h('h2', null, 'Danger zone'), h('p', null, ${T(description)})),
      ${rows.map(([title, text, button]) => `h('div', { className: 'dz__row' }, h('div', { className: 'dz__text' }, h('b', null, ${T(title)}), h('p', null, ${T(text)})), ${BTN(button, 'destructive')})`).join(',\n      ')})`;
const TECH = (mc) => `h(U.Disclosure, { title: 'Technical details', summary: 'The app, the integration user, the JWT, what it keeps' }, h(U.DescriptionList, { layout: 'rows', items: [
      { label: 'App', value: 'UGEM Workspace read (private, server only), in ${mc}’s developer console · Client ID rT8kQ2…example' },
      { label: 'Signs in as', value: 'The integration user “UGEM Workspace” in ${mc}’s account, with the role “Workspace read”' },
      { label: 'Credentials', value: 'Secret and JWT stored encrypted, never shown · added Dec 22, 2026 by Morgan Ellis · JWT expires Mar 22, 2027; Overview reminds you 14 days before' },
      { label: 'Email domains', value: 'bluebird.example.test' },
      { label: 'Keeps', value: 'Each user’s name, email, extension and status, and their direct numbers. The rest is dropped before saving' },
      { label: 'Never reads', value: 'Calls, recordings, voicemail, SMS, contacts, presence, devices, emergency addresses, forwarding' },
      { label: 'Changes in RingCentral', value: 'Nothing' }] }))`;
const MC_PAGE = (dialog) => {
  const body = LAYOUT(['RingCentral', 'Bluebird Logistics'], 'Bluebird Logistics · MC 700202', 'Connected · last test today 9:00 AM, everything passed · last read 9:12 AM, 23 users.', `h('a', { href: '#', className: 'back' }, h(U.Icon, { name: 'chevron-left' }), 'RingCentral'),
    h(U.Card, { title: 'Checks', description: 'Reads Bluebird’s RingCentral every hour from 7 AM to 7 PM Eastern and when a checklist opens.', actions: h('div', { style: { display: 'flex', gap: '8px' } }, ${BTN('Read now', 'outline', 'refresh-cw', ", 'aria-label': 'Read Bluebird’s RingCentral now'")}, ${BTN('Test connection', 'outline')}) },
      h('div', { className: 'switches' }, ${SW('Read-only checks', 'Shows what Bluebird’s RingCentral says on IT’s checklists and in Compared with RingCentral. Turning it off empties Bluebird’s stored copy and the marks made on it; it asks first.', true)})),
    ${TECH('Bluebird')},
    ${DANGER('These store or delete credentials. Each asks for your authenticator code.', [
      ['Replace credentials', 'A new client secret or JWT, for example before the JWT expires. The old ones are deleted here when the new ones pass the test.', 'Replace credentials…'],
      ['Remove this connection', 'Bluebird’s numbers go back to checked by hand. Its stored read and marks are deleted; the history stays.', 'Remove connection…']])}`);
  return dialog ? withDialog(body, dialog) : body;
};
const TEST = `h(U.Dialog, { title: 'Test connection: Bluebird Logistics', description: 'Asked Bluebird’s RingCentral as its integration user, today 9:00 AM. Nothing was changed.', cancelLabel: 'Close', actions: h(U.Button, { icon: 'power' }, 'Turn on checks') },
    h('ul', { className: 'rcscopes' },
      ${SCOPE('ok', 'Signed in to Bluebird’s RingCentral', 'JWT accepted for its own app · expires Mar 22, 2027')},
      ${SCOPE('ok', 'Its own account', 'Not the main company’s account, nor another MC’s')},
      ${SCOPE('ok', 'Read users', '23 users (call queues and other kinds are skipped)')},
      ${SCOPE('ok', 'Read direct numbers', '21 numbers on users · 2 company numbers')},
      ${SCOPE('ok', 'Only the fields we keep', 'Contact details are dropped before saving; calls, messages and recordings are never asked for')},
      ${SCOPE('wa', 'The integration user can do more than read', 'Its role can also edit users. Remove that from Workspace read in Bluebird’s Admin Portal; the checks work either way.')}),
    h('p', { className: 'small muted', style: { margin: 0 } }, 'Turn on checks starts the first read within a minute.'))`;
// Lakeside: credentials refused, Replace credentials.
const REFUSED_PAGE = LAYOUT(['RingCentral', 'Lakeside Carriers'], 'Lakeside Carriers · MC 700404', 'RingCentral refused the JWT · since Mar 22, 2027, 7:00 AM · last good read Mar 21, 6:12 PM.', `h('a', { href: '#', className: 'back' }, h(U.Icon, { name: 'chevron-left' }), 'RingCentral'),
    h(U.Alert, { tone: 'danger', title: 'RingCentral refused Lakeside’s JWT' }, 'Lakeside’s checks are paused, and its numbers show no RingCentral line until new credentials pass the test. The stored copy is emptied after 30 days without a good read (Apr 21).'),
    h(U.Card, { title: 'Checks', actions: ${BTN('Test connection', 'outline')} }, h('div', { className: 'switches' }, ${SW('Read-only checks', 'Paused while RingCentral refuses the JWT. Resumes by itself after a passed test.', true)})),
    ${DANGER('These store or delete credentials. Each asks for your authenticator code.', [
      ['Replace credentials', 'Make a new JWT for UGEM Workspace in Lakeside’s developer console, then paste it here.', 'Replace credentials…'],
      ['Remove this connection', 'Lakeside’s numbers go back to checked by hand.', 'Remove connection…']])}`, true);
const REPLACE = `h(U.Dialog, { title: 'Replace credentials for Lakeside Carriers', description: 'RingCentral refused the stored JWT at 7:00 AM. Usually it reached its expiry date or was revoked in Lakeside’s developer console.', actions: h(U.Button, { icon: 'lock' }, 'Replace and test') },
    h('div', { className: 'stack' },
      h(U.Input, { label: 'Client ID', value: 'mW4pZ9…example', hint: 'The same app’s, unless you made a new one.' }),
      h(U.Input, { label: 'Client secret', type: 'password', optional: true, hint: 'Leave empty to keep the stored one.' }),
      h(U.Textarea, { label: 'New JWT', rows: 3, placeholder: 'eyJraWQiOi…', hint: 'Step 5 of the guide: limited to this app, with an expiry date.' }),
      ${CODE},
      h(U.Alert, { tone: 'info', title: 'What happens' }, 'The old secret and JWT are deleted here when the new ones pass the test. Until then Lakeside’s numbers show as checked by hand. Revoke the old JWT in Lakeside’s developer console too.')))`;
const REMOVE = `h(U.Dialog, { title: 'Remove Ridgeline Freight’s connection?', tone: 'danger', description: 'Ridgeline’s numbers go back to checked by hand.', actions: h(U.Button, { variant: 'destructive', icon: 'trash-2' }, 'Remove connection') },
    h('div', { className: 'stack' },
      h('ul', { className: 'bullets small' },
        h('li', null, 'Deleted now: the client secret and JWT, the latest read of Ridgeline’s 31 users and 29 numbers, and 2 marks as known.'),
        h('li', null, 'Kept: who added and removed this connection, and when. Nothing changes in RingCentral: delete the app and the JWT in Ridgeline’s developer console too.')),
      h(U.Input, { label: 'Type ridgeline.example.test to confirm', value: '' }),
      ${CODE}))`;

// ── 5. States of a connection, and Overview ────────────────────────────────────────────────────────────────────────────
const ST = (title, badge, text) => `h('div', null, h('h3', null, ${T(title)}), h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' } }, ${badge}), h('p', { className: 'small muted', style: { margin: '6px 0 0' } }, ${T(text)}))`;
const NEED = (icon, tone, title, text, button) => `h('li', null, h(U.Icon, { name: '${icon}', className: '${tone}' }), h('div', null, h('b', null, ${T(title)}), h('span', null, ${T(text)})), ${BTN(button)})`;
const STATES = shell('settings', crumbs('Design', 'Section 89', 'Connection states'), `h(U.PageHeader, { title: 'An MC’s RingCentral connection: its states', meta: ['A design page: what the list, the MC’s page and Overview show'] }),
  h('div', { className: 'two' },
    h(U.Card, null, h('div', { className: 'states' },
      ${ST('Not tested', BADGE('neutral', 'Not tested'), 'Credentials saved, checks off. Only Test connection works. The list’s button is Test connection.')},
      ${ST('Ready', BADGE('info', 'Ready'), 'The last test passed. Turn on checks on the MC’s page; Test connection’s dialog offers Turn on checks too.')},
      ${ST('Connected, checks on', BADGE('success', 'Connected'), 'Read hourly with its own lease, and its own line on System health: RC_READ · Bluebird.')},
      ${ST('Credentials refused', BADGE('danger', 'RingCentral refused the JWT'), 'Or “refused the app’s client ID or secret”. Checks pause; the switch stays on and resumes after Replace credentials and a passed test. A mark in the Settings list.')},
      ${ST('JWT expiring', BADGE('warning', 'JWT expires Mar 22'), 'From 14 days before the date in the JWT itself. Danger once it has passed.')},
      ${ST('Can’t reach RingCentral', BADGE('warning', 'Couldn’t read since 9:12 AM'), 'Shows that read; tries again in 15 minutes. Lines say “as of” its time.')},
      ${ST('Removed', BADGE('neutral', 'Removed Dec 20'), 'Not in the list; kept as history. Adding the MC again starts at Not tested.')})),
    h('div', { className: 'stack' },
      h(U.Card, { title: 'On Overview, under Needs you', flush: true }, h('ul', { className: 'need' },
        ${NEED('circle-alert', 'd', 'RingCentral refused Lakeside’s JWT', 'Lakeside’s numbers are checked by hand until new credentials pass the test. Since Mar 22, 7:00 AM.', 'Replace credentials')},
        ${NEED('triangle-alert', 'w', 'Bluebird’s RingCentral JWT expires Mar 22', 'Make a new one in Bluebird’s developer console and replace it before then.', 'Open Bluebird')})),
      ${NOTE('Who sees it', 'Administrators. The emergency administrator sees the list and each page, and can run Test connection and turn checks off; Add, Replace and Remove are hidden for them, since they store secrets.')},
      ${NOTE('The main company', 'Its row comes from the server’s settings and has no Danger zone: its page is section 85’s, unchanged.')}))`);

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
      h(U.Card, { title: 'Other lines, per account' }, h('div', { className: 'states' },
        h('div', null, h('div', { className: 'rcsays' }, ${SAYS('neutral', 'Checked by hand', 'Pinecrest’s RingCentral isn’t connected')})),
        h('div', null, h('div', { className: 'rcsays' }, ${SAYS('neutral', 'Checked by hand', 'Lakeside’s RingCentral refused its JWT · as of Mar 21, 6:12 PM')})),
        h('div', null, h('div', { className: 'rcsays' }, ${SAYS('info', 'Found in Bluebird’s RingCentral', 'by the company email · Use these offers only a user in the setup’s own MC account')})))),
      ${NOTE('Which account', 'The one whose read has the number. Before it is recorded: the account whose email domains include the company email, then the MC of their account at another company. Otherwise Checked by hand.')}))`);

// ── 7. Compared with RingCentral, per account ──────────────────────────────────────────────────────────────────────────
const MENU = (who) => `h(U.DropdownMenu, { triggerIcon: 'ellipsis', label: ${T(`More for ${who}`)}, align: 'end', items: [{ label: 'Mark as known', icon: 'check' }] })`;
const ACT = (button, num) => `h('div', { style: { display: 'flex', gap: '8px', justifyContent: 'flex-end' } }, ${button ? BTN(button, 'outline', null, `, 'aria-label': ${T(`${button}: ${num}`)}`) : ''}${button ? ', ' : ''}${MENU(num)})`;
const ROW = (what, num, who, says, button) => `{ w: ${what}, n: ${T(num)}, p: ${T(who)}, r: ${T(says)}, a: ${ACT(button, num)} }`;
const COMPARE = shell('register', crumbs('IT', 'Accounts register', 'Compared with RingCentral'), `h(U.PageHeader, { title: 'Accounts register · Compared with RingCentral', description: 'Every RingCentral number recorded here, against the account it is in. Nothing here changes RingCentral.', actions: h(U.Button, { variant: 'outline', icon: 'refresh-cw' }, 'Read Bluebird now') }),
  h(U.Tabs, { label: 'RingCentral account', value: 'b', items: [{ key: 'a', label: 'All · 9' }, { key: 'm', label: 'Main company · 6' }, { key: 'b', label: 'Bluebird · 3' }, { key: 'l', label: 'Lakeside · paused' }, { key: 'n', label: 'Not checked · 4' }] }),
  h('p', { className: 'small muted', style: { margin: 0 } }, 'Bluebird’s account · last read today 9:12 AM (23 users, 23 numbers) · next 10:12 AM. Not checked: Lakeside (RingCentral refused its JWT) and MCs with no connection.'),
  h('div', { className: 'tiles4' },
    h(U.StatCard, { label: 'Left, still enabled', value: 1, hint: 'Sam Ortiz · last day Dec 18', tone: 'danger', href: '#' }),
    h(U.StatCard, { label: 'Not in RingCentral', value: 0, tone: 'neutral', href: '#' }),
    h(U.StatCard, { label: 'Differs or disabled', value: 1, hint: 'Extension, user, or disabled while working', tone: 'warning', href: '#' }),
    h(U.StatCard, { label: 'In RingCentral, nobody here', value: 1, hint: 'Or a company line to record', tone: 'info', href: '#' })),
  h(U.Card, { flush: true },
    h(U.FilterBar, { statuses: [{ key: 'a', label: 'Needs a look', count: 3 }, { key: 'k', label: 'Marked as known', count: 1 }, { key: 'm', label: 'Matching', count: 19 }], status: 'a', searchLabel: 'Search number, extension or person', query: '' }),
    h(U.Table, { caption: 'Differences in Bluebird’s RingCentral', columns: [{ key: 'w', label: 'What' }, { key: 'n', label: 'Number' }, { key: 'p', label: 'Here' }, { key: 'r', label: 'Bluebird’s RingCentral says' }, { key: 'a', label: 'Actions', srOnly: true, align: 'right' }],
      rows: [
        ${ROW(BADGE('danger', 'Left, still enabled'), '(555) 010-0156 · ext. 121', 'Sam Ortiz · left Dec 18 · removal open', 'Enabled, ext. 121', 'Open removal')},
        ${ROW(BADGE('warning', 'Extension differs'), '(555) 010-0158 · ext. 124', 'Quinn Avery · Active', 'Ext. 142, enabled', 'Open their page')},
        ${ROW(BADGE('info', 'Nobody here'), '(555) 010-0159 · ext. 100', 'No record', 'Enabled, “Bluebird front desk”', 'Record as company line')}] })),
  h(U.Card, { title: 'In two accounts', description: 'Shown under All and under each account it is in, never counted twice.' },
    h(U.Table, { caption: 'Numbers in two accounts’ reads', columns: [{ key: 'w', label: 'What' }, { key: 'n', label: 'Number' }, { key: 'p', label: 'Here' }, { key: 'r', label: 'RingCentral says' }, { key: 'a', label: 'Actions', srOnly: true, align: 'right' }],
      rows: [${ROW(BADGE('info', 'In two accounts'), '(555) 010-0161 · ext. 130', 'Morgan Lee · Bluebird', 'Bluebird: ext. 130, enabled. Main company: ext. 260, read 8:12 AM', null)}] }),
    h('p', { className: 'small muted', style: { margin: 'var(--space-2) 0 0' } }, 'Usually a number moving between accounts: the older read drops it at its next read. If it stays, check both Admin Portals.')),
  ${NOTE('Same rules, per account', 'Each number is compared only with the account it is in. Someone with numbers at two MCs has a row in each. Mark as known, Record as company line and Use these work as for the main account. The header button reads the account shown; under All it is Read all now.')}`);

// ── 8. Refusals ────────────────────────────────────────────────────────────────────────────────────────────────────────
const REF = (when, words) => `{ w: ${T(when)}, s: ${T(words)} }`;
const REFUSALS = shell('settings', crumbs('Design', 'Section 89', 'Refusals'), `h(U.PageHeader, { title: 'RingCentral for MCs: what is refused, in words', meta: ['A design page: never a code'] }),
  h(U.Card, { flush: true }, h(U.Table, { caption: 'Refusals', columns: [{ key: 'w', label: 'When' }, { key: 's', label: 'What the person sees' }], rows: [
    ${[
      ['No MC chosen', 'Choose the MC.'],
      ['The MC already has a connection', 'Bluebird already has a RingCentral connection.'],
      ['A domain another connection lists', 'bluebird.example.test is already Bluebird’s.'],
      ['Not a domain', 'Enter a domain, like bluebird.example.test.'],
      ['Not a JWT', 'That isn’t a JWT. Copy it again from the developer console.'],
      ['A JWT with no expiry', 'This JWT never expires. Make one with an expiry date.'],
      ['The main company’s or another MC’s Client ID', 'Each MC needs its own app, so a leak reaches one account.'],
      ['No encryption key in the API’s settings', 'Add RINGCENTRAL_KEYS_ENCRYPTION_KEY in the API’s settings first.'],
      ['No authenticator code, or a wrong one', 'Enter the code from your authenticator app. (The dialog keeps what you typed, except the code.)'],
      ['Turning checks on before a passed test, or while refused', 'Run Test connection first.'],
      ['Staging with no test users listed', 'List the test users’ emails first: staging reads only them.'],
      ['Read now within a minute of a read', 'Read a moment ago: showing that read.'],
      ['More than 10 tests in 15 minutes', 'Too many tests. Try again in a few minutes.'],
      ['Someone else changed the connection', 'Someone else changed this connection. The page has reloaded.'],
      ['Removing while a read runs', 'Waits for the read to finish, then removes. Nothing to do.']].map(([w, s]) => REF(w, s)).join(',\n    ')}] })),
  ${NOTE('Never refused', 'Turning checks off (it asks first when there are marks), and Test connection for anyone allowed to run it, within the limit.')}`);

// ── Phones ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
const PSHELL = (crumb, body) => shell('settings', crumb, body);
const PCARD = (name, sub, state, text, button) => `h(U.Card, { title: ${T(name)}, actions: ${state} }, h('div', { className: 'stack-sm' }, h('p', { className: 'small muted', style: { margin: 0 } }, ${T(sub)})${text ? `, h('p', { className: 'small', style: { margin: 0 } }, ${T(text)})` : ''}, h(U.Button, { block: true, variant: 'outline', 'aria-label': ${T(`${button}: ${name}`)} }, ${T(button)})))`;
const LIST_PHONE = PSHELL(crumbs('Settings', 'RingCentral'), `h(U.PageHeader, { title: 'RingCentral', description: 'One connection per account. Read only.' }),
  h(U.Button, { block: true, icon: 'plus' }, 'Add an MC’s RingCentral account'),
  h('div', { className: 'pcards' },
    ${PCARD('Main company', 'northwind.example.test · server settings', BADGE('success', 'Connected'), 'Checks on · read 9:12 AM', 'Open')},
    ${PCARD('Lakeside Carriers', 'lakeside.example.test · MC 700404', BADGE('danger', 'JWT refused'), 'Checks paused since Mar 22, 7:00 AM.', 'Replace credentials')},
    ${PCARD('Bluebird Logistics', 'bluebird.example.test · MC 700202', BADGE('success', 'Connected'), 'Checks on · read 9:12 AM', 'Open')},
    ${PCARD('Ridgeline Freight', 'ridgeline.example.test · MC 700505', BADGE('neutral', 'Not tested'), null, 'Test connection')}),
  h('p', { className: 'small', style: { margin: 0 } }, h('a', { href: '#' }, 'How to connect an MC’s RingCentral account'))`);
const GUIDE_PHONE = `h('div', { className: 'phone-dlg' }, ${ADD([4])})`;
const PCMP = (badge, num, text, button) => `h('li', null, h('div', { className: 'hd' }, h('div', { className: 'stack-sm' }, ${badge}, h('b', null, ${T(num)})), ${MENU(num)}), h('p', null, ${T(text)})${button ? `, h(U.Button, { block: true, variant: 'outline', 'aria-label': ${T(`${button}: ${num}`)} }, ${T(button)})` : ''})`;
const COMPARE_PHONE = shell('register', crumbs('Accounts register', 'RingCentral'), `h(U.PageHeader, { title: 'Compared with RingCentral', actions: h(U.Button, { size: 'sm', variant: 'outline', icon: 'refresh-cw', 'aria-label': 'Read Bluebird now' }, 'Read now') }),
  h(U.Select, { label: 'RingCentral account', value: 'b', width: 'full', options: [{ value: 'a', label: 'All · 9' }, { value: 'm', label: 'Main company · 6' }, { value: 'b', label: 'Bluebird · 3' }, { value: 'l', label: 'Lakeside · paused' }, { value: 'n', label: 'Not checked · 4' }] }),
  h('p', { className: 'small muted', style: { margin: 0 } }, 'Bluebird · last read 9:12 AM · every hour, 7 AM to 7 PM'),
  h(U.Field, { label: 'Show' }, h(U.Select, { options: [{ value: 'a', label: 'Needs a look (3)' }, { value: 'k', label: 'Marked as known (1)' }, { value: 'm', label: 'Matching (19)' }], value: 'a' })),
  h(U.Input, { 'aria-label': 'Search number, extension or person', icon: 'search', placeholder: 'Search number, extension or person' }),
  h('ul', { className: 'rccards', 'aria-label': 'Differences in Bluebird’s RingCentral' },
    ${PCMP(BADGE('danger', 'Left, still enabled'), '(555) 010-0156 · ext. 121', 'Sam Ortiz left Dec 18. Bluebird’s RingCentral: enabled.', 'Open removal')},
    ${PCMP(BADGE('warning', 'Extension differs'), '(555) 010-0158 · ext. 124', 'Quinn Avery. Bluebird’s RingCentral: ext. 142, enabled.', 'Open their page')},
    ${PCMP(BADGE('info', 'Nobody here'), '(555) 010-0159 · ext. 100', 'No record. Enabled, “Bluebird front desk”.', 'Record as company line')},
    ${PCMP(BADGE('info', 'In two accounts'), '(555) 010-0161 · ext. 130', 'Morgan Lee. Bluebird: ext. 130. Main company: ext. 260, read 8:12 AM.', null)})`);

module.exports = [
  page('RcMcAppChoiceScreen', 1440, 900, 'Decision 1, a design page: a private app in each MC’s account (recommended) or one public app every account approves', CHOICE),
  setPage('RcMcConnectionsScreen', 1366, 900, 'Settings › RingCentral: one row per account (the main company from the server’s settings, then each MC), its state and checks, one button each; Add an MC’s RingCentral account', LIST),
  setPage('RcMcGuideScreen', 1366, 1750, 'Add an MC’s RingCentral account, step 1: the MC, its email domains, and six steps in order with where each happens and How to do it (step 4 open)', ADD([4])),
  setPage('RcMcGuideAllOpenScreen', 1366, 2550, 'The same guide with every How to do it open, to review the exact clicks for the MC’s Super Admin', ADD([1, 2, 3, 4, 5, 6])),
  setPage('RcMcCredentialsScreen', 1366, 1000, 'Step 2: Client ID, secret, JWT and a fresh authenticator code; the secret and JWT stored encrypted; staging asks for test users too', CREDS),
  setPage('RcMcConnectionScreen', 1366, 1000, 'One MC’s connection: the checks switch, Read now, Test connection, Technical details, and Replace credentials and Remove in the Danger zone', MC_PAGE(null)),
  setPage('RcMcTestScreen', 1366, 1000, 'Test connection for an MC: signed in to its own account, users and numbers read, the fields dropped, a warning if the role can do more than read; Turn on checks', MC_PAGE(TEST)),
  setPage('RcMcReplaceScreen', 1366, 1000, 'RingCentral refused an MC’s JWT: its page’s alert, checks paused, and Replace credentials with a fresh code', withDialog(REFUSED_PAGE, REPLACE)),
  setPage('RcMcRemoveScreen', 1366, 1000, 'Remove an MC’s connection: what is deleted and kept, type the domain, a fresh code', withDialog(LIST, REMOVE)),
  setPage('RcMcStatesScreen', 1440, 1100, 'A design page: a connection’s states (not tested, ready, connected, refused, expiring, unreachable, removed) and the two rows under Needs you on Overview', STATES),
  page('RcMcSetupScreen', 1440, 1250, 'An MC dispatcher’s setup: the RingCentral line names the MC’s account; checked by hand when that MC has no connection or is refused', SETUP),
  page('RcMcCompareScreen', 1440, 1250, 'Compared with RingCentral with an account tab per connection, its own read time and counts, and numbers found in two accounts', COMPARE),
  page('RcMcRefusalsScreen', 1440, 1000, 'A design page: every refusal for MC connections, in the words shown', REFUSALS),
  setPage('RcMcConnectionsPhoneScreen', 390, 1000, 'Phone: Settings › RingCentral as cards, one button each; Add works on a phone too (the credentials are pasted text)', LIST_PHONE),
  setPage('RcMcGuidePhoneScreen', 390, 2350, 'Phone: the Add dialog full screen, step 4 open', GUIDE_PHONE),
  page('RcMcComparePhoneScreen', 390, 1300, 'Phone: Compared with RingCentral with an account select, Show, search and a card per row', COMPARE_PHONE),
];
