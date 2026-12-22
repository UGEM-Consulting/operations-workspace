// Section 88 (drawn Dec 22, 2026, for approval; rules sheet docs/workflow/sheets/section-88-other-company-emails.md):
// a leaver's emails at other companies in the removal's Google Workspace step, each with its Google line, its Archive or
// Suspend button (section 75's action and dialog) and its own record; Completed waits until every email is recorded.
// Built from the approved section 71, 83 and 84 checklist screens. Fictional people, example.test only.
const p80 = require('./pages80.cjs');
const find = (list, name) => { const p = list.find(x => x.name === name); if (!p) throw new Error('No screen ' + name); return p; };
const base = find(p80, 'GoogleCheckedSetupScreen');
const G = 'Closing emails at other companies';
const EXTRA = '.dlgover{position:fixed;inset:0;z-index:50;display:grid;grid-template-columns:minmax(0,1fr);place-items:center;padding:var(--space-6);background:rgb(0 0 0 / .45)}.dlgover>*{background:transparent!important}'
  + '.mailbox{margin-top:var(--space-4)}body .gtask .mailh,body .mailh{margin:0 0 var(--space-1);font:600 13px/20px var(--font-sans);color:var(--foreground)}'
  + '.mails{list-style:none;margin:0;padding:0;border:1px solid var(--border);border-radius:var(--radius-md);background:var(--card)}'
  + '.mails>li{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:var(--space-2) var(--space-4);padding:var(--space-3) var(--space-4);border-top:1px solid var(--border)}.mails>li:first-child{border-top:0}'
  + '.mails .co{display:block;font:600 14px/20px var(--font-sans);color:var(--foreground)}.mails .co span{font-weight:400;color:var(--muted-foreground)}'
  + '.mails .em{display:block;font:400 13px/20px var(--font-sans);color:var(--foreground);overflow-wrap:anywhere}'
  + '.mails .ln{display:block;margin-top:var(--space-1);font:400 13px/20px var(--font-sans);color:var(--muted-foreground)}'
  + '.mails .gs{display:flex;flex-wrap:wrap;align-items:center;gap:var(--space-1) var(--space-2);margin-top:var(--space-1);font:400 13px/20px var(--font-sans);color:var(--muted-foreground)}'
  + '.mails .ok{display:flex;align-items:center;gap:var(--space-1);margin-top:var(--space-1);font:400 13px/20px var(--font-sans);color:var(--foreground)}.mails .ok svg{flex:none}'
  + '.mails .rowacts{display:flex;align-items:center;gap:var(--space-2)}'
  + 'body .gtask .mailcap,body .mailcap{margin:var(--space-2) 0 0;font:400 13px/20px var(--font-sans);color:var(--muted-foreground)}'
  + 'body .gtask .mailstatus,body .mailstatus{margin:var(--space-2) 0 0;font:500 13px/20px var(--font-sans);color:var(--foreground)}'
  + '.mainacts{margin-top:var(--space-3)}'
  + '.tickbox{padding:var(--space-3) var(--space-4);border:1px solid var(--border);border-radius:var(--radius-md);background:var(--muted)}'
  + '.points{margin:0;padding-left:var(--space-5);display:grid;gap:var(--space-1);font:400 13px/20px var(--font-sans);color:var(--muted-foreground)}'
  + '@media (max-width:639px){.mails>li{grid-template-columns:minmax(0,1fr)}.mails .rowacts>button:first-child{flex:1}.dlgover{padding:0}}'
  + '.states{display:grid;gap:var(--space-6)}.states h3{margin:0 0 var(--space-2);font:600 14px/20px var(--font-sans);color:var(--foreground)}';
const page = (name, width, height, subtitle, body) => ({ name, group: G, width, height, subtitle, body, style: base.style + EXTRA, pre: base.pre });
const esc = text => text.replace(/'/g, '’');
const crumbs = (...labels) => `[${labels.map(label => `{ label: '${label}' }`).join(', ')}]`;
const shell = (crumb, body, active = 'it') => `h(Shell, { active: '${active}', sections: ADM_NAV, user: BEKA, crumbs: ${crumb} },
  ${body})`;
const BADGE = (tone, label) => `h(U.Badge, { tone: '${tone}', dot: true }, '${esc(label)}')`;
const BTN = (label, icon, aria, extra = '') => `h(U.Button, { size: 'sm', variant: 'outline'${icon ? `, icon: '${icon}'` : ''}${aria ? `, 'aria-label': '${esc(aria)}'` : ''}${extra} }, '${esc(label)}')`;
const withDialog = (body, dialog) => { if (!/\)\s*$/.test(body)) throw new Error('No closing'); return body.replace(/\)\s*$/, `,
  h('div', { className: 'dlgover' }, ${dialog}))`); };
const STATUS = { C: ['success', 'Completed'], I: ['info', 'In progress'], P: ['neutral', 'Not started'] };
const TASK = (title, text, status, extra, acts) => `h('li', null, h('div', { className: 'top' }, h('b', null, '${esc(title)}'), ${BADGE(...STATUS[status])}), h('p', null, '${esc(text)}')${extra ? `, ${extra}` : ''}${acts ? `,
    h('div', { className: 'acts' }, ${acts})` : ''})`;
const TASKS = (desc, progress, items) => `h(U.Card, { title: 'Removal checklist', description: '${esc(desc)}', flush: true, actions: h('div', { style: { width: 176 } }, h(U.Progress, { label: 'Progress', value: ${progress[0]}, max: ${progress[1]} })) },
      h('ul', { className: 'gtask' }, ${items.join(',\n        ')}))`;
const TIMELINE = items => `h(U.Card, { title: 'Activity' }, h(U.Timeline, { items: [
        ${items.map(([t, body, time]) => `{ title: '${esc(t)}', body: '${esc(body)}', time: '${esc(time)}' }`).join(',\n        ')}] }))`;
const SAYS = (tone, label, rest) => `h(U.Badge, { tone: '${tone}' }, '${esc(label)}'), h('span', null, '${esc(rest || '')}')`;
const MORE = (aria, label = 'Record what I did by hand') => `h(U.DropdownMenu, { triggerIcon: 'ellipsis', label: '${esc(aria)}', align: 'end', items: [{ label: '${esc(label)}', icon: 'pen-line' }] })`;

// One email at another company: company (and the name used there), the address, Google's line, a reason or a done line, its button.
// m = { co, as, email, says: [tone, label, rest], line, done, act (raw h()) }
const MAIL = m => `h('li', null, h('div', null, h('span', { className: 'co' }, '${esc(m.co)}'${m.as ? `, h('span', null, ' · as ${esc(m.as)}')` : ''}), h('span', { className: 'em' }, '${esc(m.email)}')${m.says ? `, h('div', { className: 'gs' }, ${SAYS(...m.says)})` : ''}${m.done ? `, h('span', { className: 'ok' }, h(U.Icon, { name: 'circle-check', size: 16 }), '${esc(m.done)}')` : ''}${m.line ? `, h('span', { className: 'ln' }, '${esc(m.line)}')` : ''}),
      ${m.act ? `h('div', { className: 'rowacts' }, ${m.act})` : `h('span', null)`})`;
let listId = 0;
const MAILS = (mails, caption, status) => { const id = `mails-h-${++listId}`; return `h('div', { className: 'mailbox' }, h('p', { className: 'mailh', id: '${id}' }, 'Emails at other companies (${mails.length})'), h('ul', { className: 'mails', 'aria-labelledby': '${id}' }, ${mails.join(', ')})${caption ? `, h('p', { className: 'mailcap' }, '${esc(caption)}')` : ''}${status ? `, h('p', { className: 'mailstatus', role: 'status' }, '${esc(status)}')` : ''})`; };
const GSAYS = (...a) => `h('div', { className: 'gsays' }, ${SAYS(...a)})`;
const AND = (...parts) => `h(React.Fragment, null, ${parts.join(', ')})`;

const LAKE = { co: 'Lakeside Carriers', as: 'Cody Hart', email: 'cody.hart@lakeside.example.test' };
const HARBOR = { co: 'Harbor Line', email: 'casey.hart@harborline.example.test' };
const RIDGE = { co: 'Ridgeline Freight', email: 'loads@ridgeline.example.test' };
const ARCHIVE_ACT = `${BTN('Archive in Google', 'archive', 'Archive in Google: cody.hart@lakeside.example.test')}, ${MORE('More for cody.hart@lakeside.example.test')}`;
const RECORD_ACT = email => BTN('Record what I did', null, `Record what I did: ${email}`);
const LAKE_OPEN = MAIL({ ...LAKE, says: ['info', 'Active in Lakeside Carriers’ Google', 'in /Dispatch · checked 5:02 PM'], act: ARCHIVE_ACT });
const LAKE_DONE = MAIL({ ...LAKE, says: ['success', 'Confirmed in Lakeside Carriers’ Google', 'archived in /Leavers · checked 5:06 PM'], done: 'Archived in Google · Morgan Ellis · Dec 19, 5:06 PM' });
const HARBOR_OPEN = MAIL({ ...HARBOR, line: 'Its Google connection needs a new key. Archive it by hand in Harbor Line’s Admin console, then record it.', act: RECORD_ACT(HARBOR.email) });
const HARBOR_DONE = change => MAIL({ ...HARBOR, done: 'Archived by hand · Morgan Ellis · Dec 19, 5:12 PM', ...(change ? { act: MORE('More for casey.hart@harborline.example.test', 'Change what I recorded') } : {}) });
const RIDGE_KEPT = MAIL({ ...RIDGE, says: ['neutral', 'Keep open', ''], line: 'Jordan Vale signs in to Northwind Truckstop with it. Nothing to record.' });

const HEADER = (badge = BADGE('danger', 'Remove access'), done) => `h(U.PageHeader, { title: 'Casey Hart', badge: ${badge}, meta: ['Left Dec 19, 2026', ${done ? '' : `'Remove by end of Dec 19, 2026', `}'Recorded by Avery Quinn']${done ? '' : `, actions: h(U.Button, { variant: 'outline', icon: 'refresh-cw' }, 'Check now')`} })`;
const OTHERS = s => [
  TASK('Dispatch group membership', 'Remove Casey from the Dispatch group.', s, null, s === 'C' ? null : BTN('Remove from the Dispatch group', 'user-minus')),
  TASK('RingCentral', 'Disable the user; SMS and recording off. Do the same for their user at Harbor Line.', s, null, s === 'C' ? null : BTN('Update')),
  TASK('Business software', 'Remove their access to every business app they had, including their load board seats.', 'C'),
  TASK('Shared passwords', 'Change any shared password they knew, such as carrier portal logins.', 'C')];
const OTHER_CARD = `h(U.Card, { title: 'Accounts at other companies', description: 'Their emails are in the Google Workspace step. Remove each RingCentral user by hand.' }, h(U.DescriptionList, { layout: 'rows', items: [{ label: 'Harbor Line', value: '(555) 010-0188 · ext. 12' }, { label: 'Lakeside Carriers', value: 'Email only' }, { label: 'Ridgeline Freight', value: 'Email only' }] }))`;
const ACCOUNTS = `h(U.Card, { title: 'Accounts' }, h(U.DescriptionList, { layout: 'rows', items: [{ label: 'Company email', value: 'casey.hart@example.test' }, { label: 'Email afterwards', value: 'Archive' }, { label: 'RingCentral number', value: '(555) 010-0177 · ext. 231' }] }))`;
const MAIN_TEXT = 'Archive casey.hart@example.test, and each email at another company below. Avery Quinn chose Archive.';
const MAIN_OPEN = GSAYS('info', 'Active in Google', 'in /Dispatch · checked 5:02 PM');
const MAIN_DONE = GSAYS('success', 'Confirmed in Google', 'archived in /Leavers · checked 5:04 PM');
// The main email's button stays right under its own line, above the others; Update is the step's own, at the end.
const MAIN_BTN = `h('div', { className: 'mainacts' }, ${BTN('Archive in Google', 'archive', 'Archive in Google: casey.hart@example.test')})`;
const REMOVAL = ({ step, header = HEADER(), progress = [2, 5], others = 'P', timeline, desc = 'Complete each step when their access is gone.' }) => shell(crumbs('IT', 'IT tasks', 'Casey Hart'), `${header},
  h('div', { className: 'two' },
    ${TASKS(desc, progress, [step, ...OTHERS(others)])},
    h('div', { className: 'stack' },
      ${ACCOUNTS},
      ${OTHER_CARD},
      ${timeline}))`);
const CREATED = ['Removal request created · recorded by Avery Quinn', '', 'Dec 12'];
const A_MAIN = ['Archived in Google (example.test)', 'Morgan Ellis · request 3d87…', 'Dec 19, 5:04 PM'];
const A_LAKE = ['Archived in Lakeside Carriers’ Google (lakeside.example.test)', 'Morgan Ellis · email at another company · request 3d88…', 'Dec 19, 5:06 PM'];
const A_HARBOR = ['Email at Harbor Line recorded as archived by hand', 'Morgan Ellis', 'Dec 19, 5:12 PM'];

// ── 1. Open ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
const OPEN = REMOVAL({ step: TASK('Google Workspace', MAIN_TEXT, 'P', AND(MAIN_OPEN, MAIN_BTN, MAILS([LAKE_OPEN, HARBOR_OPEN, RIDGE_KEPT], '2 of 2 still to record. The step can be completed when each one is recorded.')), BTN('Update')), timeline: TIMELINE([CREATED]) });

// ── 2. Archive asks first (the section 75 dialog) ───────────────────────────────────────────────────────────────────────
const POINTS = items => `h('ul', { className: 'points' }, ${items.map(t => `h('li', null, '${esc(t)}')`).join(', ')})`;
const ARCHIVE = error => `h(U.Dialog, { title: 'Archive cody.hart@lakeside.example.test?', description: 'What Avery Quinn chose. This runs in Lakeside Carriers’ Google now.', actions: [h(U.Button, { key: 'a' }, '${error ? 'Try again' : 'Archive and remove from the group'}')] },
    h('div', { className: 'stack' },
      ${POINTS(['Signs Casey out everywhere, removes app passwords and the apps they gave access to.', 'Archives the account (email and files kept, an Archived User license) and moves it to /Leavers.', 'New email to this address isn’t forwarded.', 'Casey’s other emails stay as they are.'])},
      h('div', { className: 'tickbox' }, h(U.Checkbox, { label: 'Also remove from the Dispatch group', checked: true, description: 'Casey is a member of dispatch@lakeside.example.test, Lakeside Carriers’ own group.' }))${error ? `,
      h('div', { role: 'alert' }, h(U.Alert, { tone: 'danger', title: 'Google didn’t do it' }, 'Done in part: signed out, app passwords removed. Archiving didn’t work (Google answered 503). Try again: what worked isn’t repeated.'))` : ''}))`;

// ── 3. One recorded: the step is In progress ────────────────────────────────────────────────────────────────────────────
const PROGRESS = status => REMOVAL({ step: TASK('Google Workspace', MAIN_TEXT, 'I', AND(MAIN_DONE, MAILS([LAKE_DONE, HARBOR_OPEN, RIDGE_KEPT], '1 of 2 still to record. The step can be completed when each one is recorded.', status)), BTN('Update')), timeline: TIMELINE([A_LAKE, A_MAIN, CREATED]) });

// ── 4. Record by hand ───────────────────────────────────────────────────────────────────────────────────────────────────
const RECORD = `h(U.Dialog, { title: 'Record what you did with this email', description: 'Harbor Line · casey.hart@harborline.example.test', actions: [h(U.Button, { key: 'a' }, 'Save')] },
    h('div', { className: 'stack' },
      h('p', { className: 'small', style: { margin: 0 } }, 'Do it in Harbor Line’s Admin console first. Nothing changes in Google from here.'),
      h(U.RadioGroup, { label: 'What you did with the account', value: 'archived', options: [{ value: 'archived', label: 'Archived', description: 'What Avery Quinn chose.' }, { value: 'suspended', label: 'Suspended' }, { value: 'deleted', label: 'Deleted' }] }),
      h('p', { className: 'small muted', style: { margin: 0 } }, 'You can change this until the step is completed. This is the last email, so saving completes the step.')))`;

// ── 5. Update while an email is open ────────────────────────────────────────────────────────────────────────────────────
const UPDATE = `h(U.Dialog, { title: 'Update Google Workspace', description: 'Record the outcome of your manual removal work.', actions: [h(U.Button, { key: 'a' }, 'Save task')] },
    h('div', { className: 'stack' },
      h(U.Select, { label: 'Status', value: 'i', width: 'full', options: [{ value: 'p', label: 'Not started' }, { value: 'i', label: 'In progress' }, { value: 'b', label: 'Blocked' }], hint: 'Completed comes back when each email at another company is recorded (1 left: Harbor Line). Use its button in the step.' }),
      h(U.RadioGroup, { label: 'What you did with casey.hart@example.test', value: 'archived', options: [{ value: 'archived', label: 'Archived' }, { value: 'suspended', label: 'Suspended' }, { value: 'deleted', label: 'Deleted' }], hint: 'Recorded so far: Archived.' }),
      h(U.Textarea, { label: 'Notes (optional)', value: '', rows: 3, hint: 'Visible to IT only. Don’t put passwords in notes.' })))`;

// ── 6. Done ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
const DONE = REMOVAL({ header: HEADER(`h(U.StatusBadge, { status: 'COMPLETED' })`, true), progress: [5, 5], others: 'C', desc: 'Access removed Dec 19, 2026.',
  step: TASK('Google Workspace', MAIN_TEXT, 'C', AND(MAIN_DONE, MAILS([LAKE_DONE, HARBOR_DONE(false), MAIL({ ...RIDGE, says: ['neutral', 'Kept open', ''], line: 'Jordan Vale signs in to Northwind Truckstop with it.' })]))),
  timeline: TIMELINE([['Access removed', 'Avery Quinn has been notified', 'Dec 19, 5:20 PM'], ['Task updated · Google Workspace', 'Completed', 'Dec 19, 5:12 PM'], A_HARBOR, A_LAKE, A_MAIN]) });

// ── 7. Every case ───────────────────────────────────────────────────────────────────────────────────────────────────────
const STATE = (title, ...mails) => `h('div', null, h('h3', null, '${esc(title)}'), h('ul', { className: 'mails' }, ${mails.join(', ')}))`;
const lake = m => MAIL({ ...LAKE, ...m }), rec = RECORD_ACT(LAKE.email);
const STATES = shell(crumbs('IT', 'IT tasks'), `h(U.PageHeader, { title: 'What each email shows', meta: ['Section 88 states, one row each'] }),
  h('div', { className: 'states' },
    ${STATE('The manager chose Suspend', lake({ says: ['info', 'Active in Lakeside Carriers’ Google', 'in /Dispatch · checked 5:02 PM'], act: `${BTN('Suspend in Google', 'pause', 'Suspend in Google: cody.hart@lakeside.example.test')}, ${MORE('More for cody.hart@lakeside.example.test')}` }))},
    ${STATE('Already closed there by hand', lake({ says: ['info', 'Suspended in Lakeside Carriers’ Google', 'in /Leavers · checked 5:02 PM'], line: 'Someone already closed it. Record it to finish.', act: rec }))},
    ${STATE('The company has no Google connection', lake({ line: 'Lakeside Carriers’ Google isn’t connected. Archive it by hand in their Admin console, then record it.', act: rec }))},
    ${STATE('Connected, but the Google buttons are off', lake({ says: ['info', 'Active in Lakeside Carriers’ Google', 'in /Dispatch · checked 5:02 PM'], line: 'Google buttons are off for Lakeside Carriers. Archive it by hand in their Admin console, then record it.', act: rec }))},
    ${STATE('Its connection isn’t fully tested', lake({ line: 'Lakeside Carriers’ Google connection isn’t tested yet. Archive it by hand in their Admin console, then record it.', act: rec }))},
    ${STATE('Google didn’t answer', lake({ says: ['neutral', 'Active in Lakeside Carriers’ Google', 'as of 8:05 AM (couldn’t check again)'], act: ARCHIVE_ACT }))},
    ${STATE('Not in that Google', lake({ says: ['neutral', 'Not in Lakeside Carriers’ Google', 'no such user · checked 5:02 PM'], line: 'It may be deleted already, or the address on their page is wrong.', act: rec }))},
    ${STATE('Another name for a different account', lake({ says: ['warning', 'Another account’s address', 'checked 5:02 PM'], line: 'In Lakeside Carriers’ Google this address belongs to a different account, so there is no button. Check it in their Admin console.', act: rec }))},
    ${STATE('The manager chose Delete', lake({ says: ['info', 'Active in Lakeside Carriers’ Google', 'in /Dispatch · checked 5:02 PM'], line: 'Delete stays by hand for other companies: do it in their Admin console, then record it.', act: rec }))},
    ${STATE('Archived, but its Dispatch group wasn’t changed', lake({ says: ['success', 'Confirmed in Lakeside Carriers’ Google', 'archived in /Leavers · checked 5:06 PM'], done: 'Archived in Google · Morgan Ellis · Dec 19, 5:06 PM', line: 'Still in dispatch@lakeside.example.test: Google refused the change. Remove them in their Admin console.' }))},
    ${STATE('Their own load board seat signs in with it', lake({ says: ['info', 'Active in Lakeside Carriers’ Google', 'in /Dispatch · checked 5:02 PM'], line: 'Casey’s seat on Lakeside DAT signs in with it. End that seat in Business software too.', act: ARCHIVE_ACT }))},
    ${STATE('Handed over to someone staying', lake({ says: ['neutral', 'Keep open', ''], line: 'Handed over to Jordan Vale. Change its password by hand in Lakeside Carriers’ Admin console. Nothing to record.' }))},
    ${STATE('Recorded by hand, step not completed yet', HARBOR_DONE(true))},
    ${STATE('Before their last day', lake({ line: 'You can close it from Dec 19, their last day.' }))},
    ${STATE('The GM’s read-only view', lake({ says: ['info', 'Active in Lakeside Carriers’ Google', 'in /Dispatch · checked 5:02 PM'], line: 'Still to close.' }))})`);

// ── 8. Refused ──────────────────────────────────────────────────────────────────────────────────────────────────────────
const REFUSALS = shell(crumbs('IT', 'IT tasks', 'Casey Hart'), `h(U.PageHeader, { title: 'Closing an email: refused', meta: ['What IT sees in the dialog, which stays open'] }),
  h(U.Card, { title: 'Refused, and what it says' }, h(U.DescriptionList, { layout: 'rows', items: [
    ${[['Someone staying began using it', 'Jordan Vale still uses this email, so it stays open. Reload.'],
      ['It is another account’s address', 'In Google this address belongs to a different account. Close it by hand.'],
      ['The address or the removal changed', 'This changed meanwhile. Reload and try again.'],
      ['Recorded already', 'This email is already recorded. Reload.'],
      ['Not connected, buttons off, key or tests', 'Close this account by hand.'],
      ['Before their last day', 'They’re still working: close their emails from their last day.'],
      ['Finished or cancelled removal', 'This removal is finished and cannot be changed. / This removal was cancelled: the dispatcher is staying.'],
      ['Completed with an email open', 'Record each email at other companies first. Reload if you don’t see them.'],
      ['Google refuses', 'Google’s own reason. Nothing is recorded, and the button stays.'],
      ['The 31st Google action in an hour', 'Too many Google actions. Try again later.'],
      ['Not IT or an administrator', 'No buttons; the route answers 403.']].map(([a, b]) => `{ label: '${esc(a)}', value: '${esc(b)}' }`).join(',\n    ')}] })),
  h(U.Alert, { tone: 'info', title: 'One email at a time' }, 'Each button acts on one address, in that company’s own Google, after IT confirms. It never touches the main email or another company.')`);

// ── 9. Slice 2: a close request, and what follows a finished removal ────────────────────────────────────────────────────
const REQUEST = shell(crumbs('IT', 'IT tasks', 'Riley Stone'), `h(U.PageHeader, { title: 'Riley Stone', badge: ${BADGE('warning', 'Close an account')}, meta: ['Lakeside Carriers', 'Asked by Avery Quinn, Dec 20, 2026'], actions: h(U.Button, { variant: 'outline', icon: 'refresh-cw' }, 'Check now') }),
  h('div', { className: 'two' },
    h(U.Card, { title: 'Checklist', description: 'Complete each step when it is done.', flush: true }, h('ul', { className: 'gtask' },
      ${TASK('Close the email', 'Suspend riley@lakeside.example.test. Avery Quinn chose Suspend.', 'P', GSAYS('info', 'Active in Lakeside Carriers’ Google', 'in /Dispatch · checked 9:12 AM'), `${BTN('Suspend in Google', 'pause', 'Suspend in Google: riley@lakeside.example.test')}, ${BTN('Update')}`)},
      ${TASK('Shared passwords', 'Change any shared password for this account.', 'P', null, BTN('Update'))})),
    h('div', { className: 'stack' },
      h(U.Card, { title: 'The account' }, h(U.DescriptionList, { layout: 'rows', items: [{ label: 'Company', value: 'Lakeside Carriers' }, { label: 'Company email', value: 'riley@lakeside.example.test' }, { label: 'RingCentral number', value: 'None recorded' }] })),
      ${TIMELINE([['Request created', 'Avery Quinn', 'Dec 20']])}))`);
const CLOSED = (label) => BADGE('neutral', label);
const PERSON = shell(crumbs('Dispatch', 'Dispatchers', 'Casey Hart'), `h(U.PageHeader, { title: 'Casey Hart', badge: ${BADGE('neutral', 'Left')}, meta: ['Left Dec 19, 2026', 'Access removed Dec 19, 2026'] }),
  h(U.Card, { title: 'Accounts at other companies', description: 'Closed when IT finished their removal.' }, h('ul', { className: 'mails' },
    h('li', null, h('div', null, h('span', { className: 'co' }, 'Lakeside Carriers', h('span', null, ' · as Cody Hart')), h('span', { className: 'em' }, 'cody.hart@lakeside.example.test'), h('span', { className: 'ln' }, 'Closed Dec 19, 2026 by IT')), ${CLOSED('Closed')}),
    h('li', null, h('div', null, h('span', { className: 'co' }, 'Harbor Line'), h('span', { className: 'em' }, 'casey.hart@harborline.example.test · (555) 010-0188 ext. 12'), h('span', { className: 'ln' }, 'Closed Dec 19, 2026 by IT')), ${CLOSED('Closed')}),
    h('li', null, h('div', null, h('span', { className: 'co' }, 'Ridgeline Freight'), h('span', { className: 'em' }, 'loads@ridgeline.example.test'), h('span', { className: 'ln' }, 'Kept open: Jordan Vale signs in to Northwind Truckstop with it')), ${BADGE('success', 'Active')}))),
  h(U.Card, { title: 'If Casey comes back', description: 'The Bring back dialog says this before the manager confirms.' }, h(U.Alert, { tone: 'info', title: 'These don’t come back by themselves' }, 'Accounts at Lakeside Carriers and Harbor Line stay closed. If Casey needs one, add it again on their page and IT restores it in that company’s Admin console.'))`, 'dispatchers');

// ── 10. Phones ──────────────────────────────────────────────────────────────────────────────────────────────────────────
const PHONE = `h(Shell, { active: 'it', sections: ADM_NAV, user: BEKA, crumbs: [{ label: 'IT tasks' }, { label: 'Casey Hart' }] },
  h(U.PageHeader, { title: 'Casey Hart', badge: ${BADGE('danger', 'Remove access')} }),
  h(U.Card, { title: 'Google Workspace', description: '${esc(MAIN_TEXT)}', actions: ${BADGE(...STATUS.P)} }, h('div', { className: 'stack-sm' },
    ${MAIN_OPEN},
    h(U.Button, { block: true, variant: 'outline', icon: 'archive', 'aria-label': 'Archive in Google: casey.hart@example.test' }, 'Archive in Google'),
    ${MAILS([LAKE_OPEN, HARBOR_OPEN, RIDGE_KEPT], '2 of 2 still to record. The step can be completed when each one is recorded.')},
    h(U.Button, { block: true, variant: 'outline' }, 'Update'))))`;

module.exports = [
  page('OtherEmailsRemovalScreen', 1440, 1200, 'Removal: the Google Workspace step lists each email at another company. One with the button, one by hand with why, one kept because someone staying signs in with it', OPEN),
  page('OtherEmailsArchiveScreen', 1440, 1200, 'Archive asks first, in that company’s own Google; its own Dispatch group can go in the same click; nothing is forwarded from this one', withDialog(OPEN, ARCHIVE(false))),
  page('OtherEmailsPartlyScreen', 1440, 1200, 'Done in part: the dialog stays open with what worked and what didn’t; Try again doesn’t repeat what worked', withDialog(OPEN, ARCHIVE(true))),
  page('OtherEmailsProgressScreen', 1440, 1250, 'After two emails: each says who closed it and when, the step is In progress, and a status line says what is left', PROGRESS('Lakeside Carriers: archived. 1 email left to record.')),
  page('OtherEmailsRecordScreen', 1440, 1250, 'Closed by hand: IT records what they did; the last one completes the step', withDialog(PROGRESS(), RECORD)),
  page('OtherEmailsUpdateScreen', 1440, 1250, 'Update leaves Completed out while an email is open, and says which', withDialog(PROGRESS(), UPDATE)),
  page('OtherEmailsDoneScreen', 1440, 1250, 'Finished: each email says what was done, by whom and when; the kept one says for whom', DONE),
  page('OtherEmailsStatesScreen', 1440, 2000, 'Every other case, one row each: Suspend, already closed, not connected, buttons off, not tested, no answer, not found, another account’s address, Delete, handed over, before the last day, the GM', STATES),
  page('OtherEmailsRefusalsScreen', 1440, 900, 'Refused: what each answer says', REFUSALS),
  page('OtherEmailsCloseRequestScreen', 1440, 800, 'Slice 2: a request to close one account gets the same line and button', REQUEST),
  page('OtherEmailsClosedOnPageScreen', 1440, 800, 'Slice 2: finishing the removal marks those accounts Closed on their page; a kept one stays active; what doesn’t come back if they do', PERSON),
  page('OtherEmailsPhoneScreen', 390, 1200, 'Phone: the same rows stacked, each button full width with its menu beside it', PHONE),
  page('OtherEmailsArchivePhoneScreen', 390, 900, 'Phone: the Archive dialog', withDialog(PHONE, ARCHIVE(false))),
];
