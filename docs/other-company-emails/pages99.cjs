// Section 88 (drawn Dec 22, 2026, for approval; rules sheet docs/workflow/sheets/section-88-other-company-emails.md):
// a leaver's emails at other companies in the removal's Google Workspace step, each with its Google line, its Archive or
// Suspend button (section 75's action and dialog) and its own record; Completed waits until every email is recorded, and the
// rows never complete it. Revised after the design review (docs/reviews/section-88-other-company-emails-design.md).
// Built from the approved section 71, 83 and 84 checklist screens. Fictional people, example.test only.
const p80 = require('./pages80.cjs');
const find = (list, name) => { const p = list.find(x => x.name === name); if (!p) throw new Error('No screen ' + name); return p; };
const base = find(p80, 'GoogleCheckedSetupScreen');
const G = 'Closing emails at other companies';
const EXTRA = '.dlgover{position:fixed;inset:0;z-index:50;display:grid;grid-template-columns:minmax(0,1fr);place-items:center;padding:var(--space-6);background:rgb(0 0 0 / .45)}.dlgover>*{background:transparent!important}'
  + '.mailbox{margin-top:var(--space-4)}body .gtask .mailh,body .mailh{margin:0 0 var(--space-1);font:600 12px/16px var(--font-sans);letter-spacing:.02em;text-transform:uppercase;color:var(--muted-foreground)}'
  + '.mails{list-style:none;margin:0;padding:0;border:1px solid var(--border);border-radius:var(--radius-md);background:var(--card)}'
  + '.mails>li{display:grid;grid-template-columns:minmax(0,1fr);align-items:center;gap:var(--space-2) var(--space-4);padding:var(--space-3) var(--space-4);border-top:1px solid var(--border)}.mails>li:first-child{border-top:0}'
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
  + '@media (min-width:1536px){.mails>li{grid-template-columns:minmax(0,1fr) auto}}@media (max-width:639px){.mails .rowacts button{min-height:44px}.mails .rowacts>button:first-child{flex:1}.dlgover{padding:0;place-items:stretch}.dlgover [role=dialog]{min-height:100vh;border-radius:0;max-width:none;width:100%}}'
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
const MAIL = m => `h('li', null, h('div', null, h('span', { className: 'co' }, '${esc(m.co)}'${m.as ? `, h('span', null, ' · as ${esc(m.as)}')` : ''}), h('span', { className: 'em' }, '${esc(m.email)}')${m.says ? `, h('div', { className: 'gs' }, ${SAYS(...m.says)})` : ''}${m.done ? `, h('span', { className: 'ok' }, h(U.Icon, { name: 'circle-check', size: 16 }), '${esc(m.done)}')` : ''}${m.line ? `, h('span', { className: 'ln' }, '${esc(m.line)}')` : ''})${m.act ? `,
      h('div', { className: 'rowacts' }, ${m.act})` : ''})`;
let listId = 0;
const MAILS = (mails, caption, status) => { const id = `mails-h-${++listId}`; return `h('div', { className: 'mailbox' }, h('p', { className: 'mailh', id: '${id}' }, 'Emails at other companies · ${mails.length}'), h('ul', { className: 'mails', 'aria-labelledby': '${id}' }, ${mails.join(', ')})${caption ? `, h('p', { className: 'mailcap' }, '${esc(caption)}')` : ''}${status ? `, h('p', { className: 'mailstatus', role: 'status' }, '${esc(status)}')` : ''})`; };
const GSAYS = (...a) => `h('div', { className: 'gsays' }, ${SAYS(...a)})`;
const AND = (...parts) => `h(React.Fragment, null, ${parts.join(', ')})`;
const FULLB = (label, icon, aria) => `h(U.Button, { block: true, variant: 'outline'${icon ? `, icon: '${icon}'` : ''}${aria ? `, 'aria-label': '${esc(aria)}'` : ''} }, '${esc(label)}')`;

const LAKE = { co: 'Lakeside Carriers', as: 'Cody Hart', email: 'cody.hart@lakeside.example.test' };
const HARBOR = { co: 'Harbor Line', email: 'casey.hart@harborline.example.test' };
const RIDGE = { co: 'Ridgeline Freight', email: 'loads@ridgeline.example.test' };
const REC = 'Record what I did';
const closeAct = (label, icon) => `${BTN(label, icon, `${label}: ${LAKE.email}`)}, ${MORE(`More for ${LAKE.email}`, REC)}`;
const ARCHIVE_ACT = closeAct('Archive in Google', 'archive');
const RECORD_ACT = email => BTN(REC, null, `${REC}: ${email}`);
const CHANGE_ACT = email => BTN('Change', 'pen-line', `Change what I recorded: ${email}`);
const ACTIVE = ['info', 'Active in Google', 'in /Dispatch · checked 5:02 PM'];
const LAKE_OPEN = MAIL({ ...LAKE, says: ACTIVE, act: ARCHIVE_ACT });
const LAKE_DONE = MAIL({ ...LAKE, says: ['success', 'Confirmed in Google', 'archived in /Leavers · checked 5:06 PM'], done: 'Archived in Google · Morgan Ellis · Dec 19, 5:06 PM' });
const HARBOR_OPEN = MAIL({ ...HARBOR, line: 'Harbor Line’s Google connection needs a new key. Archive it by hand in Harbor Line’s Admin console, then record it.', act: RECORD_ACT(HARBOR.email) });
const HARBOR_DONE = change => MAIL({ ...HARBOR, done: 'Archived by hand · Morgan Ellis · Dec 19, 5:12 PM', ...(change ? { act: CHANGE_ACT(HARBOR.email) } : {}) });
const PW_ACT = email => BTN('Record password changed', null, `Record password changed: ${email}`);
const RIDGE_WHY = 'Jordan Vale signs in to Northwind Truckstop with it.';
const RIDGE_KEPT = MAIL({ ...RIDGE, says: ['warning', 'Keep open', ''], line: `${RIDGE_WHY} Casey may know the password: change it and sign it out everywhere in Ridgeline Freight’s Admin console, then give the new one to Jordan.`, act: PW_ACT(RIDGE.email) });
const RIDGE_DONE = change => MAIL({ ...RIDGE, says: ['neutral', 'Kept open', ''], line: RIDGE_WHY, done: 'Password changed · Morgan Ellis · Dec 19, 5:15 PM', ...(change ? { act: BTN('Undo', null, `Undo password changed: ${RIDGE.email}`) } : {}) });

const HEADER = (badge = BADGE('danger', 'Remove access'), done) => `h(U.PageHeader, { title: 'Casey Hart', badge: ${badge}, meta: ['Left Dec 19, 2026', ${done ? '' : `'Remove by end of Dec 19, 2026', `}'Recorded by Avery Quinn']${done ? '' : `, actions: [h(U.Button, { key: 'c', variant: 'outline' }, 'Check now'), h(U.Button, { key: 'r', variant: 'outline', icon: 'refresh-cw' }, 'Refresh')]`} })`;
const OTHERS = s => [
  TASK('Dispatch group membership', 'Remove Casey from the Dispatch group.', s, null, s === 'C' ? null : BTN('Remove from the Dispatch group', 'user-minus')),
  TASK('RingCentral', 'Disable the user; SMS and recording off. Do the same for their user at Harbor Line.', s, null, s === 'C' ? null : BTN('Update')),
  TASK('Business software', 'Remove their access to every business app they had, including their load board seats.', 'C'),
  TASK('Shared passwords', 'Change any shared password they knew, such as carrier portal logins.', 'C')];
const OTHER_CARD = `h(U.Card, { title: 'Accounts at other companies', description: 'Their emails are in the Google Workspace step. Remove each RingCentral user by hand.' }, h(U.DescriptionList, { layout: 'rows', items: [{ label: 'Harbor Line', value: '(555) 010-0188 · ext. 12' }, { label: 'Lakeside Carriers', value: 'Email only' }, { label: 'Ridgeline Freight', value: 'Email only' }] }))`;
const ACCOUNTS = `h(U.Card, { title: 'Accounts' }, h(U.DescriptionList, { layout: 'rows', items: [{ label: 'Company email', value: 'casey.hart@example.test' }, { label: 'Email afterwards', value: 'Archive' }, { label: 'RingCentral number', value: '(555) 010-0177 · ext. 231' }] }))`;
const MAIN_TEXT = 'Archive casey.hart@example.test and close each email at another company below. Avery Quinn chose Archive.';
const MAIN_OPEN = GSAYS('info', 'Active in Google', 'in /Dispatch · checked 5:02 PM');
const MAIN_DONE = GSAYS('success', 'Confirmed in Google', 'archived in /Leavers · checked 5:04 PM');
// The main email's button stays right under its own line, above the others; Update is the step's own.
const MAIN_BTN = `h('div', { className: 'mainacts' }, ${BTN('Archive in Google', 'archive', 'Archive in Google: casey.hart@example.test')})`;
const LEFT_ALL = 'Still to record: casey.hart@example.test, Lakeside Carriers, Harbor Line and Ridgeline Freight.';
const LEFT_TWO = 'Still to record: Harbor Line and Ridgeline Freight.';
const REMOVAL = ({ step, header = HEADER(), progress = [2, 5], others = 'P', timeline, desc = 'Complete each step when their access is gone.', accounts = ACCOUNTS, card = OTHER_CARD }) => shell(crumbs('IT', 'IT tasks', 'Casey Hart'), `${header},
  h('div', { className: 'two' },
    ${TASKS(desc, progress, [step, ...OTHERS(others)])},
    h('div', { className: 'stack' },
      ${accounts},
      ${card},
      ${timeline}))`);
const CREATED = ['Removal request created · recorded by Avery Quinn', '', 'Dec 12'];
const A_MAIN = ['Archived in Google (example.test)', 'Morgan Ellis · request 3d87…', 'Dec 19, 5:04 PM'];
const A_LAKE = ['Archived in Lakeside Carriers’ Google (lakeside.example.test)', 'Morgan Ellis · request 3d88…', 'Dec 19, 5:06 PM'];
const A_HARBOR = ['Email at Harbor Line archived by hand', 'Morgan Ellis', 'Dec 19, 5:12 PM'];
const A_RIDGE = ['Email at Ridgeline Freight kept, password changed', 'Morgan Ellis', 'Dec 19, 5:15 PM'];

// ── 1. Open ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
const OPEN = REMOVAL({ step: TASK('Google Workspace', MAIN_TEXT, 'P', AND(MAIN_OPEN, MAIN_BTN, MAILS([LAKE_OPEN, HARBOR_OPEN, RIDGE_KEPT], LEFT_ALL)), BTN('Update')), timeline: TIMELINE([CREATED]) });

// ── 2. Archive asks first (the section 75 dialog), done in part, refused ────────────────────────────────────────────────
const POINTS = items => `h('ul', { className: 'points' }, ${items.map(t => `h('li', null, '${esc(t)}')`).join(', ')})`;
const ALERT = (title, text) => `h('div', { role: 'alert' }, h(U.Alert, { tone: 'danger', title: '${esc(title)}' }, '${esc(text)}'))`;
const ARCHIVE = ({ part, tick } = {}) => `h(U.Dialog, { title: 'Archive cody.hart@lakeside.example.test?', description: 'What Avery Quinn chose. This runs in Lakeside Carriers’ Google now.', actions: [h(U.Button, { key: 'a' }, '${part ? 'Try again' : tick ? 'Archive and remove from the group' : 'Archive in Google'}')] },
    h('div', { className: 'stack' },
      ${POINTS(['Signs Casey out everywhere, removes app passwords and the apps they gave access to.', 'Archives the account (email and files kept, an Archived User license) and moves it to /Leavers.', 'New email to this address isn’t forwarded.', 'Casey’s other emails stay as they are.'])}${tick ? `,
      h('div', { className: 'tickbox' }, h(U.Checkbox, { label: 'Also remove from Lakeside Carriers’ Dispatch group', checked: true, description: 'Casey is a member of dispatch@lakeside.example.test. The Dispatch group step in this checklist is separate.' }))` : ''}${part ? `,
      ${ALERT('Google did only part of it', 'Signed out and app passwords removed. Archiving didn’t work (Google answered 503). Try again: what worked isn’t repeated.')}` : ''}))`;
const REFUSED = `h(U.Dialog, { title: 'Archive cody.hart@lakeside.example.test?', description: 'Lakeside Carriers', cancelLabel: 'Close', actions: [h(U.Button, { key: 'a', icon: 'refresh-cw' }, 'Reload')] },
    ${ALERT('Not archived', 'Jordan Vale still uses this email, so it stays open. Reload.')})`;

// ── 3. Two recorded: the step is In progress ────────────────────────────────────────────────────────────────────────────
const PROGRESS = status => REMOVAL({ step: TASK('Google Workspace', MAIN_TEXT, 'I', AND(MAIN_DONE, MAILS([LAKE_DONE, HARBOR_OPEN, RIDGE_KEPT], LEFT_TWO, status)), BTN('Update')), timeline: TIMELINE([A_LAKE, A_MAIN, CREATED]) });

// ── 4. Record by hand, and password changed ─────────────────────────────────────────────────────────────────────────────
const RECORD = `h(U.Dialog, { title: 'Record what you did with this email', description: 'Harbor Line · casey.hart@harborline.example.test', actions: [h(U.Button, { key: 'a' }, 'Save')] },
    h('div', { className: 'stack' },
      h('p', { className: 'small', style: { margin: 0 } }, 'Do it in Harbor Line’s Admin console first. Nothing changes in Google from here.'),
      h(U.RadioGroup, { label: 'What you did with the account', value: 'archived', options: [{ value: 'archived', label: 'Archived', description: 'What Avery Quinn chose.' }, { value: 'suspended', label: 'Suspended' }, { value: 'deleted', label: 'Deleted' }, { value: 'none', label: 'Nothing to close', description: 'It isn’t there, or it’s an alias of another account.' }] }),
      h('p', { className: 'small muted', style: { margin: 0 } }, 'You can change this until the step is completed.')))`;
const PASSWORD = `h(U.Dialog, { title: 'Record the password as changed?', description: 'Ridgeline Freight · loads@ridgeline.example.test', actions: [h(U.Button, { key: 'a' }, 'Record password changed')] },
    h('div', { className: 'stack' },
      h('p', { className: 'small', style: { margin: 0 } }, 'Do this in Ridgeline Freight’s Admin console first:'),
      ${POINTS(['Set a new password.', 'Sign the account out everywhere.', 'Give the new password to Jordan Vale privately, not in a group chat.'])},
      h('p', { className: 'small muted', style: { margin: 0 } }, 'The email stays open. Never type the password here.')))`;

// ── 5. Update while an email is open; then everything recorded ──────────────────────────────────────────────────────────
const UPDATE = `h(U.Dialog, { title: 'Update Google Workspace', description: 'Record the outcome of your manual removal work.', actions: [h(U.Button, { key: 'a' }, 'Save task')] },
    h('div', { className: 'stack' },
      h(U.Select, { label: 'Status', value: 'i', width: 'full', options: [{ value: 'p', label: 'Not started' }, { value: 'i', label: 'In progress' }, { value: 'b', label: 'Blocked' }], hint: 'Completed comes back when each email at another company is recorded (2 left: Harbor Line and Ridgeline Freight). Use the buttons in the step.' }),
      h(U.RadioGroup, { label: 'What you did with casey.hart@example.test', value: 'archived', options: [{ value: 'archived', label: 'Archived' }, { value: 'suspended', label: 'Suspended' }, { value: 'deleted', label: 'Deleted' }], hint: 'Recorded so far: Archived.' }),
      h(U.Textarea, { label: 'Notes (optional)', value: '', rows: 3, hint: 'Visible to IT only. Don’t put passwords in notes.' })))`;
const ALL = REMOVAL({ step: TASK('Google Workspace', MAIN_TEXT, 'I', AND(MAIN_DONE, MAILS([LAKE_DONE, HARBOR_DONE(true), RIDGE_DONE(true)], null, 'Everything is recorded. Mark the step Completed with Update.')), BTN('Update')), timeline: TIMELINE([A_RIDGE, A_HARBOR, A_LAKE, A_MAIN, CREATED]) });

// ── 6. Done ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
const DONE = REMOVAL({ header: HEADER(`h(U.StatusBadge, { status: 'COMPLETED' })`, true), progress: [5, 5], others: 'C', desc: 'Access removed Dec 19, 2026.',
  step: TASK('Google Workspace', MAIN_TEXT, 'C', AND(MAIN_DONE, MAILS([LAKE_DONE, HARBOR_DONE(false), RIDGE_DONE(false)]))),
  timeline: TIMELINE([['Access removed', 'Avery Quinn has been notified', 'Dec 19, 5:20 PM'], ['Task updated · Google Workspace', 'Completed', 'Dec 19, 5:18 PM'], A_RIDGE, A_HARBOR, A_LAKE, A_MAIN]) });

// ── 7. No main email ────────────────────────────────────────────────────────────────────────────────────────────────────
const NO_MAIN = REMOVAL({ step: TASK('Google Workspace', 'Close each email at another company below. Avery Quinn chose Archive.', 'P', MAILS([LAKE_OPEN], 'Still to record: Lakeside Carriers.'), BTN('Update')),
  accounts: `h(U.Card, { title: 'Accounts' }, h(U.DescriptionList, { layout: 'rows', items: [{ label: 'Company email', value: 'None recorded' }, { label: 'Email afterwards', value: 'Archive' }, { label: 'RingCentral number', value: '(555) 010-0177 · ext. 231' }] }))`,
  card: `h(U.Card, { title: 'Accounts at other companies', description: 'Their emails are in the Google Workspace step.' }, h(U.DescriptionList, { layout: 'rows', items: [{ label: 'Lakeside Carriers', value: 'Email only' }] }))`,
  timeline: TIMELINE([CREATED]) }).replace(' Do the same for their user at Harbor Line.', '');

// ── 8. Every case ───────────────────────────────────────────────────────────────────────────────────────────────────────
const STATE = (title, ...mails) => `h('div', null, h('h3', null, '${esc(title)}'), h('ul', { className: 'mails' }, ${mails.join(', ')}))`;
const lake = m => MAIL({ ...LAKE, ...m }), rec = RECORD_ACT(LAKE.email);
const BYHAND = 'Archive it by hand in Lakeside Carriers’ Admin console, then record it.';
const STATES = shell(crumbs('IT', 'IT tasks'), `h(U.PageHeader, { title: 'What each email shows', meta: ['Section 88 states, one row each'] }),
  h('div', { className: 'states' },
    ${STATE('The manager chose Suspend', lake({ says: ACTIVE, act: closeAct('Suspend in Google', 'pause') }))},
    ${STATE('Already archived there by hand', lake({ says: ['info', 'Archived in Google', 'in /Leavers · checked 5:02 PM'], line: 'Already archived. Record it as Archived to finish.', act: rec }))},
    ${STATE('The company has no Google connection', lake({ line: `Lakeside Carriers’ Google isn’t connected. ${BYHAND}`, act: rec }))},
    ${STATE('Connected, but the Google buttons are off', lake({ says: ACTIVE, line: `Google buttons are off for Lakeside Carriers. ${BYHAND}`, act: rec }))},
    ${STATE('Its connection isn’t tested yet', lake({ line: `Lakeside Carriers’ Google connection isn’t tested yet. ${BYHAND}`, act: rec }))},
    ${STATE('Google didn’t answer', lake({ says: ['neutral', 'Active in Google', 'as of 8:05 AM (couldn’t check again)'], line: 'Google didn’t answer. Use Check now to try again, or do it by hand and record it.', act: rec }))},
    ${STATE('Google did only part of it', lake({ says: ACTIVE, line: 'Signed out and app passwords removed at 5:04 PM. Archiving didn’t work (Google answered 503).', act: `${BTN('Try again', 'refresh-cw', 'Try again: archive cody.hart@lakeside.example.test')}, ${MORE('More for cody.hart@lakeside.example.test', REC)}` }))},
    ${STATE('Not in that Google', lake({ says: ['neutral', 'Not in Google', 'no such user · checked 5:02 PM'], line: 'It may be deleted already, or the address may be wrong. Check it on Casey’s page first.', act: rec }))},
    ${STATE('An alias of another account', lake({ says: ['warning', 'Alias of another account', 'checked 5:02 PM'], line: 'Don’t close that account. Remove the alias in Lakeside Carriers’ Admin console if nobody needs it, then record it as Nothing to close.', act: rec }))},
    ${STATE('The manager chose Delete', lake({ says: ACTIVE, line: 'Delete stays by hand for other companies. Delete it in Lakeside Carriers’ Admin console, then record it.', act: rec }))},
    ${STATE('Their own load board seat signs in with it', lake({ says: ACTIVE, line: 'Casey’s seat on Lakeside DAT signs in with it. End that seat in Business software too.', act: ARCHIVE_ACT }))},
    ${STATE('Handed over to someone staying', lake({ says: ['warning', 'Keep open', ''], line: 'Handed over to Jordan Vale. Casey may know the password: change it and sign it out everywhere in Lakeside Carriers’ Admin console, then give the new one to Jordan.', act: PW_ACT(LAKE.email) }))},
    ${STATE('Shared with someone staying, not handed over', lake({ says: ['warning', 'Keep open', ''], line: 'Riley Stone shares this email. Casey may know the password: change it and sign it out everywhere in Lakeside Carriers’ Admin console, then give the new one to Riley. If Riley doesn’t need it, close it by hand and record that.', act: `${PW_ACT(LAKE.email)}, ${MORE(`More for ${LAKE.email}`, REC)}` }))},
    ${STATE('Recorded as nothing to close', lake({ done: 'Nothing to close · Morgan Ellis · Dec 19, 5:12 PM', act: CHANGE_ACT(LAKE.email) }))},
    ${STATE('Marked as left before this was built, with no main email', lake({ says: ACTIVE, line: 'Nobody was asked what to do with it, so it’s Suspend.', act: closeAct('Suspend in Google', 'pause') }))},
    h('div', null, h('h3', null, 'Everything recorded, and the main email is forwarded'), h('p', { className: 'mailstatus' }, 'Everything is recorded. Set the forwarding rule, then mark the step Completed with Update.')),
    h('div', null, h('h3', null, 'Everything recorded, and the main email was handed over'), h('p', { className: 'mailstatus' }, 'The other companies are recorded. Change casey.hart@example.test’s password first, then mark the step Completed with Update.')),
    ${STATE('Before their last day', lake({ says: ACTIVE, line: 'The Google buttons appear on their last day.' }))},
    ${STATE('The GM’s and the emergency administrator’s read-only view', lake({ says: ACTIVE, line: 'Still to record.' }))},
    ${STATE('Slice 2: archived, but Lakeside Carriers’ Dispatch group wasn’t changed', lake({ says: ['success', 'Confirmed in Google', 'archived in /Leavers · checked 5:06 PM'], done: 'Archived in Google · Morgan Ellis · Dec 19, 5:06 PM', line: 'Still in dispatch@lakeside.example.test: the workspace couldn’t remove Casey. Remove them from the group in Lakeside Carriers’ Admin console.' }))})`);

// ── 9. Refused ──────────────────────────────────────────────────────────────────────────────────────────────────────────
const REFUSALS = shell(crumbs('IT', 'IT tasks', 'Casey Hart'), `h(U.PageHeader, { title: 'Closing an email: refused', meta: ['What each answer says'] }),
  h(U.Card, { title: 'New answers' }, h(U.DescriptionList, { layout: 'rows', items: [
    ${[['Someone here needs it now', 'Jordan Vale still uses this email, so it stays open. Reload.'],
      ['It is an alias of another account', 'In Google this address is an alias of a different account. Don’t close that account. Check who uses it in the Admin console.'],
      ['Recorded already, or the address changed', 'This request changed. Reload before saving.'],
      ['Completed with an email open', 'Record each email at other companies first. Reload if you don’t see them.']].map(([a, b]) => `{ label: '${esc(a)}', value: '${esc(b)}' }`).join(',\n    ')}] })),
  h(U.Card, { title: 'Today’s answers, unchanged' }, h(U.DescriptionList, { layout: 'rows', items: [
    ${[['The connection can’t act right now', 'Do it by hand in Lakeside Carriers’ Admin console: its Google actions aren’t on right now.'],
      ['No connection', 'Close this account by hand.'],
      ['Before their last day', 'This removal isn’t due yet.'],
      ['The 31st Google action in an hour', 'Too many attempts. Please try again later.'],
      ['Google refuses', 'Google’s own reason. Nothing is recorded, and the button stays.'],
      ['Not IT or an administrator', 'No buttons; the route answers 403.']].map(([a, b]) => `{ label: '${esc(a)}', value: '${esc(b)}' }`).join(',\n    ')}] }))`);

// ── 10. Slice 2: that MC's Dispatch group, a close request, their page, undo ────────────────────────────────────────────
const REQUEST = shell(crumbs('IT', 'IT tasks', 'Riley Stone'), `h(U.PageHeader, { title: 'Close Riley Stone’s Lakeside Carriers account', badge: ${BADGE(...STATUS.P)}, meta: ['Asked by Avery Quinn on Dec 20, 2026'], actions: h(U.Button, { variant: 'outline', icon: 'refresh-cw' }, 'Refresh') }),
  h('div', { className: 'two' },
    h('div', { className: 'stack' }, h(U.Card, { title: 'Checklist', description: 'Finishing the last task updates their record and lets the manager know.', flush: true, actions: h('div', { style: { width: 176 } }, h(U.Progress, { label: 'Progress', value: 0, max: 2 })) }, h('ul', { className: 'gtask' },
      ${TASK('Close the email', 'Suspend riley@lakeside.example.test. Avery Quinn chose Suspend.', 'P', AND(GSAYS('info', 'Active in Google', 'in /Dispatch · checked 9:12 AM'), `h('div', { className: 'mainacts' }, ${BTN('Suspend in Google', 'pause', 'Suspend in Google: riley@lakeside.example.test')})`), BTN('Update'))},
      ${TASK('Shared passwords', 'Change any shared password for this account.', 'P', null, BTN('Update'))})),
      ${TIMELINE([['Request created', '', 'Dec 20']])}),
    h('div', { className: 'stack' },
      h(U.Card, { title: 'Close' }, h(U.DescriptionList, { layout: 'rows', items: [{ label: 'Company email', value: 'riley@lakeside.example.test' }] }))))`);
const ACC = (co, as, items, badge, line) => `h('li', null, h('div', null, h('span', { className: 'co' }, '${esc(co)}'), ${as ? `h('span', { className: 'ln' }, '${esc(as)}'), ` : ''}${items.map(i => `h('span', { className: 'em' }, '${esc(i)}')`).join(', ')}, h('span', { className: 'ln' }, '${esc(line)}'), h('div', { className: 'gs' }, ${badge})))`;
const PERSON = shell(crumbs('Dispatch', 'Dispatchers', 'Casey Hart'), `h(U.PageHeader, { title: 'Casey Hart', badge: ${BADGE('neutral', 'Left')}, meta: ['Left Dec 19, 2026', 'Access removed Dec 19, 2026'] }),
  h(U.Card, { title: 'Company accounts', description: 'Accounts at other companies they work for or worked for.' }, h('ul', { className: 'mails' },
    ${ACC('Lakeside Carriers', 'As Cody Hart', ['cody.hart@lakeside.example.test'], BADGE('neutral', 'Closed'), 'Closed Dec 19, 2026')},
    ${ACC('Harbor Line', '', ['casey.hart@harborline.example.test', '(555) 010-0188 · ext. 12'], BADGE('neutral', 'Closed'), 'Closed Dec 19, 2026')},
    ${ACC('Ridgeline Freight', '', ['loads@ridgeline.example.test'], BADGE('warning', 'Kept for load boards'), 'Signs in to Northwind Truckstop (Jordan Vale’s seat). Close it once no seat uses it.')},
    ${ACC('Blue Mesa Logistics', '', ['casey.hart@bluemesa.example.test'], BADGE('success', 'Active'), 'Kept for Jordan Vale')}))`, 'dispatchers');
const UNDO = withDialog(PERSON, `h(U.Dialog, { title: 'Undo Casey Hart’s leaving', description: 'For a mistake or a change of mind, until 30 days after the last day. Casey is Active again, as if they never left.', actions: [h(U.Button, { key: 'a' }, 'Undo leaving')] },
    h('div', { className: 'stack' },
      h(U.Textarea, { label: 'Why', value: '', rows: 2, hint: 'Staff only. Never health or other private details.' }),
      h(U.Card, { title: 'Doesn’t come back by itself', description: 'These changed when Casey left. Do them again if they should.' }, ${POINTS(['Their email at Lakeside Carriers is closed. IT can restore it in Lakeside Carriers’ Admin console. Then an administrator opens it again on their page.', 'Their email and RingCentral user at Harbor Line are closed. IT can restore them by hand. Then an administrator opens them again on their page.'])})))`);

// ── 11. Phones ──────────────────────────────────────────────────────────────────────────────────────────────────────────
const PHONE_SHELL = body => `h(Shell, { active: 'it', sections: ADM_NAV, user: BEKA, crumbs: [{ label: 'IT tasks' }, { label: 'Casey Hart' }] },
  h(U.PageHeader, { title: 'Casey Hart', badge: ${BADGE('danger', 'Remove access')} }),
  h(U.Card, { title: 'Removal checklist', description: 'Complete each step when their access is gone.', flush: true }, h('ul', { className: 'gtask' }, ${body})))`;
const PHONE = PHONE_SHELL(`${TASK('Google Workspace', MAIN_TEXT, 'P', AND(MAIN_OPEN, `h('div', { className: 'mainacts' }, ${FULLB('Archive in Google', 'archive', 'Archive in Google: casey.hart@example.test')})`, MAILS([LAKE_OPEN, HARBOR_OPEN, RIDGE_KEPT], LEFT_ALL)), FULLB('Update'))},
    ${TASK('Dispatch group membership', 'Remove Casey from the Dispatch group.', 'P', null, FULLB('Remove from the Dispatch group', 'user-minus'))}`);

module.exports = [
  page('OtherEmailsRemovalScreen', 1440, 1350, 'Removal: the Google Workspace step lists each email at another company. One with the button, one by hand with why, one kept because someone staying signs in with it (its password is changed instead)', OPEN),
  page('OtherEmailsArchiveScreen', 1440, 1350, 'Archive asks first, in that company’s own Google; nothing is forwarded from this one', withDialog(OPEN, ARCHIVE())),
  page('OtherEmailsPartlyScreen', 1440, 1350, 'Done in part: the dialog says what worked and what didn’t; Try again doesn’t repeat what worked', withDialog(OPEN, ARCHIVE({ part: true }))),
  page('OtherEmailsRefusedScreen', 1440, 1350, 'Refused: a refusal that says Reload replaces the button with Reload', withDialog(OPEN, REFUSED)),
  page('OtherEmailsProgressScreen', 1440, 1400, 'After two emails: each says who closed it and when, the step is In progress, and a status line says what is left', PROGRESS('Lakeside Carriers: archived. 2 emails left to record.')),
  page('OtherEmailsRecordScreen', 1440, 1400, 'Closed by hand: IT records what they did, or that there was nothing to close', withDialog(PROGRESS(), RECORD)),
  page('OtherEmailsPasswordScreen', 1440, 1400, 'A kept email: IT changes its password by hand and records it', withDialog(PROGRESS(), PASSWORD)),
  page('OtherEmailsUpdateScreen', 1440, 1400, 'Update leaves Completed out while an email is open, and says which', withDialog(PROGRESS(), UPDATE)),
  page('OtherEmailsAllRecordedScreen', 1440, 1450, 'Everything recorded: the step stays In progress until IT marks it Completed with Update; a by-hand record can still be changed', ALL),
  page('OtherEmailsDoneScreen', 1440, 1400, 'Finished: each email says what was done, by whom and when', DONE),
  page('OtherEmailsNoMainScreen', 1440, 1000, 'Their only email is at another company: the same step without a main email; the manager is asked Archive, Suspend or Delete', NO_MAIN),
  page('OtherEmailsStatesScreen', 1440, 3500, 'Every other case, one row each', STATES),
  page('OtherEmailsRefusalsScreen', 1440, 900, 'Refused: the new answers, and today’s that stay', REFUSALS),
  page('OtherEmailsGroupTickScreen', 1440, 1350, 'Slice 2: the confirmation also offers that company’s own Dispatch group; the checklist’s Dispatch group step is separate', withDialog(OPEN, ARCHIVE({ tick: true }))),
  page('OtherEmailsCloseRequestScreen', 1440, 800, 'Slice 2: a request to close one account gets the same line and button', REQUEST),
  page('OtherEmailsClosedOnPageScreen', 1440, 800, 'Slice 2: finishing the removal marks those accounts Closed on their page; one a load board seat uses is Kept for load boards. Blue Mesa is added here to show one kept for a person', PERSON),
  page('OtherEmailsUndoScreen', 1440, 800, 'Slice 2: Undo leaving names the accounts at other companies that don’t come back (part of the dialog)', UNDO),
  page('OtherEmailsPhoneScreen', 390, 1500, 'Phone: the rows stacked, buttons full width and 44px high, the step’s Update under its content', PHONE),
  page('OtherEmailsArchivePhoneScreen', 390, 844, 'Phone: the Archive dialog fills the screen (the built dialog keeps its buttons at the bottom)', withDialog(PHONE, ARCHIVE())),
];
