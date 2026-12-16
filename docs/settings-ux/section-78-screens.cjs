// Section 78 (drawn Dec 16, 2026, for approval): Settings, made clear. A clarity redesign of Admin › Settings with no new
// settings and no API change: a left list inside Settings (the Lists page's pattern) with search, an Overview with what needs
// you and each area's state, plain names, one save bar per page and danger zones set apart. Review and map:
// docs/settings-ux/review.md; rules sheet: docs/workflow/sheets/section-78-settings.md. Fictional people only.
const base = require('./pages76.cjs')[0];
const lists = require('./pages5.cjs').find(page => page.name === 'ListsScreen');
const PRE = base.pre;
const STYLE = base.style + lists.style.match(/\.listsgrid[\s\S]*?\.listnav__count\{[^}]*\}/)[0]
  + '.col{display:grid;gap:var(--space-6);min-width:0;align-content:start}.colsm{display:grid;gap:var(--space-3);min-width:0}'
  + '.side{display:grid;gap:var(--space-3);position:sticky;top:var(--space-6)}.side .uo-card{overflow:hidden}'
  + '.listnav__item .dotw{width:8px;height:8px;border-radius:999px;background:var(--warning)}.listnav__item .dotd{width:9px;height:9px;border-radius:1px;transform:rotate(45deg);background:var(--danger)}'
  + '.ov{list-style:none;margin:0;padding:0}.ov li{display:grid;grid-template-columns:minmax(0,1fr) auto auto;gap:var(--space-4);align-items:center;padding:var(--space-4) var(--space-5);border-top:1px solid var(--border)}.ov li:first-child{border-top:0}'
  + '.ov b{display:block;font:600 14px/20px var(--font-sans)}.ov p{margin:2px 0 0;font:400 13px/20px var(--font-sans);color:var(--muted-foreground)}.ov .st{display:flex;flex-wrap:wrap;gap:6px;justify-content:flex-end;max-width:360px}'
  + '.need{list-style:none;margin:0;padding:0}.need li{display:grid;grid-template-columns:24px minmax(0,1fr) auto;gap:var(--space-3);align-items:center;padding:var(--space-3) var(--space-5);border-top:1px solid var(--border)}.need li:first-child{border-top:0}'
  + '.need .uo-icon{width:18px;height:18px}.need .d{color:var(--danger)}.need .w{color:var(--warning)}.need b{display:block;font:500 14px/20px var(--font-sans)}.need span{font:400 13px/18px var(--font-sans);color:var(--muted-foreground)}'
  + '.else{margin:0;font:400 13px/20px var(--font-sans);color:var(--muted-foreground)}.else a{color:var(--foreground);text-decoration:underline;text-underline-offset:3px}'
  + '.fields{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:var(--space-4)}.switches{display:grid;gap:var(--space-4)}'
  + '.foot{margin:0;font:400 13px/20px var(--font-sans);color:var(--muted-foreground)}'
  + '.line{display:flex;flex-wrap:wrap;gap:var(--space-3);align-items:center;justify-content:space-between;padding:var(--space-3) 0;border-top:1px solid var(--border)}.line:first-child{border-top:0;padding-top:0}.line>div{flex:1 1 320px;min-width:0}.line b{font:500 14px/20px var(--font-sans)}.line p{margin:2px 0 0;font:400 13px/20px var(--font-sans);color:var(--muted-foreground)}'
  + '.dz{border:1px solid var(--danger);border-radius:var(--radius-lg);background:var(--card)}.dz__head{padding:var(--space-4) var(--space-5) var(--space-2)}.dz__head h2{margin:0;font:600 16px/24px var(--font-sans);color:var(--danger)}.dz__head p{margin:2px 0 0;font:400 13px/20px var(--font-sans);color:var(--muted-foreground)}'
  + '.dz__row{display:flex;flex-wrap:wrap;gap:var(--space-3);align-items:center;justify-content:space-between;padding:var(--space-4) var(--space-5);border-top:1px solid var(--border)}.dz__text{flex:1 1 360px;min-width:0}.dz__text b{font:500 14px/20px var(--font-sans)}.dz__text p{margin:2px 0 0;font:400 13px/20px var(--font-sans);color:var(--muted-foreground)}'
  + '.savebar{position:sticky;bottom:var(--space-4);z-index:5;display:flex;flex-wrap:wrap;gap:var(--space-3);align-items:center;justify-content:space-between;padding:var(--space-3) var(--space-5);border:1px solid var(--border);border-radius:var(--radius-lg);background:var(--popover,var(--card));box-shadow:0 8px 24px rgba(0,0,0,.35)}'
  + '.savebar b{font:500 14px/20px var(--font-sans)}.savebar .acts{display:flex;gap:var(--space-2)}.savebar.err{border-color:var(--danger)}.savebar.err b{color:var(--danger)}'
  + '.changed{box-shadow:inset 3px 0 0 var(--primary)}.mark{display:inline-block;margin-left:var(--space-2);padding:0 6px;border-radius:999px;background:var(--brand-subtle);color:var(--brand-subtle-foreground);font:500 11px/18px var(--font-sans)}'
  + '.hl{outline:2px solid var(--ring,var(--primary));outline-offset:4px;border-radius:var(--radius-md)}'
  + '.uses{list-style:none;margin:0;padding:0}.uses>li{display:grid;grid-template-columns:minmax(0,1fr) 120px 140px;gap:var(--space-4);align-items:start;padding:var(--space-4) var(--space-5);border-top:1px solid var(--border)}.uses>li:first-child{border-top:0}'
  + '.uses .m{font:400 13px/20px var(--font-sans);color:var(--muted-foreground);text-align:right;font-variant-numeric:tabular-nums}.uses .m b{display:block;color:var(--foreground);font-weight:500}'
  + '.sent{grid-column:1/-1;margin:0;padding:var(--space-3) var(--space-4);border-radius:var(--radius-md);background:var(--muted);font:400 13px/20px var(--font-sans)}.sent ul{margin:4px 0 0;padding-left:18px;display:grid;gap:2px;color:var(--muted-foreground)}'
  + '.sub{display:flex;flex-wrap:wrap;gap:var(--space-3);align-items:center;justify-content:space-between;padding:var(--space-3) var(--space-5);border-top:1px solid var(--border);background:var(--muted)}'
  + '.res{list-style:none;margin:0;padding:0}.res li{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:var(--space-3);align-items:center;padding:var(--space-3) var(--space-5);border-top:1px solid var(--border)}.res li:first-child{border-top:0}.res b{font:500 14px/20px var(--font-sans)}.res b mark{background:transparent;color:var(--primary);font-weight:600}.res span{display:block;font:400 13px/18px var(--font-sans);color:var(--muted-foreground)}'
  + '.rule{display:grid;gap:var(--space-2);padding:var(--space-4) var(--space-5);border:1px dashed var(--border);border-radius:var(--radius-md);background:var(--card)}.rule h3{margin:0;font:600 14px/20px var(--font-sans)}.rule ul,.rule ol{margin:0;padding-left:18px;display:grid;gap:4px;font:400 13px/20px var(--font-sans);color:var(--muted-foreground)}'
  + '.lay{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:var(--space-4);align-items:stretch}.wire{height:150px;display:grid;gap:6px;padding:10px;border:1px solid var(--border);border-radius:var(--radius-md);background:var(--muted)}'
  + '.wire i{display:block;border-radius:4px;background:var(--border)}.wire .p{background:var(--brand-subtle)}.wire.b{grid-template-columns:70px 1fr}.wire.a{grid-template-columns:repeat(3,1fr);grid-template-rows:20px 1fr 1fr}.wire.a i:first-child{grid-column:1/-1}.wire.c{grid-template-columns:1fr;grid-template-rows:20px 1fr 30px}'
  + '.pc{margin:var(--space-3) 0 0;padding-left:18px;display:grid;gap:4px;font:400 13px/20px var(--font-sans);color:var(--muted-foreground)}'
  + '.prob{counter-reset:p;list-style:none;margin:0;padding:0}.prob li{counter-increment:p;display:grid;grid-template-columns:28px minmax(0,1fr);gap:var(--space-3);padding:var(--space-3) var(--space-5);border-top:1px solid var(--border)}.prob li:first-child{border-top:0}.prob li::before{content:counter(p);font:600 14px/20px var(--font-sans);color:var(--primary)}.prob b{font:500 14px/20px var(--font-sans)}.prob p{margin:2px 0 0;font:400 13px/20px var(--font-sans);color:var(--muted-foreground)}'
  + '.measure{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:var(--space-4)}'
  + '.back{display:inline-flex;align-items:center;gap:4px;font:500 14px/20px var(--font-sans);color:var(--muted-foreground);text-decoration:none}.back .uo-icon{width:16px;height:16px}'
  + '.pl{list-style:none;margin:0;padding:0}.pl li{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:var(--space-3);align-items:center;padding:var(--space-3) var(--space-4);border-top:1px solid var(--border)}.pl li:first-child{border-top:0}.pl b{display:block;font:500 15px/22px var(--font-sans)}.pl span{display:block;font:400 13px/18px var(--font-sans);color:var(--muted-foreground)}.pl .uo-icon{width:18px;height:18px;color:var(--muted-foreground)}'
  + '.rowmenu{position:relative;display:inline-flex}.rowmenu .uo-menu{left:auto;right:0;top:calc(100% + 4px);min-width:240px}.rowmenu .uo-menu__item.danger{color:var(--danger)}'
  + '.dlgbg{min-height:100%;display:grid;place-items:start center;padding:var(--space-8) var(--space-6);background:var(--muted)}'
  + '@media (max-width:1023px){.fields{grid-template-columns:minmax(0,1fr)}.uses>li{grid-template-columns:repeat(2,minmax(0,1fr))}.uses>li>.colsm,.uses .sent{grid-column:1/-1}.uses .m{text-align:left}.need li{grid-template-columns:24px minmax(0,1fr)}.need li>.uo-button,.need li>button{grid-column:2;justify-self:start}.ov li{grid-template-columns:minmax(0,1fr)}.ov .st{justify-content:flex-start}.savebar{bottom:0;border-radius:0;margin:0 calc(-1 * var(--space-4))}.measure{grid-template-columns:repeat(2,minmax(0,1fr))}}';
const G = 'Settings, made clear';
const page = (name, width, height, subtitle, body) => ({ name, group: G, width, height, subtitle, body, style: STYLE, pre: PRE });
const esc = text => text.replace(/'/g, '’');
const s = text => `'${esc(text)}'`;
const crumbs = (...labels) => `[${labels.map(label => `{ label: '${label}' }`).join(', ')}]`;
const shell = (crumb, body, active = 'settings') => `h(Shell, { active: '${active}', sections: ADM_NAV, user: BEKA, crumbs: ${crumb} },
  ${body})`;
const BADGE = (tone, label, dot = true) => `h(U.Badge, { tone: '${tone}'${dot ? ', dot: true' : ''} }, ${s(label)})`;
const BTN = (label, variant = 'outline', icon) => `h(U.Button, { size: 'sm', variant: '${variant}'${icon ? `, icon: '${icon}'` : ''} }, ${s(label)})`;
const RULE = (title, items) => `h('div', { className: 'rule' }, h('h3', null, ${s(title)}), h('ul', null, ${items.map(item => `h('li', null, ${s(item)})`).join(', ')}))`;
const SW = (label, description, checked) => `h(U.Switch, { label: ${s(label)}, description: ${s(description)}, checked: ${checked} })`;
const INPUT = (label, value, hint, extra = '') => `h(U.Input, { label: ${s(label)}, inputMode: 'numeric', value: '${value}'${hint ? `, hint: ${s(hint)}` : ''}${extra} })`;
const FOOT = text => `h('p', { className: 'foot' }, ${s(text)})`;
const CARD = (title, description, ...children) => `h(U.Card, { title: ${s(title)}, description: ${s(description)} }, h('div', { className: 'switches' }, ${children.join(', ')}))`;

// The Settings list (left): search on top, then the six pages. A dot marks a page with something that needs you.
const PAGES = [['overview', 'Overview'], ['signin', 'Sign-in'], ['it', 'IT work', 'w'], ['help', 'Help requests'], ['claude', 'Claude'], ['google', 'Google Workspace', 'd']];
const SIDE = (active, query = '') => `h('div', { className: 'side' },
    h(U.Input, { 'aria-label': 'Search settings', icon: 'search', size: 'sm', placeholder: 'Search settings', value: ${s(query)} }),
    h(U.Card, { flush: true }, h('nav', { className: 'listnav', 'aria-label': 'Settings' }, ${PAGES.map(([key, label, dot]) => `h('a', { key: '${key}', href: '#', className: 'listnav__item${key === active ? ' is-active' : ''}'${key === active ? ", 'aria-current': 'page'" : ''} }, h('span', null, ${s(label)})${dot ? `, h('span', { className: 'dot${dot}', role: 'img', 'aria-label': '${dot === 'd' ? 'Broken: needs you' : 'Needs you'}' })` : ''})`).join(', ')})))`;
const LAYOUT = (active, title, description, content, opts = {}) => shell(crumbs('Admin', 'Settings', ...(active === 'overview' ? [] : [title])), `h(U.PageHeader, { title: 'Settings', description: 'Workspace-wide settings. Administrators only.' }),
  h('div', { className: 'listsgrid' }, ${SIDE(active, opts.query)},
    h('div', { className: 'col' }, ${active === 'overview' || opts.noTitle ? '' : `h('div', null, h('h2', { style: { margin: 0, font: '600 20px/28px var(--font-sans)' } }, ${s(title)}), h('p', { className: 'foot', style: { marginTop: '4px' } }, ${s(description)})), `}${content}))`);
const SAVEBAR = (count, error) => error
  ? `h('div', { className: 'savebar err', role: 'alert' }, h('div', null, h('b', null, ${s(error[0])}), h('p', { className: 'foot' }, ${s(error[1])})), h('div', { className: 'acts' }, ${BTN('Discard my changes', 'ghost')}, ${BTN('Reload', 'default')}))`
  : `h('div', { className: 'savebar', role: 'region', 'aria-label': 'Unsaved changes' }, h('b', null, ${s(`${count} ${count === 1 ? 'change' : 'changes'} not saved`)}), h('div', { className: 'acts' }, ${BTN('Discard', 'ghost')}, ${BTN('Save changes', 'default')}))`;
const DANGER = (description, rows) => `h('section', { className: 'dz', 'aria-label': 'Danger zone' }, h('div', { className: 'dz__head' }, h('h2', null, 'Danger zone'), h('p', null, ${s(description)})),
      ${rows.map(([title, text, state, button, wait]) => `h('div', { className: 'dz__row' }, h('div', { className: 'dz__text' }, h('b', null, ${s(title)}), ' ', ${state}, h('p', null, ${s(text)})${wait ? `, h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center', marginTop: '6px' } }, h('span', { style: { color: 'var(--warning)', font: '400 13px/20px var(--font-sans)' } }, ${s(wait)}), ${BTN('Save changes', 'outline')})` : ''}), ${wait ? `h(U.Button, { size: 'sm', variant: 'destructive', disabled: true }, ${s(button)})` : BTN(button, 'destructive')})`).join(',\n      ')})`;

// Overview ------------------------------------------------------------------------------------------------------------------------
const NEEDS = `h(U.Card, { title: 'Needs you', description: 'Things that stop a setting from working. They go away once fixed.', flush: true },
      h('ul', { className: 'need' },
        h('li', null, h(U.Icon, { name: 'circle-alert', className: 'd' }), h('div', null, h('b', null, 'Cedar Line Carriers: Google refused its key'), h('span', null, 'Its emails are checked by hand until a new key passes the test. Since Dec 16, 2:21 PM.')), ${BTN('Replace key')}),
        h('li', null, h(U.Icon, { name: 'triangle-alert', className: 'w' }), h('div', null, h('b', null, 'No emergency administrator'), h('span', null, 'If you are away or lose your authenticator, nobody can manage staff accounts.')), ${BTN('Set one up')})))`;
const OV_ROW = (title, text, states) => `h('li', null, h('div', null, h('b', null, ${s(title)}), h('p', null, ${s(text)})), h('div', { className: 'st' }, ${states.join(', ')}), ${BTN('Open', 'ghost', 'chevron-right')})`;
const OVERVIEW_ROWS = `h(U.Card, { title: 'Everything in Settings', flush: true }, h('ul', { className: 'ov' },
        ${OV_ROW('Sign-in', 'Who must use two-step verification, and signing in with Google.', [BADGE('neutral', 'Two-step: administrators only'), BADGE('success', 'Google sign-in: 2 of 3 accounts')])},
        ${OV_ROW('IT work', 'When IT tasks are due, and who covers when IT is away.', [BADGE('neutral', 'Setup in 2 days'), BADGE('warning', 'No emergency administrator')])},
        ${OV_ROW('Help requests', 'How staff ask IT for help on Telegram, and how fast IT answers.', [BADGE('success', '/it in 2 groups'), BADGE('neutral', 'Group chats not read')])},
        ${OV_ROW('Claude', 'What Claude reads for claims, IT help and Co-driver, and each monthly limit.', [BADGE('success', 'Connected'), BADGE('info', '7 of 9 uses on')])},
        ${OV_ROW('Google Workspace', 'The company’s and each MC’s Google account: checks, sign-in and one-click actions.', [BADGE('success', '2 connected'), BADGE('danger', '1 needs a new key')])}))`;
const ELSE = `h('p', { className: 'else' }, 'Elsewhere in Admin: ', h('a', { href: '#' }, 'Telegram groups and alerts'), ', ', h('a', { href: '#' }, 'Security'), ' (lockouts, devices, each person’s two-step), ', h('a', { href: '#' }, 'System health'), ', ', h('a', { href: '#' }, 'Keeping records'), '. Search finds their settings too.')`;
const OVERVIEW = LAYOUT('overview', '', '', `${NEEDS},
      ${OVERVIEW_ROWS},
      ${ELSE}`);

// Search --------------------------------------------------------------------------------------------------------------------------
const RES = (title, where, value) => `h('li', null, h('div', null, h('b', null, ${title}), h('span', null, ${s(where)})), h('span', { className: 'small muted' }, ${s(value)}))`;
const M = (before, hit, after = '') => `${s(before)}, h('mark', null, ${s(hit)}), ${s(after)}`;
const SEARCH = LAYOUT('overview', '', '', `h(U.Card, { title: '7 settings match “limit”', description: 'Also found by: month, cost, how many. Pick one to open its page; the field is highlighted.', flush: true },
      h('ul', { className: 'res' },
        ${RES(M('Claims messages a month (', 'limit', ')'), 'Claude › Claims', '143 of 300')},
        ${RES(M('Translations and drafts a month (', 'limit', ')'), 'Claude › Claims', '1,290 of 3,000')},
        ${RES(M('Unclear mentions a month (', 'limit', ')'), 'Claude › IT help', '12 of 300')},
        ${RES(M('Group chat checks a month (', 'limit', ')'), 'Claude › IT help', '41 of 300')},
        ${RES(M('IT and admin uses a month (', 'limit', ')'), 'Claude › IT and admin', '19 of 200')},
        ${RES(M('Co-driver questions a month and each person a day (', 'limit', 's)'), 'Claude › Co-driver', '112 of 300 · 20 a day')},
        ${RES(M('Requests one person may open an hour (', 'limit', ')'), 'Help requests › Answering', '5 an hour')})),
    ${RULE('Search', [
      'Finds any setting by its name or a common word: 2FA finds two-step verification, AI finds Claude, cost and limit find the monthly limits, key finds the Google keys.',
      'It also lists settings that live on other Admin pages, marked with where they are: Telegram › Where each alert goes, Keeping records › Delete records past their period, Insurance › Groups and keywords, Staff accounts › Emergency administrator.',
      'It runs in the browser over a fixed list; nothing typed is sent or kept. Esc clears it; the arrows and Enter pick a result.',
      'No match: “No setting matches “wifi”. Try another word, or open a page from the list.”'])}`, { query: 'limit' });

// Sign-in -------------------------------------------------------------------------------------------------------------------------
const SIGNIN = LAYOUT('signin', 'Sign-in', 'Who must use two-step verification, and signing in with Google.', `h(U.Card, { title: 'Two-step verification', description: 'A code from an app or an email, after the password.' },
      h(U.DescriptionList, { layout: 'rows', items: [{ label: 'Administrators', value: 'Always required' }, { label: 'Everyone else', value: 'Their own choice, in Account security (12 of 12 have it on)' }] }),
      h('p', { className: 'else', style: { marginTop: '12px' } }, 'To reset someone’s two-step verification or unlink their Google, use ', h('a', { href: '#' }, 'Security › People'), '.')),
    h(U.Card, { title: 'Sign in with Google', description: 'Staff who linked their company Google account can sign in with it. Two-step verification still applies. One row per Google account.' },
      h('div', { className: 'switches' }, ${SW('Main company · northwind.example.test', '2 people have linked Google. Saved with the page.', true)}),
      h('div', { className: 'line', style: { marginTop: '12px', paddingTop: '12px', borderTop: '1px solid var(--border)' } }, h('div', null, h('b', null, 'Bluebird Logistics · bluebird.example.test'), ' ', ${BADGE('success', 'On')}, h('p', null, 'Nobody has linked Google yet. Turning on or off asks for your authenticator code, so it applies at once.')), ${BTN('Turn off…')}),
      h('div', { className: 'line' }, h('div', null, h('b', null, 'Cedar Line Carriers · cedar.example.test'), ' ', ${BADGE('neutral', 'Off')}, h('p', null, 'Google refused its key, so sign-in can’t be turned on until a new key passes the test.')), h(U.Button, { size: 'sm', variant: 'outline', disabled: true }, 'Turn on…')),
      h('p', { className: 'else', style: { marginTop: '8px' } }, 'Keys and checks for each account are in ', h('a', { href: '#' }, 'Google Workspace'), '. A sign-in that isn’t set up in the server’s settings shows “Not set up” here, with no button.')),
    ${DANGER('These change how everyone signs in. Each asks first and takes effect at once.', [
      ['Require two-step verification for all staff', 'Anyone who hasn’t set it up is stopped at their next click until they do. Today only administrators must.', BADGE('neutral', 'Off'), 'Require for all staff…']])}`);
const ALL_STAFF = `h('div', { className: 'dlgbg' }, h(U.Dialog, { title: 'Require two-step verification for all staff?', tone: 'danger', size: 'sm', description: 'Takes effect at once, for every staff account.',
    actions: [h(U.Button, { key: 'c', variant: 'ghost' }, 'Cancel'), h(U.Button, { key: 'r', variant: 'destructive' }, 'Require for all staff')] },
    h('div', { className: 'switches small' }, h('p', null, 'Anyone without it is stopped at their next click and asked to set it up before they can go on. Today 12 of 12 have it on, so nobody is stopped now.'), h('p', { className: 'muted' }, 'You can turn this back to administrators only from the same place.'))))`;

// Security › People (where each person's two-step and Google link move) ----------------------------------------------------------
const PERSON = (name, email, two, google, last, open, role = 'Dispatch manager', devices = '1') => `{ p: h(U.Person, { name: '${name}', secondary: '${email}' }), r: '${role}', t: ${two}, d: '${devices}', g: ${google}, l: '${last}', x: h('div', { className: 'rowmenu' }, h(U.Button, { size: 'sm', variant: 'ghost', icon: 'ellipsis', 'aria-label': 'Actions for ${name}', 'aria-expanded': '${open}' })${open ? `, h('div', { className: 'uo-menu', role: 'menu' }, h('button', { className: 'uo-menu__item', role: 'menuitem' }, 'Forget devices'), h('button', { className: 'uo-menu__item danger', role: 'menuitem' }, 'Reset two-step verification…'), h('button', { className: 'uo-menu__item danger', role: 'menuitem' }, 'Unlink Google…'))` : ''}) }`;
const PEOPLE = shell(crumbs('Admin', 'Security'), `h(U.PageHeader, { title: 'Security', description: 'Lockouts, trusted devices, last sign-ins and the security history.' }),
  h(U.Card, { title: 'People', description: '12 staff. Each person’s two-step verification, Google link and devices, with what you can do in the row’s menu.', flush: true },
    h(U.Table, { caption: 'People', columns: [{ key: 'p', label: 'Person' }, { key: 'r', label: 'Role', muted: true }, { key: 't', label: 'Two-step' }, { key: 'd', label: 'Trusted devices', muted: true }, { key: 'g', label: 'Google' }, { key: 'l', label: 'Last sign-in', muted: true }, { key: 'x', label: 'Actions', srOnly: true, align: 'right' }],
      rows: [${[
        PERSON('Jamie Ellis', 'jamie.ellis@example.test', BADGE('success', 'Email codes'), 'null', 'Today, 9:12 AM', false, 'GM'),
        PERSON('Taylor Brooks', 'taylor.brooks@example.test', BADGE('success', 'Email codes'), BADGE('success', 'Linked · email differs'), 'Today, 8:40 AM', true, 'IT specialist', '2'),
        PERSON('Casey Nguyen', 'casey.nguyen@example.test', BADGE('success', 'Email codes'), 'null', 'Yesterday', false),
        PERSON('Robin Hayes', 'robin.hayes@example.test', BADGE('success', 'Email codes'), 'null', 'Dec 14', false)].join(',\n        ')}] })),
  ${RULE('Moved here from Settings', [
    'Settings had a second table of the same people for two-step verification and Google. Now one table holds every per-person security action: Unlock (shown on the row while locked), Forget devices, Reset two-step verification and Unlink Google, each with today’s dialog. Today’s columns stay; Google is added.',
    'The page reads the staff list as well as the security list and joins them (Google links come from the staff list), so the API stays as it is.',
    'Forget devices was a button in its own column; it joins the menu. Each item shows only when it applies, as today: Unlock while locked, Forget devices with a trusted device, Reset with two-step on, Unlink with Google linked. Reset and Unlink are red and always ask first. Your own row has no menu: use Account security.'])}`);

// IT work -------------------------------------------------------------------------------------------------------------------------
const IT = LAYOUT('it', 'IT work', 'When IT tasks are due, and who covers when IT is away.', `h(U.Card, { title: 'Due dates for IT tasks', description: 'Business days from when the task is created. Weekends and US federal holidays don’t count.' },
      h('div', { className: 'fields' },
        h('div', { className: 'changed', style: { paddingLeft: '12px' } }, ${INPUT('New hire setup', '3', 'When no first day was recorded. With one, setup is due the day before.')}),
        ${INPUT('Company account requests', '2', 'Closing an account, or new accounts for a move')},
        ${INPUT('Team lead sign-ins', '1', 'Creating or turning off a sign-in')},
        ${INPUT('Load board seats', '2', 'From when IT was asked')}),
      h('p', { className: 'foot', style: { marginTop: '12px' } }, 'Removals and leave are due on their own day. Last changed Dec 15 by Morgan Ellis.')),
    h(U.Card, { title: 'When IT is away', description: 'Who keeps IT’s work moving. Nothing to set here; each line says where it changes.' },
      h('div', { className: 'line' }, h('div', null, h('b', null, 'IT’s alerts go to'), h('p', null, 'Taylor Brooks (IT specialist). Administrators get them too whenever no IT specialist is on Telegram.')), ${BADGE('success', 'On Telegram')}),
      h('div', { className: 'line' }, h('div', null, h('b', null, 'Overdue removals'), h('p', null, 'IT gets a reminder each business morning; after a full day the GM, Jamie Ellis, gets a daily count.')), ${BADGE('success', 'On Telegram')}),
      h('div', { className: 'line' }, h('div', null, h('b', null, 'Emergency administrator'), h('p', null, 'None. A second administrator whose password and authenticator stay sealed, for when you are away or locked out.')), ${BTN('Set one up in Staff accounts')})),
    ${SAVEBAR(1)}`);

// Help requests -------------------------------------------------------------------------------------------------------------------
const PROBLEM = ['не работает', 'не могу войти', 'ошибк*', 'завис*', 'not working', 'can’t log in', 'locked out', 'иштебей'];
const HELP = LAYOUT('help', 'Help requests', 'How staff ask IT for help on Telegram, and how fast IT answers.', `h(U.Card, { title: 'How requests come in' },
      h('div', { className: 'switches' },
        ${SW('Private chats with the bot', 'Staff who connected Telegram can write the bot directly. Anyone else is told to ask their manager.', true)},
        ${SW('@mentions of IT', 'In groups that take /it, a message naming an IT person becomes a request. Thanks and greetings are dropped.', true)}),
      h('div', { style: { marginTop: '16px' } }, h(U.Field, { label: 'Groups that take /it', hint: 'Department groups see IT’s answers. In team groups IT answers privately and the group sees only the number. Drivers’ claims groups never take /it.' },
        h('div', { className: 'switches' }, h(U.Checkbox, { label: 'Dispatch managers', description: 'Department group', checked: true }), h(U.Checkbox, { label: 'Avery team', description: 'Team group', checked: true }), h(U.Checkbox, { label: 'Safety', description: 'Department group', checked: false }), h('p', { className: 'foot' }, '3 of 3 linked groups. With more than 8, a filter (department or team) and a search show above the list.'))))),
    h(U.Card, { title: 'Answering' },
      h('div', { className: 'fields' }, ${INPUT('Answer within', '4', 'Hours, counted Mon–Fri 8 AM–6 PM Eastern')}, ${INPUT('Requests one person may open an hour', '5', 'From 1 to 50')})),
    h(U.Card, { title: 'Problem words', description: 'Used only while Read group chats for IT problems is on (Danger zone, below). A group message needs one of these to be looked at.' },
      h('div', { className: 'switches' },
        h(U.Textarea, { label: 'Problem words', rows: 6, value: '${esc(PROBLEM.join('\\n'))}', hint: 'One a line. Add * to find every ending. Have someone who writes Kyrgyz check those.' }),
        h('div', { className: 'row', style: { display: 'flex', gap: '8px', flexWrap: 'wrap' } }, ${BTN('Add suggested words', 'outline', 'plus')}, ${BTN('Try a message', 'outline', 'flask-conical')}),
        h('p', { className: 'foot' }, 'This month: 14 became requests, 1 was added to an open one, 18 Claude said weren’t for IT. Claude’s part and its limit: ', h('a', { href: '#', style: { color: 'var(--foreground)' } }, 'Claude › IT help'), '.'))),
    ${DANGER('These reach people in Telegram groups. Each asks first and takes effect at once.', [
      ['Read group chats for IT problems', 'In groups that take /it, a message with a problem word is checked (by Claude, if it’s on) and may become a possible request. Turning it on posts one notice in each of those groups, once, which can’t be taken back.', BADGE('neutral', 'Off'), 'Turn on…']])}`);
const GROUP_DIALOG = `h('div', { className: 'dlgbg' }, h(U.Dialog, { title: 'Read group chats for IT problems?', tone: 'danger', size: 'md', description: 'Takes effect at once in 2 groups: Dispatch managers and Avery team.',
    actions: [h(U.Button, { key: 'c', variant: 'ghost' }, 'Cancel'), h(U.Button, { key: 'r', variant: 'destructive' }, 'Turn on and post the notice')] },
    h('div', { className: 'switches small' },
      h('p', null, 'The bot posts exactly this once in each group, and in any group that takes /it later, followed by the same in Russian:'),
      h(U.Alert, { tone: 'info', title: 'From the IT bot' }, h('p', null, 'ℹ️ IT now reads messages in this group that mention a problem (like “не работает” or “can’t log in”), so IT can help without being asked. IT’s assistant, an AI service outside the company, may read them first, with numbers and emails hidden. Nothing else is saved or sent. Never post passwords here. To ask IT straight away, write /it and your problem.')), h(U.Button, { size: 'sm', variant: 'ghost' }, 'Show the Russian text'),
      h('p', { className: 'muted' }, 'The notice can’t be taken back. Turning this off later stops the reading; it posts nothing.'))))`;

// Claude --------------------------------------------------------------------------------------------------------------------------
const USE = (name, text, on, month, cost, sent, extra = '') => `h('li', null,
          h('div', { className: 'colsm' }, ${on === 'follows' ? `h('div', { className: 'line', style: { borderTop: 0, padding: 0 } }, h('div', null, h('b', null, ${s(name)}), h('p', null, ${s(text)})), ${BADGE('neutral', 'Off · set on Help requests')})` : `h(U.Switch, { label: ${s(name)}, description: ${s(text)}, checked: ${on} })`}${extra}),
          h('div', { className: 'm' }, h('b', null, ${s(month[0])}), ${s(month[1])}),
          h('div', { className: 'm' }, h('b', null, ${s(cost[0])}), ${s(cost[1])})${sent ? `,
          h('div', { className: 'sent' }, h('button', { type: 'button', className: 'uo-btn uo-btn--ghost uo-btn--sm', 'aria-expanded': 'true', style: { paddingLeft: 0 } }, 'What is sent to Anthropic ▾'), h('ul', null, ${sent.map(item => `h('li', null, ${s(item)})`).join(', ')}))` : ''})`;
const GROUPCARD = (title, description, uses, limit, foot) => `h(U.Card, { title: ${s(title)}, description: ${s(description)}, flush: true },
        h('ul', { className: 'uses' }, ${uses.join(',\n        ')}),
        h('div', { className: 'sub' }, ${limit}${foot ? `, ${foot}` : ''}))`;
const LIM = (label, value, hint) => `h('div', { style: { minWidth: '260px' } }, ${INPUT(label, value, hint, ", width: 'sm'")})`;
const LINK = (label, icon = 'chevron-right') => `h(U.Button, { size: 'sm', variant: 'ghost', iconRight: '${icon}' }, ${s(label)})`;
const CLAUDE = LAYOUT('claude', 'Claude', 'What Claude reads, each part’s switch and its monthly limit. Claude is Anthropic’s service, outside the company.', `h(U.Card, { flush: true },
      h('div', { className: 'sub', style: { borderTop: 0, background: 'transparent' } }, h('div', null, h('b', null, 'Connected · Claude Opus 5.5 by Anthropic'), h('p', { className: 'foot' }, 'This month about $9.28 across every part. The workspace keeps counts, never the text.')), ${LINK('How Anthropic keeps what is sent', 'chevron-down')})),
    ${GROUPCARD('Claims', 'Drivers’ Telegram groups and the claims manager.', [
      USE('Check flagged claim messages', 'Claude reads messages the claims keywords flag and says whether each is a claim.', true, ['143', 'this month'], ['$0.72', 'about $0.005 each'],
        ['The message text with numbers of 4 or more digits, codes and emails hidden, and any caption.', 'Who sent it as a role only, whether it was forwarded, and the message it replies to, hidden the same way.', 'Never names of senders or groups, photos, PDFs, videos or workspace records. Names typed in a message aren’t removed.'],
        `, h('div', { style: { paddingLeft: '52px' } }, h(U.Checkbox, { label: 'Ask “Is this a claim?” in the group only when Claude thinks it’s one', checked: true }))`),
      USE('Translate and draft for claims', 'English for drivers’ messages on From Telegram, and Draft with Claude for the claims manager’s Russian and Kyrgyz words.', true, ['1,290', 'this month'], ['$2.61', '$0.002 / $0.01'])],
      `${LIM('Claims messages a month', '300', 'Then keywords alone decide until the 1st.')}, ${LIM('Translations and drafts a month', '3000', 'Then messages wait untranslated.')}, ${FOOT('This month: 19 ignored as clearly not claims, Claude couldn’t be reached twice (keywords decided).')}`,
      `h('div', { style: { display: 'flex', gap: '8px' } }, ${BTN('Try a message', 'outline', 'flask-conical')}, ${LINK('See how Claude did')})`)},
    ${GROUPCARD('IT help', 'Help requests from Telegram. Whether group chats are read at all is on Help requests.', [
      USE('Sort unclear mentions of IT', 'When the fixed rules can’t tell, Claude says whether a mention is a request.', true, ['12', 'this month'], ['$0.06', 'about $0.005 each']),
      USE('Read group chats for IT problems', 'Claude checks each group message with a problem word. Turned on and off on Help requests (Danger zone); only its limit is set here.', 'follows', ['41', 'this month'], ['$0.21', 'about $0.005 each'])],
      `${LIM('Unclear mentions a month', '300')}, ${LIM('Group chat checks a month', '300')}`)},
    ${GROUPCARD('IT and admin', 'Drafts for IT’s own work. Nothing about a person is sent.', [
      USE('Draft IT guides', 'How to do a checklist step, from the step’s words only. Shows on checklists once someone checks it.', true, ['6', 'this month'], ['$0.18', 'about $0.03 each']),
      USE('Morning plan', 'Write my plan on the home page orders Needs you, as Person 1, 2… Names are put back here.', true, ['4', 'this month'], ['$0.08', 'about $0.02 each']),
      USE('Draft notes and vendor messages', 'On a setup or removal step, from what IT typed, with names and numbers hidden.', true, ['9', 'this month'], ['$0.09', 'about $0.01 each'])],
      LIM('IT and admin uses a month', '200', 'Guides, plans and drafts together.'))},
    ${GROUPCARD('Co-driver', 'The floating assistant, for IT specialists and administrators.', [
      USE('Co-driver', 'Shows the Co-driver button on every page for IT. Off: the button doesn’t show.', true, ['112', 'this month'], ['$5.60', 'about $0.05 each']),
      USE('Screenshots', 'IT may tick a ticket’s screenshot or paste one, for one question. Hiding can’t cover what a picture shows.', false, ['0', 'this month'], ['$0.00', '$0.01 more each'])],
      `${LIM('Questions a month', '300')}, ${LIM('Each person a day', '20', 'Resets at midnight Eastern.')}, ${FOOT('Marked this month: 61 useful, 9 not. Costs are estimates until measured.')}`)},
    ${SAVEBAR(2)}`);
const CLAUDE_CONFLICT = LAYOUT('claude', 'Claude', 'What Claude reads, each part’s switch and its monthly limit. Claude is Anthropic’s service, outside the company.', `${GROUPCARD('Claims', 'Drivers’ Telegram groups and the claims manager.', [
      USE('Check flagged claim messages', 'Claude reads messages the claims keywords flag and says whether each is a claim.', true, ['143', 'this month'], ['$0.72', 'about $0.005 each']),
      USE('Translate and draft for claims', 'English for drivers’ messages on From Telegram, and Draft with Claude for the claims manager’s Russian and Kyrgyz words.', true, ['1,290', 'this month'], ['$2.61', '$0.002 / $0.01'])],
      `${LIM('Claims messages a month', '500', 'Not saved: changed by someone else.')}, ${LIM('Translations and drafts a month', '3000')}`)},
    ${GROUPCARD('Co-driver', 'The floating assistant, for IT specialists and administrators.', [
      USE('Co-driver', 'Shows the Co-driver button on every page for IT. Off: the button doesn’t show.', true, ['112', 'this month'], ['$5.60', 'about $0.05 each'])],
      `${LIM('Questions a month', '400', 'Saved.')}, ${LIM('Each person a day', '20')}`)},
    ${SAVEBAR(0, ['Claims wasn’t saved: someone else changed it a moment ago.', 'Your Co-driver change was saved. Reload to see their change to Claims, then make yours again.'])},
    ${RULE('One save bar per page', [
      'Any change shows the bar: “2 changes not saved · Discard · Save changes”. A changed field gets a mark on its left edge. Leaving the page with changes asks first, inside the workspace and when closing the tab.',
      'Save changes saves each changed card in page order (each still has its own address and version, so the API stays as it is). Saved: a “Saved” toast and the bar goes.',
      'If one card is refused, the ones before it stay saved and the bar says which wasn’t, as here. A value out of range keeps Save changes off and the field says its range.',
      'Danger zone buttons are never part of the bar: each asks in its own dialog and applies at once.'])}`, { noTitle: false });

// Google Workspace ----------------------------------------------------------------------------------------------------------------
const CONN = (name, domain, state, parts, button) => `{ c: h(U.Person, { name: ${s(name)}, secondary: ${s(domain)} }), s: ${state}, p: h('div', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap' } }, ${parts.join(', ')}), x: ${button} }`;
const ON = label => BADGE('success', label, false), OFF = label => BADGE('neutral', label, false);
const GOOGLE = LAYOUT('google', 'Google Workspace', 'One connection per Google account: the main company’s and each MC’s own.', `h(U.Card, { title: 'Connections', description: 'An email is checked against the connection for its domain; other domains stay checked by hand.', flush: true, actions: h(U.Button, { size: 'sm', icon: 'plus' }, 'Add an MC’s Google account') },
      h(U.Table, { caption: 'Google connections', columns: [{ key: 'c', label: 'Account' }, { key: 's', label: 'State' }, { key: 'p', label: 'Parts on' }, { key: 'x', label: 'Actions', srOnly: true, align: 'right' }],
        rows: [${[
          CONN('Main company', 'northwind.example.test', BADGE('success', 'Connected'), [ON('Checks'), ON('Actions'), ON('Sign-in')], BTN('Open', 'ghost')),
          CONN('Cedar Line Carriers', 'cedar.example.test · MC 700303', BADGE('danger', 'Google refused the key'), [OFF('Checks paused'), OFF('Actions off'), OFF('Sign-in off')], BTN('Replace key')),
          CONN('Bluebird Logistics', 'bluebird.example.test · MC 700202', BADGE('success', 'Connected'), [ON('Checks'), ON('Actions'), ON('Sign-in')], BTN('Open', 'ghost'))].join(',\n          ')}] })),
    h(U.Disclosure, { title: 'Why one key per MC, and where keys live' }, h('p', { className: 'small muted' }, 'Each MC is a separate Google account, so a leaked key reaches one company only. The main key stays in the server’s settings; MC keys are pasted here once, stored encrypted and never shown again.'))`);
const GOOGLE_MAIN = LAYOUT('google', 'Main company · northwind.example.test', 'Connected · last test Dec 15, everything worked · last read today, 2:09 PM, 64 users.', `h('a', { href: '#', className: 'back' }, h(U.Icon, { name: 'chevron-left' }), 'Google Workspace'),
    h(U.Card, { title: 'Checks', description: 'Reads Google every hour from 7 AM to 7 PM Eastern and when a checklist opens. Never changes Google.', actions: ${BTN('Test connection')} },
      h('div', { className: 'switches' }, ${SW('Read-only checks', 'Shows what Google says on IT’s checklists and in Compared with Google. Turning it off turns one-click actions off too.', true)},
        h(U.Input, { label: 'Dispatch group', value: 'dispatch@northwind.example.test', hint: 'The group the checklists’ Dispatch group step means. Empty skips the group checks.' }))),
    h(U.Card, { title: 'Sign in with Google' }, h('div', { className: 'line' }, h('div', null, h('b', null, 'On'), h('p', null, '2 people have linked Google. Turned on and off on Sign-in, with the other accounts.')), ${BTN('Change on Sign-in', 'ghost', 'arrow-right')})),
    h(U.Card, { title: 'Before Create in Google', description: 'Google can’t show these two settings, so you confirm them. Create waits for both.' },
      h('div', { className: 'switches' }, h(U.Checkbox, { label: '/Dispatch and /Support give licences automatically', description: 'Confirmed Dec 14 by Morgan Ellis', checked: true }), h(U.Checkbox, { label: 'Automatic forwarding to outside addresses is off', description: 'Confirmed Dec 14 by Morgan Ellis', checked: true }))),
    h(U.Disclosure, { title: 'Technical details', summary: 'Service account, key, what it may read and change, sign-in address' }, h(U.DescriptionList, { layout: 'rows', items: [{ label: 'Service account', value: 'ugem-workspace@ugem-integration.iam.gserviceaccount.example.test' }, { label: 'Key', value: 'In the server’s settings; Google expires it after 90 days' }, { label: 'May read', value: 'Every user, and the Dispatch group’s members' }, { label: 'May change', value: 'Users in /Dispatch, /Support and /Leavers, only when IT presses a button' }, { label: 'Sign-in address', value: 'https://workspace.example.test/login/google' }] })),
    ${DANGER('These change accounts in Google. Each asks first and takes effect at once.', [
      ['One-click actions on IT checklists', 'Create, Archive or Suspend, Restore, and a new password for a kept email. Nothing runs by itself; each button asks and is recorded.', BADGE('success', 'On'), 'Turn off…']])}`, {});
const GOOGLE_MC_DANGER = `${DANGER('These change accounts in Google or remove this connection. Each asks first.', [
      ['One-click actions on IT checklists', 'In Bluebird’s /Dispatch, /Support and /Leavers only. Turning on needs both confirmations above and a fresh authenticator code in the dialog.', BADGE('success', 'On'), 'Turn off…'],
      ['Remove this connection', 'Bluebird’s emails go back to being checked by hand and its staff can’t sign in with Google. You type the domain to confirm.', '\'\'', 'Remove connection…']])}`;
const GOOGLE_MC = LAYOUT('google', 'Bluebird Logistics · bluebird.example.test', 'Connected · MC 700202 · key added Dec 14 by Alex Morgan, replace by Mar 14.', `h('a', { href: '#', className: 'back' }, h(U.Icon, { name: 'chevron-left' }), 'Google Workspace'),
    h(U.Card, { title: 'Checks', actions: ${BTN('Test connection')} }, h('div', { className: 'switches' }, ${SW('Read-only checks', 'Shows what Google says on IT’s checklists for @bluebird.example.test emails. Turning it off turns one-click actions off too.', true)},
      h(U.Input, { label: 'Dispatch group', value: 'dispatch@bluebird.example.test', hint: 'Empty skips the group checks.' }))),
    h(U.Card, { title: 'Before Create in Google', description: 'Confirm these in Bluebird’s Admin console. Saved with the page, like the main company’s; Create waits for both.' },
      h('div', { className: 'switches' }, h(U.Checkbox, { label: '/Dispatch and /Support give licences automatically', description: 'Confirmed Dec 14 by Alex Morgan', checked: true }), h(U.Checkbox, { label: 'Automatic forwarding to outside addresses is off', description: 'Confirmed Dec 14 by Alex Morgan', checked: true }))),
    h(U.Card, { title: 'Sign in with Google' }, h('div', { className: 'line' }, h('div', null, h('b', null, 'On'), h('p', null, 'Turned on and off on Sign-in, with the other accounts.')), ${BTN('Change on Sign-in', 'ghost', 'arrow-right')})),
    h(U.Disclosure, { title: 'Technical details', summary: 'Service account, key ID, sign-in client' }, h('p', { className: 'small muted' }, 'As today.')),
    ${GOOGLE_MC_DANGER}`);

// Phones --------------------------------------------------------------------------------------------------------------------------
const PL = (title, state, badge) => `h('li', null, h('div', null, h('b', null, ${s(title)}), h('span', null, ${s(state)})), h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center' } }, ${badge || 'null'}, h(U.Icon, { name: 'chevron-right' })))`;
const PHONE_HOME = shell(crumbs('Settings'), `h(U.PageHeader, { title: 'Settings', description: 'Workspace-wide settings. Administrators only.' }),
  h(U.Input, { 'aria-label': 'Search settings', icon: 'search', placeholder: 'Search settings' }),
  ${NEEDS},
  h(U.Card, { flush: true }, h('ul', { className: 'pl' },
    ${PL('Sign-in', 'Two-step: administrators only · Google sign-in: 2 of 3 accounts')},
    ${PL('IT work', 'Setup in 2 days · no emergency administrator', BADGE('warning', '1', false))},
    ${PL('Help requests', '/it in 2 groups · group chats not read')},
    ${PL('Claude', 'Connected · 7 of 9 uses on')},
    ${PL('Google Workspace', '2 connected · 1 needs a new key', BADGE('danger', '1', false))})),
  ${ELSE}`);
const PHONE_HELP = shell(crumbs('Settings', 'Help requests'), `  h('div', null, h('h1', { style: { margin: 0, font: '600 24px/32px var(--font-sans)' } }, 'Help requests'), h('p', { className: 'foot', style: { marginTop: '4px' } }, 'How staff ask IT for help on Telegram, and how fast IT answers.')),
  h(U.Card, { title: 'How requests come in' }, h('div', { className: 'switches' }, ${SW('Private chats with the bot', 'Staff who connected Telegram can write the bot directly.', true)}, ${SW('@mentions of IT', 'A message naming an IT person becomes a request.', true)})),
  h(U.Card, { title: 'Answering' }, h('div', { className: 'fields' }, ${INPUT('Answer within', '4', 'Hours, in IT’s hours')}, ${INPUT('Requests one person may open an hour', '5', '1 to 50')})),
  ${SAVEBAR(1)}`);
const PHONE_CLAUDE = shell(crumbs('Settings', 'Claude'), `  h('div', null, h('h1', { style: { margin: 0, font: '600 24px/32px var(--font-sans)' } }, 'Claude'), h('p', { className: 'foot', style: { marginTop: '4px' } }, 'Connected · about $9.28 this month.')),
  ${GROUPCARD('Co-driver', 'The floating assistant, for IT.', [
    USE('Co-driver', 'Shows the Co-driver button for IT.', true, ['112', 'questions this month'], ['$5.60', 'about $0.05 each']),
    USE('Screenshots', 'IT may tick or paste a screenshot for one question.', false, ['0', 'this month'], ['$0.00', '$0.01 more each'])],
    `${LIM('Questions a month', '300')}, ${LIM('Each person a day', '20')}`)},
  ${RULE('On a phone', [
    'The Settings list is the home: each row shows its state, Needs you comes first, search on top. A page opens with ‹ Settings in the top bar to go back.',
    'Each Claude part is one block: its switch, then this month and the cost under it. Limits stack.',
    'The save bar runs the full width at the bottom, above the keyboard; the Co-driver button moves up while it shows.'])}`);

// Today, the options and the map -------------------------------------------------------------------------------------------------
const STAT = (label, value, hint, tone) => `h(U.StatCard, { label: ${s(label)}, value: ${s(value)}, hint: ${s(hint)}${tone ? `, tone: '${tone}'` : ''} })`;
const PROB = (title, text) => `h('li', null, h('div', null, h('b', null, ${s(title)}), h('p', null, ${s(text)})))`;
const TODAY = shell(crumbs('Admin', 'Settings'), `h(U.PageHeader, { title: 'Settings today: what makes it hard', description: 'Measured in the live demo as an administrator, Dec 16, 2026. The review and every setting: docs/settings-ux/review.md.' }),
  h('div', { className: 'measure' }, ${STAT('Settings page', '5.3 screens', '4,784 px at 1366; 8.7 screens on a phone', 'danger')}, ${STAT('Save buttons', '7 + 2', 'Plus /it ticks that save at once', 'warning')}, ${STAT('Cards that only link', '5 of 12', 'Each repeats a sidebar item', 'warning')}, ${STAT('Places for Claude', '2 pages', 'Claude, and IT › Help requests', 'warning')}),
  h(U.Card, { title: 'The problems', flush: true }, h('ol', { className: 'prob' },
    ${PROB('Grouped by technology, not by task', '“Messages” holds Telegram, Claude and System health. Two Claude switches and a limit sit inside Help requests; the Claude page says “On Settings › IT”.')},
    ${PROB('Half the cards repeat the sidebar', 'Security, Telegram, System health, IT guides and Keeping records are links to menu items. “Security” means two things on one page.')},
    ${PROB('Things that aren’t settings take most of the room', 'A 12-row two-step table opens the page (a second per-person table beside Admin › Security’s); Cover when IT is away is a status; Is Claude helping? is a claims report above every Claude switch.')},
    ${PROB('Long, with no way to jump or search', 'One column of 5 screens, Claude another 5, Google two clicks deep with no state shown on the way.')},
    ${PROB('Several save models', 'Save requirement, Save targets, Save, four Saves on Claude, one Save for three Google switches; /it ticks save at once. Nothing shows what is unsaved, and leaving loses it.')},
    ${PROB('Dangerous switches beside everyday ones', 'Reading group chats (posts a notice in every group, for good) is a checkbox between “answer within” and the word list, under the same Save. One-click actions that change Google sit beside a text field.')},
    ${PROB('Inside words', '“/it on”, “IT words”, “section 69’s words decide”, “masked”, “Every use”, “Sensitivity”, “About each”, “Render’s settings”, “OAuth client”, “redirect URI”.')},
    ${PROB('Explanations too long, or missing', 'The help card opens with a 40-word sentence and IT words has three paragraphs, yet Settings never says whether Google is connected or that an MC’s key was refused.')},
    ${PROB('Phones', 'One column of 8.7 screens; each Save is far below its fields; the two-step table becomes stacked cards.')})))`);
const LAYOUTS = shell(crumbs('Admin', 'Settings'), `h(U.PageHeader, { title: 'Three ways to lay out Settings', description: 'All three keep every setting and the API as they are. B is recommended.' }),
  h('div', { className: 'lay' },
    h(U.Card, { title: 'A. A home with search and tiles' }, h('div', { className: 'wire a' }, h('i', { className: 'p' }), h('i'), h('i'), h('i'), h('i'), h('i'), h('i')),
      h('ul', { className: 'pc' }, h('li', null, 'Short pages, good on phones.'), h('li', null, 'Every move between categories goes back through the home.'), h('li', null, 'You lose sight of where you are.'))),
    h(U.Card, { title: 'B. A list on the left (recommended)', actions: h(U.Tag, { tone: 'primary' }, 'Recommended') }, h('div', { className: 'wire b' }, h('i', { className: 'p' }), h('i')),
      h('ul', { className: 'pc' }, h('li', null, 'The Lists page’s pattern, which staff know.'), h('li', null, 'One click between any two settings pages; always shows where you are.'), h('li', null, 'Each page has its own address and one save bar. On a phone the list becomes the home.'))),
    h(U.Card, { title: 'C. Each setting beside its feature' }, h('div', { className: 'wire c' }, h('i'), h('i', { className: 'p' }), h('i')),
      h('ul', { className: 'pc' }, h('li', null, 'Each setting sits next to what it changes.'), h('li', null, 'The one administrator must remember six places; Claude is split again.'), h('li', null, 'IT specialists can’t change them, so feature pages grow admin-only corners.')))),
  ${RULE('Recommended: B, borrowing from C only for things that aren’t settings', [
    'Each person’s two-step verification and Google link go to Admin › Security › People, beside Unlock and Forget devices.',
    'Is Claude helping? gets its own page under Claude (still administrators only).',
    'Links that repeat the sidebar go; search and one “Elsewhere in Admin” line find those pages.'])}`);
const MAP_ROWS = [
  ['Security › Required for', 'Sign-in › Danger zone', 'Require two-step verification for all staff'],
  ['Security › Staff table (Reset, Unlink Google)', 'Admin › Security › People, row menu', 'Reset two-step verification; Unlink Google'],
  ['Cards: Security, Telegram, System health, IT guides, Keeping records', 'Removed (sidebar); found by search and Elsewhere in Admin', '—'],
  ['IT › IT targets', 'IT work', 'Due dates for IT tasks'],
  ['IT › Cover when IT is away', 'IT work (read-only); no emergency administrator in Needs you', 'When IT is away'],
  ['IT › Help requests: hours, per hour, private chats, @mentions', 'Help requests › How requests come in, Answering', 'Answer within; Private chats with the bot; @mentions of IT'],
  ['IT › Help requests › Groups (/it on, saved at once)', 'Help requests › How requests come in', 'Groups that take /it (saved with the page)'],
  ['IT › Help requests › Let Claude sort unclear mentions, sortings a month', 'Claude › IT help', 'Sort unclear mentions of IT; a month'],
  ['IT › IT words › Look for IT problems in group messages', 'Help requests › Danger zone', 'Read group chats for IT problems'],
  ['IT › IT words › Problem words, Try a message, this month', 'Help requests › Problem words', 'Problem words'],
  ['IT › IT words › Keyword checks a month', 'Claude › IT help', 'Group chat checks a month'],
  ['Claude › Every use', 'Claude (the page is the list of uses)', '—'],
  ['Claude › Is Claude helping?', 'Claude › Claims › See how Claude did (own page)', 'How Claude did on claims'],
  ['Claude › Claude reads flagged messages, ask only, a month, Try', 'Claude › Claims', 'Check flagged claim messages'],
  ['Claude › Translations and drafts', 'Claude › Claims', 'Translate and draft for claims'],
  ['Claude › IT and admin', 'Claude › IT and admin', 'Draft IT guides; Morning plan; Draft notes and vendor messages'],
  ['Claude › Co-driver', 'Claude › Co-driver', 'Co-driver; Screenshots; Questions a month; Each person a day'],
  ['Claude › How Anthropic handles what is sent', 'Claude, top line (opens); What is sent in each row', '—'],
  ['Google › Connections, Add, Replace key', 'Google Workspace', '—'],
  ['Google › Main: checks, Dispatch group, sign-in, confirmations', 'Google Workspace › Main company', 'Before Create in Google (the confirmations)'],
  ['Google › One-click actions; an MC’s Remove', 'That connection’s Danger zone (a code in the dialog for an MC)', 'One-click actions on IT checklists; Remove this connection'],
  ['Google › Sign in with Google (main and each MC)', 'Sign-in › Sign in with Google, one row per account (an MC’s asks for its code)', 'Sign in with Google'],
  ['Google › an MC’s Dispatch group and two confirmations', 'That MC’s page, saved with the page', 'Dispatch group; Before Create in Google'],
  ['Google › connection facts', 'Technical details (opens)', '—']];
const MAP = shell(crumbs('Admin', 'Settings'), `h(U.PageHeader, { title: 'Every setting: where it goes', description: 'Nothing is added or removed; each setting keeps its endpoint and its rules. The full list, with how often and how risky: docs/settings-ux/review.md.' }),
  h(U.Card, { flush: true }, h(U.Table, { caption: 'Old to new', columns: [{ key: 'a', label: 'Now' }, { key: 'b', label: 'New place' }, { key: 'c', label: 'New name' }],
    rows: [${MAP_ROWS.map(([a, b, c]) => `{ a: ${s(a)}, b: ${s(b)}, c: ${s(c)} }`).join(',\n      ')}] }))`);

// Review fixes: reading on, a new group, a danger button waiting; empty and not-connected states; the phone Danger zone ----------
const HELP_ON = LAYOUT('help', 'Help requests', 'How staff ask IT for help on Telegram, and how fast IT answers.', `h(U.Card, { title: 'How requests come in' },
      h(U.Field, { label: 'Groups that take /it', hint: 'Department groups see IT’s answers. In team groups IT answers privately and the group sees only the number.' },
        h('div', { className: 'switches' }, h(U.Checkbox, { label: 'Dispatch managers', description: 'Department group', checked: true }), h(U.Checkbox, { label: 'Avery team', description: 'Team group', checked: true }),
          h('div', { className: 'changed', style: { paddingLeft: '12px' } }, h(U.Checkbox, { label: 'Safety', description: 'Department group', checked: true }),
            h(U.Alert, { tone: 'warning', title: 'Saving posts the IT notice in Safety' }, h('p', null, 'Read group chats for IT problems is on, so the bot posts its one notice in a group when it starts taking /it. Save changes asks once more before posting.')))))),
    ${DANGER('These reach people in Telegram groups. Each asks first and takes effect at once.', [
      ['Read group chats for IT problems', 'In groups that take /it, a message with a problem word is checked and may become a possible request.', BADGE('success', 'On'), 'Turn off…', 'Save or discard your changes first: this and the form change the same settings.']])},
    ${SAVEBAR(1)},
    ${RULE('Danger buttons and the save bar', [
      'A danger action and the form often save to the same record (Read group chats is part of the help settings; one-click actions are part of each Google connection). So while the page has unsaved changes, every danger button is off and says why; after a danger action, the page reloads that card.',
      'Every reason a danger button is off is said beside it: unsaved changes (with Save changes right there); “Save problem words first”; one-click actions with read-only checks off (“Turn read-only checks on first”); an MC’s actions before a test has passed and both confirmations are saved (“Test the connection and confirm both first”); sign-in that isn’t set up in the server’s settings (“Not set up”); an MC whose key Google refused (“Replace the key first”).',
      'While reading is on, ticking a new group shows this warning, and Save changes asks “Post the IT notice in Safety?” before saving.',
      'Turning Read-only checks off in the form also turns one-click actions off; the switch says so.'])}`);
const STATE = (title, body) => `h(U.Card, { title: ${s(title)} }, ${body})`;
const STATES = shell(crumbs('Admin', 'Settings'), `h(U.PageHeader, { title: 'Empty, not connected and older API', description: 'What each page shows when something isn’t there yet.' }),
  h('div', { className: 'fields' },
    ${STATE('Claude not connected', `h(U.Alert, { tone: 'info', title: 'Claude isn’t connected' }, h('p', null, 'An administrator adds the Claude API key in the server’s settings. Until then keywords and fixed rules decide. A part that is on stays on and can be turned off; one that is off can’t be turned on.')), h('p', { className: 'foot', style: { marginTop: '8px' } }, 'Overview: Claude · Not connected. Needs you lists it only while a part is on.')`)},
    ${STATE('No groups linked (Help requests)', `h(U.EmptyState, { icon: 'send', title: 'No groups linked yet', description: 'Link department and team groups on Admin › Telegram; they show here to take /it.' })`)},
    ${STATE('Google: no MC connections', `h('p', { className: 'small' }, 'Connections shows the main company only, with “Add an MC’s Google account”. Overview: Google Workspace · 1 connected.')`)},
    ${STATE('Older API', `h('ul', { className: 'pc', style: { marginTop: 0 } }, h('li', null, 'An endpoint that answers 404 hides its card, its Overview row and its search entries.'), h('li', null, 'A field an older API doesn’t send (Read group chats, a Claude limit, the morning plan, translations, MC sign-in) hides its row and its search entry, as today.'))`)}),
  ${RULE('Save bar, other failures', [
    'Can’t reach the server, or it timed out part way: “Couldn’t reach the server; some changes may be saved. Reload to check.” Nothing is retried by itself.',
    'A field out of range that is off-screen: the bar says “1 field needs fixing” and its button jumps to it.',
    'After a refused card, Reload brings the other person’s values, and the bar keeps a list of what you had typed in that card, so you can put it back.',
    'Two-step for all staff and the /it group ticks have no version: the last save wins, as today.'])}`);
const PHONE_DANGER = shell(crumbs('Settings', 'Google Workspace'), `h('div', null, h('h1', { style: { margin: 0, font: '600 24px/32px var(--font-sans)' } }, 'Bluebird Logistics'), h('p', { className: 'foot', style: { marginTop: '4px' } }, 'Connected · bluebird.example.test')),
  ${GOOGLE_MC_DANGER},
  ${RULE('On a phone', [
    'The Danger zone is last on the page; its buttons stretch full width and its dialogs are full screen, with the code field where one is needed.',
    'Replace key and Add an MC’s Google account need the key’s JSON file, so on a phone their dialog says it is easier on a computer (a file from the phone still works).'])}`);

module.exports = [
  page('SettingsTodayScreen', 1366, 1150, 'Settings today, measured in the live demo: 5.3 screens, 7 Saves, 5 link-only cards, Claude on 2 pages, and the 9 problems', TODAY),
  page('SettingsLayoutsScreen', 1366, 760, 'Three layouts: A home with tiles, B a list on the left (recommended), C each setting beside its feature', LAYOUTS),
  page('SettingsOverviewScreen', 1366, 900, 'Overview: the Settings list with search, Needs you (a refused Google key, no emergency administrator), one row per area with its state', OVERVIEW),
  page('SettingsOverviewWideScreen', 1920, 900, 'Overview at 1920: the same, the list keeps 240px and the page its reading width', OVERVIEW),
  page('SettingsSearchScreen', 1366, 1000, 'Search “limit”: 7 settings with where each lives and its value; synonyms; settings on other Admin pages too', SEARCH),
  page('SettingsSignInScreen', 1366, 900, 'Sign-in: two-step verification; Google sign-in for every account (main in the form, each MC with its code, Cedar off with its reason); Require for all staff in the Danger zone', SIGNIN),
  page('SettingsAllStaffDialogScreen', 1366, 560, 'Require two-step verification for all staff? says who is stopped, and that it can be turned back', ALL_STAFF),
  page('SettingsSecurityPeopleScreen', 1366, 820, 'Admin › Security › People: Reset two-step verification and Unlink Google move into each row’s menu', PEOPLE),
  page('SettingsItWorkScreen', 1366, 1000, 'IT work: due dates (one changed, marked) and When IT is away as status lines; the save bar', IT),
  page('SettingsHelpScreen', 1366, 1500, 'Help requests: how requests come in (groups as ticks), answering, problem words; Read group chats alone in the Danger zone', HELP),
  page('SettingsGroupChatsDialogScreen', 1366, 720, 'Read group chats for IT problems? shows the notice the bot posts and that it can’t be taken back', GROUP_DIALOG),
  page('SettingsClaudeScreen', 1366, 1900, 'Claude: one row per use with its switch, this month and cost, grouped Claims, IT help, IT and admin, Co-driver; What is sent open', CLAUDE),
  page('SettingsSaveConflictScreen', 1366, 1150, 'Save bar when one card is refused: Co-driver saved, Claims changed by someone else; the save model', CLAUDE_CONFLICT),
  page('SettingsGoogleScreen', 1366, 760, 'Google Workspace: one row per connection with its state and parts; the refused key shows Replace key', GOOGLE),
  page('SettingsGoogleMainScreen', 1366, 1350, 'Main company: checks, sign-in, the two confirmations, Technical details closed; one-click actions in the Danger zone', GOOGLE_MAIN),
  page('SettingsGoogleMcScreen', 1366, 1250, 'An MC’s connection: checks, Dispatch group and the two confirmations in the form; sign-in as a state (changed on Sign-in); actions (needs a code) and Remove in the Danger zone', GOOGLE_MC),
  page('SettingsPhoneHomeScreen', 390, 1100, 'Phone: the Settings list is the home, with search, Needs you and each area’s state', PHONE_HOME),
  page('SettingsPhoneHelpScreen', 390, 1050, 'Phone: Help requests with ‹ Settings, fields stacked, the save bar full width at the bottom', PHONE_HELP),
  page('SettingsPhoneClaudeScreen', 390, 1100, 'Phone: Claude’s Co-driver block, switch then month and cost, limits stacked', PHONE_CLAUDE),
  page('SettingsHelpReadingOnScreen', 1366, 1150, 'Reading on: a newly ticked group warns that saving posts the notice; the danger button waits while changes are unsaved', HELP_ON),
  page('SettingsStatesScreen', 1366, 900, 'Claude not connected, no groups linked, no MC connections, an older API; the save bar’s other failures', STATES),
  page('SettingsPhoneDangerScreen', 390, 1000, 'Phone: an MC’s Danger zone with full-width buttons; key files are easier on a computer', PHONE_DANGER),
  page('SettingsMapScreen', 1366, 1300, 'Every setting: where it is now, where it goes and its new name', MAP),
];
