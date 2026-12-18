// Section 83 (drawn Dec 18, 2026, for approval; rules sheet docs/workflow/sheets/section-83-dispatch-group-buttons.md):
// Dispatch group by button. The service account becomes a Manager of the Dispatch group only (no admin group role, no
// domain-wide delegation) and adds or removes members through the Cloud Identity Groups API. Buttons on setup, removal and
// restore checklists, a tick in the removal dialogs, Add and Remove on Compared with Google, a new Test connection step, the
// MC page and a new guide step. Built from the approved section 71, 75 and 79 screens; only the Dispatch group parts change.
// Fictional people and example.test addresses only.
const p80 = require('./pages80.cjs'), p86 = require('./pages86.cjs');
const find = (list, name) => { const p = list.find(x => x.name === name); if (!p) throw new Error('No screen ' + name); return p; };
const swap = (text, from, to) => { if (!text.includes(from)) throw new Error('Not found: ' + from.slice(0, 80)); return text.split(from).join(to); };
const base = find(p80, 'GoogleCheckedSetupScreen');
const G = 'Dispatch group by button';
const EXTRA = '.dlgbg{min-height:100%;display:grid;place-items:start center;padding:var(--space-8) var(--space-6);background:var(--muted)}'
  + '.guide{list-style:none;margin:0;padding:0;border:1px solid var(--border);border-radius:var(--radius-md)}'
  + '.guide>li{display:grid;grid-template-columns:28px minmax(0,1fr);gap:var(--space-3);padding:var(--space-4);border-top:1px solid var(--border)}.guide>li:first-child{border-top:0}'
  + '.guide .n{display:grid;place-items:center;width:28px;height:28px;border-radius:999px;background:var(--muted);font:600 13px/20px var(--font-sans)}'
  + '.guide .new .n{background:var(--primary);color:var(--primary-foreground)}.guide .t{display:flex;flex-wrap:wrap;align-items:center;gap:var(--space-2)}.guide .t b{font:600 14px/22px var(--font-sans)}'
  + '.guide .gl{margin:var(--space-1) 0 var(--space-2);font-size:13px;line-height:20px;color:var(--muted-foreground)}.guide .dim{opacity:.6}'
  + '.how{margin:0;padding-left:var(--space-5);display:grid;gap:var(--space-2);font-size:13px;line-height:20px}.how code{font-size:12px;overflow-wrap:anywhere}.how .hw-note{color:var(--muted-foreground)}'
  + '.dlgover{position:fixed;inset:0;z-index:50;display:grid;place-items:center;padding:var(--space-6);background:rgb(0 0 0 / .45)}'
  + '.tickbox{padding:var(--space-3) var(--space-4);border:1px solid var(--border);border-radius:var(--radius-md);background:var(--muted)}';
const page = (name, width, height, subtitle, body) => ({ name, group: G, width, height, subtitle, body, style: base.style + EXTRA, pre: base.pre });
const esc = text => text.replace(/'/g, '’');
const crumbs = (...labels) => `[${labels.map(label => `{ label: '${label}' }`).join(', ')}]`;
const shell = (crumb, body) => `h(Shell, { active: ${/Settings/.test(crumb) ? "'settings'" : "'it'"}, sections: ADM_NAV, user: BEKA, crumbs: ${crumb} },
  ${body})`;
const NOTE = (title, text) => `h('div', { className: 'stack-sm' }, h('h3', null, '${esc(title)}'), h('p', { className: 'small muted' }, '${esc(text)}'))`;
const BADGE = (tone, label) => `h(U.Badge, { tone: '${tone}', dot: true }, '${esc(label)}')`;
const BTN = (label, variant = 'outline', icon) => `h(U.Button, { size: 'sm', variant: '${variant}'${icon ? `, icon: '${icon}'` : ''} }, '${esc(label)}')`;
const DLG = dialog => `h('div', { className: 'dlgbg' }, ${dialog})`;
// Puts a dialog inside a page's Shell, as the section 71 screens do.
const withDialog = (body, dialog) => { if (!/\)\s*$/.test(body)) throw new Error('No closing'); return body.replace(/\)\s*$/, `,
  h('div', { className: 'dlgover' }, ${dialog}))`); };
const STATUS = { C: ['success', 'Completed'], I: ['info', 'In progress'], P: ['neutral', 'Not started'], B: ['warning', 'Blocked'], N: ['neutral', 'Not needed'] };
const TASK = (title, text, status, says, acts) => `h('li', null, h('div', { className: 'top' }, h('b', null, '${esc(title)}'), ${BADGE(...STATUS[status])}), h('p', null, '${esc(text)}')${says ? `, h('div', { className: 'gsays' }, ${says})` : ''}${acts ? `,
    h('div', { className: 'acts' }, ${acts})` : ''})`;
const SAYS = (tone, label, rest) => `h(U.Badge, { tone: '${tone}' }, h('span', { className: 'gmark', style: { width: 16, height: 16, fontSize: 10, marginRight: 4 } }, 'G'), '${esc(label)}'), h('span', { className: 'muted' }, '${esc(rest || '')}')`;
const TASKS = (title, desc, progress, items) => `h(U.Card, { title: '${esc(title)}', description: '${esc(desc)}', flush: true, actions: h('div', { style: { width: 176 } }, h(U.Progress, { label: 'Progress', value: ${progress[0]}, max: ${progress[1]} })) },
      h('ul', { className: 'gtask' }, ${items.join(',\n        ')}))`;
const MORE = items => `h(U.DropdownMenu, { triggerIcon: 'ellipsis', label: 'More', align: 'end', items: [${items.map(([label, icon]) => `{ label: '${esc(label)}', icon: '${icon}' }`).join(', ')}] })`;
const DONE_IN_GOOGLE = items => `h(U.Card, { title: 'Done in Google', description: 'From the workspace, with Google’s request number to match Google’s own audit log.' }, h(U.Timeline, { items: [
        ${items.map(([title, body, time]) => `{ title: '${esc(title)}', body: '${esc(body)}', time: '${esc(time)}' }`).join(',\n        ')}] }))`;

// ── 1. Setup: Add to the Dispatch group ─────────────────────────────────────────────────────────────────────────────────
const SETUP_HEADER = `h(U.PageHeader, { title: 'Alex Kim', badge: ${BADGE('warning', 'Setup due Dec 21')}, meta: ['Approved Dec 18, 2026 by Avery Quinn', 'Dispatcher · Northwind Freight · Blue team'], actions: h(U.Button, { variant: 'outline', icon: 'refresh-cw' }, 'Check Google now') })`;
const SETUP = (groupTask, done) => shell(crumbs('IT', 'IT tasks', 'Alex Kim'), `${SETUP_HEADER},
  h('div', { className: 'two' },
    ${TASKS('Setup checklist', 'Each Google button does one thing in Google, after you confirm, and marks its step with what was done.', done ? [3, 7] : [2, 7], [
      TASK('Google Workspace', 'Create alex.kim@example.test and record it.', 'C', SAYS('success', 'Confirmed in Google', 'active · in /Dispatch · checked 9:12 AM'), BTN('Update')),
      groupTask,
      TASK('RingCentral', 'Set up a user, number and extension.', 'P', null, BTN('Update')),
      TASK('SMS', 'Turn on SMS for the number.', 'P', null, BTN('Update')),
      TASK('Call recording', 'Turn on inbound and outbound recording.', 'P', null, BTN('Update')),
      TASK('Business software', 'Load board seats and approved apps.', 'C', null, BTN('Update')),
      TASK('Equipment (optional)', 'Laptop and headset, or Not needed.', 'P', null, BTN('Update'))])},
    h('div', { className: 'stack' },
      h(U.Card, { title: 'Accounts' }, h(U.DescriptionList, { layout: 'rows', items: [{ label: 'Company email', value: 'alex.kim@example.test' }, { label: 'In Google', value: 'Active · created Dec 18, 9:01 AM' }, { label: 'Dispatch group', value: '${done ? 'Member · added Dec 18, 9:14 AM' : 'Not a member'}' }, { label: 'RingCentral number', value: 'Not recorded yet' }] })),
      ${DONE_IN_GOOGLE(done
        ? [['Added to the Dispatch group', 'dispatch@example.test · as a member · by Morgan Lee · request 5c1e…', 'Dec 18, 9:14 AM'], ['Created in Google', 'alex.kim@example.test in /Dispatch · by Morgan Lee · request 9a07…', 'Dec 18, 9:01 AM']]
        : [['Created in Google', 'alex.kim@example.test in /Dispatch · by Morgan Lee · request 9a07…', 'Dec 18, 9:01 AM']])},
      ${NOTE('Only the Dispatch group', 'The workspace is a Manager of dispatch@example.test and of no other group. It adds and removes ordinary members there, one person at a time, only when you press the button. It never changes a member’s role, the group’s settings or any other group.')}))`);
const GROUP_ADD_TASK = TASK('Dispatch group membership', 'Add Alex to the Dispatch group (dispatch@example.test).', 'I', SAYS('warning', 'Not in the Dispatch group yet', 'checked 9:12 AM'),
  `${BTN('Add to the Dispatch group', 'default', 'user-plus')}, ${MORE([['Record what I did by hand', 'pen-line']])}`);
const GROUP_ADDED_TASK = TASK('Dispatch group membership', 'Added to dispatch@example.test by Morgan Lee, Dec 18, 9:14 AM.', 'C', SAYS('success', 'Confirmed in Google', 'member · checked 9:14 AM'), BTN('Update'));
const ADD = `h(U.Dialog, { title: 'Add Alex Kim to the Dispatch group?', description: 'This runs in Google now.', actions: [h(U.Button, { key: 'a', icon: 'user-plus' }, 'Add in Google')] },
    h('div', { className: 'stack' },
      h(U.DescriptionList, { layout: 'rows', items: [{ label: 'Who', value: 'alex.kim@example.test · dispatcher' }, { label: 'Group', value: 'dispatch@example.test' }, { label: 'As', value: 'Member (never manager or owner)' }, { label: 'Then', value: 'They get the group’s email and whatever is shared with the group, from now on' }, { label: 'The step', value: 'Completed, with your name, the time and Google’s request number' }] }),
      h('p', { className: 'small muted', style: { margin: 0 } }, 'Undo: Remove from the Dispatch group on this checklist, or in the Admin console.')))`;

// ── 2. Removal: Remove, and the tick in Archive ─────────────────────────────────────────────────────────────────────────
const REMOVAL = (dialog) => shell(crumbs('IT', 'IT tasks', 'Casey Hart'), `h(U.PageHeader, { title: 'Casey Hart', badge: ${BADGE('warning', 'Remove by Dec 19')}, meta: ['Last day Dec 19, 2026', 'Marked as leaving by Avery Quinn · chose Archive'] }),
  h('div', { className: 'two' },
    ${TASKS('Removal checklist', 'Each Google button does one thing in Google, after you confirm, and marks its step with what was done.', [1, 5], [
      TASK('Google Workspace', 'Archive casey.hart@example.test.', 'I', SAYS('info', 'Active in Google', 'in /Dispatch · checked 5:02 PM'), `${BTN('Archive now', 'default')}, ${MORE([['Suspend instead', 'pause'], ['Delete instead', 'trash-2'], ['Record what I did by hand', 'pen-line']])}`),
      TASK('Dispatch group membership', 'Remove Casey from the Dispatch group (dispatch@example.test).', 'P', SAYS('neutral', 'Member', 'checked 5:02 PM'), `${BTN('Remove from the Dispatch group', 'outline', 'user-minus')}, ${MORE([['Record what I did by hand', 'pen-line']])}`),
      TASK('RingCentral', 'Disable the user; SMS and recording off.', 'C', null, BTN('Update')),
      TASK('Business software', 'End their seats and app access.', 'P', null, BTN('Update')),
      TASK('Shared passwords', 'Change the shared sign-ins Casey used.', 'P', null, BTN('Update'))])},
    h('div', { className: 'stack' },
      ${DONE_IN_GOOGLE([['Removal opened', 'Avery Quinn marked Casey as leaving', 'Dec 12']])},
      ${NOTE('One click for a leaver', 'Archive, Suspend and Delete offer to remove them from the Dispatch group in the same step, ticked while they are a member. Untick it to keep them in the group (for example, while a hand-over needs the mail).')}))${dialog ? `,
  h('div', { className: 'dlgover' }, ${dialog})` : ''}`);
const ARCHIVE = swap(swap(find(p80, 'GoogleArchiveConfirmScreen').body.replace(/^h\('div', \{ className: 'dlgbg' \}, /, '').replace(/\)$/, ''),
  `h('p', { className: 'small muted', style: { margin: 0 } }, 'Forwarding is a separate step`,
  `h('div', { className: 'tickbox' }, h(U.Checkbox, { label: 'Also remove from the Dispatch group', checked: true, description: 'Casey is a member of dispatch@example.test. Completes the Dispatch group step too.' })),
      h('p', { className: 'small muted', style: { margin: 0 } }, 'Forwarding is a separate step`),
  'Archive in Google', 'Archive and remove from the group');
const REMOVED = shell(crumbs('IT', 'IT tasks', 'Casey Hart'), `h(U.PageHeader, { title: 'Casey Hart', badge: ${BADGE('warning', 'Remove by Dec 19')}, meta: ['Last day Dec 19, 2026', 'Marked as leaving by Avery Quinn · chose Archive'] }),
  h('div', { className: 'two' },
    ${TASKS('Removal checklist', 'Each Google button does one thing in Google, after you confirm, and marks its step with what was done.', [3, 5], [
      TASK('Google Workspace', 'Archived by Morgan Lee, Dec 19, 5:06 PM.', 'C', SAYS('success', 'Confirmed in Google', 'archived · in /Leavers · checked 5:06 PM'), BTN('Update')),
      TASK('Dispatch group membership', 'Removed from dispatch@example.test by Morgan Lee, Dec 19, 5:06 PM.', 'C', SAYS('success', 'Confirmed in Google', 'not a member · checked 5:06 PM'), BTN('Update')),
      TASK('RingCentral', 'Disable the user; SMS and recording off.', 'C', null, BTN('Update')),
      TASK('Business software', 'End their seats and app access.', 'P', null, BTN('Update')),
      TASK('Shared passwords', 'Change the shared sign-ins Casey used.', 'P', null, BTN('Update'))])},
    h('div', { className: 'stack' },
      ${DONE_IN_GOOGLE([['Removed from the Dispatch group', 'dispatch@example.test · by Morgan Lee · request 3d88…', 'Dec 19, 5:06 PM'], ['Archived and moved to /Leavers', 'Signed out, app passwords and app access removed · by Morgan Lee · request 3d87…', 'Dec 19, 5:06 PM'], ['Removal opened', 'Avery Quinn marked Casey as leaving', 'Dec 12']])},
      ${NOTE('If one half fails', 'Archive runs first. If Google then refuses the group change, the account stays archived, the Google Workspace step is completed, and the Dispatch group step shows why with Try again. Nothing is undone.')}))`);

// ── 3. Refused and failed ───────────────────────────────────────────────────────────────────────────────────────────────
const NOT_MANAGER = `h(U.Dialog, { title: 'Couldn’t add Alex Kim to the Dispatch group', description: 'Google refused at 9:14 AM. Nothing changed in Google; the step stays as it was.', cancelLabel: 'Close', actions: h(U.Button, { variant: 'outline', icon: 'pen-line' }, 'Record what I did by hand') },
    h('div', { className: 'stack' },
      h(U.Alert, { tone: 'warning', title: 'The workspace isn’t a Manager of dispatch@example.test' }, 'Someone may have removed it from the group, or changed its role to Member. Until an administrator fixes it and runs Test connection again, the group buttons are hidden and the step is by hand.'),
      h(U.DescriptionList, { layout: 'rows', items: [{ label: 'To fix', value: 'Admin console › Directory › Groups › Dispatch › Members: add ugem-workspace@…iam.gserviceaccount.com as Manager' }, { label: 'Then', value: 'Settings › Google Workspace › Test connection' }, { label: 'Who can fix it', value: 'An administrator (Settings, Needs you)' }] }),
      h('p', { className: 'small muted', style: { margin: 0 } }, 'Needs you tells administrators too, once, until the test passes again.')))`;
const REFUSE = (title, lines) => `h('div', { className: 'r' }, h('h2', null, '${esc(title)}'), ${lines.join(', ')})`;
const P = text => `h('p', { className: 'small', style: { margin: 0 } }, '${esc(text)}')`;
const M = text => `h('p', { className: 'small muted', style: { margin: 0 } }, '${esc(text)}')`;
const REFUSALS = `h('div', { className: 'refusals' },
  ${REFUSE('A support or updater', [`h('div', { className: 'gsays' }, ${SAYS('neutral', 'Not in the Dispatch group')})`, P('Jordan Lee is a support. The Dispatch group holds dispatchers only, so no Add button shows on their setup.'), M('If the API is asked anyway: 409 “Only dispatchers at example.test belong in this group.”')])},
  ${REFUSE('A manager of the group', [`h('div', { className: 'gsays' }, ${SAYS('info', 'Manager of the group')})`, P('Riley Shaw manages dispatch@example.test. The workspace never changes owners or managers, so Remove is refused.'), M('Shown on the step: “Riley manages this group. Change it by hand in the Admin console.” Record what I did by hand stays.')])},
  ${REFUSE('Already matches', [`h('div', { className: 'gsays' }, ${SAYS('success', 'Already a member')})`, P('Someone added Alex by hand a moment ago. Add changes nothing in Google and completes the step: “Google already had Alex in the group.”'), M('The same for Remove when they are already out.')])},
  ${REFUSE('Another company’s email', [`h('div', { className: 'gsays' }, ${SAYS('neutral', 'Checked in Northwind’s Google')})`, P('kai.morales@northwind.example.test goes to Northwind’s own Dispatch group, through Northwind’s connection, never the main company’s group.'), M('An MC with no Dispatch group set, or whose test step hasn’t passed, shows no button: by hand.')])},
  ${REFUSE('Google not answering', [`h('div', { className: 'gsays' }, ${SAYS('warning', 'Couldn’t reach Google')})`, P('Nothing is assumed. The step stays as it was, with Try again. The next read shows what Google really has.'), M('A refused key behaves as for the other buttons: the connection becomes Needs a new key.')])},
  ${REFUSE('Turned off', [`h('div', { className: 'gsays' }, ${SAYS('neutral', 'One-click actions off')})`, P('With One-click actions off for that company, no group button shows, as for Create and Archive.'), M('The checks still show Member or Not a member.')])})`;

// ── 4. Compared with Google: Add and Remove on the group rows ───────────────────────────────────────────────────────────
const COMPARE = swap(swap(find(p80, 'GoogleMismatchScreen').body,
  `p: 'Alex Kim · Onboarding', g: 'Active, not a member', a: h(U.Button, { size: 'sm', variant: 'outline' }, 'Open setup') }`,
  `p: 'Alex Kim · Onboarding', g: 'Active, not a member', a: h('div', { className: 'row' }, ${BTN('Add', 'outline', 'user-plus')}, ${MORE([['Open setup', 'external-link'], ['Mark as known', 'check']])}) }`),
  `p: 'Drew Park · Safety Manager', g: 'Member of Dispatch group', a: h(U.Button, { size: 'sm', variant: 'outline' }, 'Mark as known') }`,
  `p: 'Drew Park · Safety Manager', g: 'Member of Dispatch group', a: h('div', { className: 'row' }, ${BTN('Remove', 'outline', 'user-minus')}, ${MORE([['Mark as known', 'check']])}) }`);
const COMPARE_REMOVE = `h(U.Dialog, { title: 'Remove drew.park@example.test from the Dispatch group?', description: 'Drew Park is a Safety Manager, not a dispatcher. This runs in Google now.', actions: [h(U.Button, { key: 'r', icon: 'user-minus' }, 'Remove in Google')] },
    h('div', { className: 'stack' },
      h(U.DescriptionList, { layout: 'rows', items: [{ label: 'Group', value: 'dispatch@example.test' }, { label: 'Then', value: 'Drew stops getting the group’s email and loses what is shared only with the group' }, { label: 'Recorded', value: 'In Drew’s History, with your name and Google’s request number' }] }),
      h('p', { className: 'small muted', style: { margin: 0 } }, 'If Drew should be in the group (for example, they cover dispatch on weekends), close this and use Mark as known with the reason instead.')))`;

// ── 5. Test connection and Settings ─────────────────────────────────────────────────────────────────────────────────────
const SCOPE = (ok, scope, what) => `h('li', null, h(U.Icon, { name: '${ok ? 'circle-check' : 'x'}', className: '${ok ? 'ok' : 'no'}' }), h('div', null, h('code', null, '${esc(scope)}'), h('div', { className: 'muted' }, '${esc(what)}')))`;
const TEST = ok => `h(U.Dialog, { title: 'Test connection', description: 'Asked Google as the workspace’s service account, today 9:20 AM. Nothing was changed.', cancelLabel: 'Close', actions: h(U.Button, { variant: 'outline', icon: 'refresh-cw' }, 'Test again') },
    h('ul', { className: 'scopes' },
      ${SCOPE(true, 'Signed in to Google', 'Service account key accepted')},
      ${SCOPE(true, 'Read users across the domain', '64 users, every unit (41 in units it may change)')},
      ${SCOPE(true, 'Read the Dispatch group', '23 members')},
      ${SCOPE(true, 'Change role limited to 3 units', '/Dispatch, /Support and /Leavers; checked without changing anyone')},
      ${ok ? SCOPE(true, 'Manage the Dispatch group', 'The service account is a Manager of dispatch@example.test. Group buttons are on with One-click actions.')
        : SCOPE(false, 'Manage the Dispatch group', 'Not a Manager of dispatch@example.test (or the Cloud Identity API is off). Everything else works; the group stays by hand. See How to do it below.')}),
    ${ok ? `h('p', { className: 'small muted', style: { margin: 0 } }, 'Checked by looking the service account up in the group: read only, nothing changes.')`
      : `h(U.Disclosure, { title: 'How to do it', defaultOpen: true }, h('ol', { className: 'how' },
      h('li', null, 'Google Cloud › the workspace’s project › APIs & Services › Library › ', h('b', null, 'Cloud Identity API'), ' › Enable.'),
      h('li', null, 'Admin console › Directory › Groups › ', h('b', null, 'Dispatch'), ' › Members › Add members: ', h('code', null, 'ugem-workspace@ugem-workspace.iam.gserviceaccount.com'), ', role ', h('b', null, 'Manager'), '.'),
      h('li', { className: 'hw-note' }, 'Recommended: the group’s Access settings › Allow members outside your organization: Off. The workspace only adds people at example.test anyway.'),
      h('li', null, 'Press Test connection again.')))`})`;
const SETTINGS_ROLES = `h(U.Card, { title: 'What the service account may do', description: 'From the last test, today 9:20 AM.' }, h('ul', { className: 'scopes' },
      ${SCOPE(true, 'Role 1 · Users: read · Groups: read · whole domain', 'Read-only checks for everyone')},
      ${SCOPE(true, 'Role 2 · Users: create, update, archive, suspend, delete · 3 units', 'One-click actions in /Dispatch, /Support and /Leavers only')},
      ${SCOPE(true, 'Role 2 · Users: security settings · 3 units', 'Sign out everywhere; remove app passwords and app access')},
      ${SCOPE(true, 'Manager of dispatch@example.test · cloud-identity.groups', 'Add and remove members of the Dispatch group only. No admin group role: other groups are out of reach')}))`;
const SETTINGS = shell(crumbs('Admin', 'Settings', 'Google Workspace', 'Main company'), `h(U.PageHeader, { title: 'Main company', badge: ${BADGE('success', 'Connected')}, meta: ['example.test · its Google account, service account and key from Render’s settings'] }),
  h('div', { className: 'two' },
    h('div', { className: 'stack' },
      h(U.Card, { title: 'Connection', actions: ${BADGE('success', 'Connected')} }, h(U.DescriptionList, { layout: 'rows', items: [{ label: 'May change', value: 'Users in /Dispatch, /Support and /Leavers, and members of the Dispatch group, only when IT presses a button (never other groups or Gmail)' }, { label: 'Last test', value: 'Today 9:20 AM · everything worked' }, { label: 'Dispatch group', value: 'dispatch@example.test · 23 members · the workspace is a Manager' }] })),
      h(U.Card, { title: 'One-click actions', description: 'Buttons on IT’s checklists. Nothing runs by itself; each asks first and is recorded.' }, h('div', { className: 'stack' },
        h(U.Switch, { label: 'One-click actions on IT checklists', checked: true, description: 'Create, Archive or Suspend, Restore, Delete, new password, and add to or remove from the Dispatch group.' }),
        h('p', { className: 'small muted', style: { margin: 0 } }, 'The group buttons show only while the last test confirmed the Manager role. Forwarding and auto-reply stay by hand.')))),
    ${SETTINGS_ROLES}),
  ${NOTE('Why a Manager and not an admin role', 'Google’s admin group permission works on every group in the domain, so a leaked key could add someone to a group that opens finance’s shared drives. A Manager of one group can change only that group’s members. If the key ever leaks, remove the service account from the group and the buttons stop at once.')}`);

// ── 6. An MC's page, and the guide's new step ───────────────────────────────────────────────────────────────────────────
const mcBase = find(p86, 'McGoogleConnectionScreen');
const MC_PAGE = swap(swap(swap(mcBase.body,
  `'Not offered for any MC: Delete with a Drive transfer, auto-reply, forwarding and group changes. They follow the main connection’s own approvals.'`,
  `'Dispatch group buttons work here too while the test confirms the Manager role. Not offered for any MC: Delete with a Drive transfer, auto-reply and forwarding.'`),
  `'Create, restore, archive or suspend, new password: in Lakeside’s /Dispatch, /Support and /Leavers only. Needs a fresh code.'`,
  `'Create, restore, archive or suspend, new password, and the Dispatch group: in Lakeside’s /Dispatch, /Support and /Leavers and its Dispatch group only. Needs a fresh code.'`),
  `'Sign out everywhere; remove app passwords and app access')}`.replace('}', ''),
  `'Sign out everywhere; remove app passwords and app access')))), h('li', null, h(U.Icon, { name: 'circle-check', className: 'ok' }), h('div', null, h('code', null, 'Manager of dispatch@lakeside.example.test'), h('div', { className: 'muted' }, 'Add and remove members of Lakeside’s Dispatch group only')`.replace(')))), h', '))), h'));
const STEP = (n, title, where, optional, line, how, cls) => `h('li', ${cls ? `{ className: '${cls}' }` : 'null'},
        h('span', { className: 'n' }, '${n}'),
        h('div', null,
          h('div', { className: 't' }, h('b', null, '${esc(title)}'), h(U.Badge, { tone: 'neutral' }, '${esc(where)}')${optional ? ", h(U.Badge, { tone: 'neutral' }, 'Optional')" : ''}${cls === 'new' ? ", h(U.Badge, { tone: 'info' }, 'New')" : ''}),
          h('p', { className: 'gl' }, '${esc(line)}')${how ? `,
          ${how}` : ''}))`;
const GUIDE = `h('div', { className: 'dlgbg' }, h(U.Dialog, { title: 'Add an MC’s Google account', size: 'lg', description: 'Do these in the MC’s Google first, in this order. Nothing here reaches Google yet.', actions: h(U.Button, { iconRight: 'arrow-right' }, 'Next: the key') },
    h('div', { className: 'stack' },
      h(U.Stepper, { compact: true, steps: ['Set up in Google', 'Key and sign-in client'], current: 0 }),
      h('ol', { className: 'guide', 'aria-label': 'Steps to connect Northwind’s Google account' },
        ${STEP(2, 'Create a Google Cloud project with the Admin SDK API', 'Google Cloud', false, 'Also enable the Cloud Identity API in the same project if you want the Dispatch group buttons (step 7).', null, 'dim')},
        ${STEP(6, 'Create the three units and put one person in /Dispatch', 'Admin console', false, 'Test connection checks the change role on someone in these units.', null, 'dim')},
        ${STEP(7, 'For the Dispatch group buttons: make the workspace a Manager of the group', 'Admin console', true, 'Only the group set as Northwind’s Dispatch group. Without it, IT adds and removes members by hand; everything else works.', `h(U.Disclosure, { title: 'How to do it', defaultOpen: true }, h('ol', { className: 'how' },
            h('li', null, 'Google Cloud › the project from step 2 › APIs & Services › Library › ', h('b', null, 'Cloud Identity API'), ' › Enable.'),
            h('li', null, 'Admin console › Directory › ', h('b', null, 'Groups'), ' › the dispatch group (for example ', h('code', null, 'dispatch@northwind.example.test'), ') › Members › ', h('b', null, 'Add members'), '.'),
            h('li', null, 'Enter the service account’s email from step 4 (ends in ', h('code', null, '.iam.gserviceaccount.com'), '), set its role to ', h('b', null, 'Manager'), ', and add it. Not Owner: a Manager can’t delete the group.'),
            h('li', { className: 'hw-note' }, 'Recommended: the group’s Access settings › Allow members outside your organization: Off. The workspace only adds people at northwind.example.test.'),
            h('li', { className: 'hw-note' }, 'No admin role is added for groups. Step 5’s roles stay as they are.')))`, 'new')},
        ${STEP(8, 'For Sign in with Google: a sign-in client', 'Google Cloud', true, 'Was step 7.', null, 'dim')},
        ${STEP(9, 'Then here: add the key, test, and turn the parts on in order', 'Here, in the workspace', false, 'Was step 8. After the key, set the Dispatch group on the MC’s page: Test connection then shows Manage the Dispatch group.', null, 'dim')}),
      h('p', { className: 'small muted', style: { margin: 0 } }, 'Drawn here: the new step 7 and what changes around it. Steps 1, 3, 4 and 5 are unchanged (section 79).'))))`;

// ── 7. Phone ────────────────────────────────────────────────────────────────────────────────────────────────────────────
const PHONE = swap(find(p80, 'GoogleActionsPhoneScreen').body,
  `h(U.Card, { title: 'Dispatch group (by hand)' }, h('div', { className: 'stack-sm' }, h('div', { className: 'gsays' }, h(U.Badge, { tone: 'neutral' }, h('span', { className: 'gmark', style: { width: 16, height: 16, fontSize: 10, marginRight: 4 } }, 'G'), 'Member'), h('span', { className: 'muted' }, '')), h(U.Button, { block: true, variant: 'outline' }, 'Update')))`,
  `h(U.Card, { title: 'Dispatch group', description: 'dispatch@example.test' }, h('div', { className: 'stack-sm' }, h('div', { className: 'gsays' }, ${SAYS('neutral', 'Member', 'checked 5:02 PM')}), h(U.Button, { block: true, variant: 'outline', icon: 'user-minus' }, 'Remove from the Dispatch group'), h(U.Button, { block: true, variant: 'ghost' }, 'Record what I did by hand')))`);

module.exports = [
  page('DispatchGroupSetupScreen', 1440, 1000, 'Setup checklist: Add to the Dispatch group on the Dispatch group step (dispatchers only), with Record what I did by hand under More', SETUP(GROUP_ADD_TASK, false)),
  page('DispatchGroupAddScreen', 1440, 1000, 'Add to the Dispatch group: asks first, as member only, then reads the group again to confirm', withDialog(SETUP(GROUP_ADD_TASK, false), ADD)),
  page('DispatchGroupAddedScreen', 1440, 1000, 'After Add: the step is completed with who, when and Google’s request number; Done in Google lists it', SETUP(GROUP_ADDED_TASK, true)),
  page('DispatchGroupRemovalScreen', 1440, 1000, 'Removal checklist: Remove from the Dispatch group on its own step, next to Archive now', REMOVAL(null)),
  page('DispatchGroupArchiveTickScreen', 1440, 1000, 'Archive asks to also remove them from the Dispatch group, ticked while they are a member: one click for a leaver', REMOVAL(ARCHIVE)),
  page('DispatchGroupRemovedScreen', 1440, 1000, 'After Archive with the tick: both steps completed and confirmed in Google; if the group half fails, the archive stays and the group step offers Try again', REMOVED),
  page('DispatchGroupNotManagerScreen', 1440, 800, 'Google refused: the workspace isn’t a Manager of the group any more. Nothing changed; how to fix it; buttons hide until the test passes', withDialog(SETUP(GROUP_ADD_TASK, false), NOT_MANAGER)),
  page('DispatchGroupRefusalsScreen', 1440, 900, 'Refused and edge cases: supports and updaters, a manager of the group, already matching, another company’s email, Google not answering, actions off', REFUSALS),
  page('DispatchGroupCompareScreen', 1440, 1350, 'Compared with Google: Add on Not in Dispatch group, Remove on In group, shouldn’t be (each asks first); Mark as known stays under More', COMPARE),
  page('DispatchGroupCompareRemoveScreen', 1440, 800, 'Remove from Compared with Google: names why they shouldn’t be in the group and points to Mark as known when they should', withDialog(COMPARE, COMPARE_REMOVE)),
  page('DispatchGroupTestScreen', 1440, 700, 'Test connection: the new step Manage the Dispatch group, passed (read only: looks the service account up in the group)', DLG(TEST(true))),
  page('DispatchGroupTestMissingScreen', 1440, 800, 'Test connection: not a Manager yet, with How to do it (Cloud Identity API, add as Manager, outside members off)', DLG(TEST(false))),
  page('DispatchGroupSettingsScreen', 1440, 900, 'Settings › Google Workspace: May change names the Dispatch group; the actions switch lists the group buttons; the Manager role in What the service account may do', SETTINGS),
  page('McGoogleGroupScreen', 1440, mcBase.height || 1400, 'An MC’s page: the Manager role of its own Dispatch group in What Lakeside’s service account may do; actions include the group', MC_PAGE),
  page('McGoogleGuideGroupStepScreen', 1366, 1100, 'The MC guide gets step 7, optional: enable the Cloud Identity API and make the service account a Manager of the MC’s Dispatch group; later steps move down one', GUIDE),
  page('DispatchGroupPhoneScreen', 390, 900, 'Phone: the removal’s Dispatch group card gets Remove from the Dispatch group; every button asks first, as on a computer', PHONE),
];
