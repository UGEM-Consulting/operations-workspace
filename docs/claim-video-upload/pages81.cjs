// Section 72 (drawn Dec 10, 2026, for approval): adding a video to a claim from a computer or phone. Until now claims got
// videos only from drivers' Telegram groups (section 54, which listed "adding a video from the computer" as not included).
// A video can't pass the BFF (Vercel's 4.5 MB), so the browser sends it straight to the private bucket in pieces, through an
// upload the API starts; the API then checks the file and records it. Fictional people only.
const base = require('./pages63.cjs')[0];
const PRE = base.pre;
const STYLE = base.style
  + '.dlgbg{min-height:100%;display:grid;place-items:start center;padding:var(--space-6);background:var(--muted)}'
  + '.flist{list-style:none;margin:0;padding:0 var(--space-5)}.flist li{display:flex;flex-wrap:nowrap;justify-content:space-between;align-items:center;gap:8px;padding:10px 0;border-top:1px solid var(--border);font:400 14px/20px var(--font-sans)}.flist li:first-child{border-top:0}'
  + '.flist .who{display:flex;gap:8px;align-items:center;min-width:0;flex:1}.flist .who small{display:block;font:400 13px/18px var(--font-sans);color:var(--muted-foreground)}.flist .acts{display:flex;gap:4px;align-items:center;flex:none}'
  + '.flist li.new{background:color-mix(in srgb,var(--primary) 6%,transparent);margin:0 calc(-1 * var(--space-5));padding-left:var(--space-5);padding-right:var(--space-5)}'
  + '.flist li.up{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:6px 12px}.flist li.up .uo-progress{grid-column:1/-1}'
  + '.drop{border:1px dashed var(--input);border-radius:var(--radius-md);padding:var(--space-6) var(--space-4);display:grid;justify-items:center;gap:6px;text-align:center;font:400 14px/20px var(--font-sans)}.drop p{margin:0}.drop .muted{color:var(--muted-foreground);font-size:13px}'
  + '.chosen{display:grid;grid-template-columns:96px minmax(0,1fr) auto;gap:12px;align-items:center;padding:12px;border:1px solid var(--border);border-radius:var(--radius-md)}.chosen .vid{margin:0;max-width:none;width:96px}.chosen b{display:block;font:500 14px/20px var(--font-sans);overflow-wrap:anywhere}.chosen span.m{font:400 13px/18px var(--font-sans);color:var(--muted-foreground)}'
  + '.chosen--bad{border-color:var(--danger)}.chosen .vid.bad{background:transparent;border:1px dashed var(--border);color:var(--muted-foreground)}'
  + '.dstack{display:grid;gap:var(--space-4)}.dnote{margin:0;font:400 13px/18px var(--font-sans);color:var(--muted-foreground)}'
  + '.states{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:var(--space-5);align-items:start}.states>div{display:grid;gap:var(--space-2)}.states h3{margin:0;font:600 14px/20px var(--font-sans)}.states .uo-overlay{position:static;padding:0;background:none;min-height:0}.states .uo-dialog{max-width:none;width:100%}'
  + '.phonefull{min-height:100vh;display:grid;grid-template-rows:auto 1fr auto;background:var(--card)}.phonefull__head{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:12px 16px;border-bottom:1px solid var(--border)}.phonefull__head h2{margin:0;font:600 16px/24px var(--font-sans)}'
  + '.phonefull__body{padding:16px;display:grid;gap:16px;align-content:start}.phonefull__foot{display:grid;gap:8px;padding:12px 16px;border-top:1px solid var(--border)}.phonefull__foot .uo-btn{width:100%;justify-content:center}'
  + '.uo-card{position:relative}.sheetmenu{position:absolute;right:var(--space-4);top:56px;width:250px;z-index:2;border:1px solid var(--border);border-radius:var(--radius-md);background:var(--card);box-shadow:var(--shadow-lg);padding:4px}.sheetmenu div{display:flex;gap:10px;align-items:center;padding:10px 12px;border-radius:6px;font:500 14px/20px var(--font-sans)}.sheetmenu div small{display:block;font:400 12px/16px var(--font-sans);color:var(--muted-foreground)}.sheetmenu div.on{background:var(--accent)}'
  + '.decide{display:grid;gap:var(--space-3)}.decide ol{margin:0;padding-left:20px;display:grid;gap:var(--space-3);font:400 14px/20px var(--font-sans)}.decide li b{font-weight:600}'
  + '.whatlist{margin-top:4px;border:1px solid var(--border);border-radius:var(--radius-md);background:var(--card);box-shadow:var(--shadow-lg);padding:4px}.whatlist div{display:flex;justify-content:space-between;align-items:center;padding:8px 10px;border-radius:6px;font:400 14px/20px var(--font-sans)}.whatlist div.on{background:var(--accent);font-weight:500}'
  + 'pre.cors{margin:0;padding:12px;border-radius:var(--radius-md);background:var(--muted);font:400 12px/18px var(--font-mono, monospace);overflow:auto}';
const G = 'Adding a video to a claim';
const page = (name, width, height, subtitle, body) => ({ name, group: G, width, height, subtitle, body, style: STYLE, pre: PRE });
const crumbs = (...labels) => `[${labels.map(label => `{ label: '${label}' }`).join(', ')}]`;
const esc = text => text.replace(/'/g, '’');

// The claim page as built: header and the Photos and files card (a list, Add and, new, Add video) ---------------------------------
const CLAIM_HEAD = `h(U.PageHeader, { title: 'C-0022 · Cargo', badge: h(U.Badge, { tone: 'neutral', dot: true }, 'Open'), meta: ['Northwind Freight', 'Happened Dec 7, 2026', 'Sam Rivera · Truck 112'] })`;
const ICON = kind => kind === 'v' ? 'play' : kind === 'p' ? 'image' : kind === 'off' ? 'video-off' : 'file-text';
const ACT = kind => kind === 'v' ? "h(U.Button, { size: 'sm', variant: 'ghost' }, 'Play')" : kind === 'off' ? 'null' : "h(U.Button, { size: 'sm', variant: 'ghost' }, 'View')";
const ROW = (kind, name, sub, cls) => `h('li', { className: '${cls || ''}' }, h('span', { className: 'who' }, h(U.Icon, { name: '${ICON(kind)}' }), h('span', null, '${esc(name)}', h('small', null, '${esc(sub)}'))),
  h('span', { className: 'acts' }, ${ACT(kind)}, ${kind === 'off' ? 'null' : "h(U.Button, { size: 'sm', variant: 'ghost', icon: 'trash-2', 'aria-label': 'Remove' })"}))`;
const UPLOADING_ROW = `h('li', { className: 'up' }, h('span', { className: 'who' }, h(U.Icon, { name: 'upload' }), h('span', null, 'Video at the dock', h('small', null, 'Uploading · IMG_5210.MOV · 114 of 184 MB · about 40 seconds left'))),
  h(U.Button, { size: 'sm', variant: 'ghost' }, 'Cancel'), h(U.Progress, { label: 'Uploading Video at the dock', value: 62, max: 100, compact: true }))`;
const BASE_ROWS = [
  ROW('v', 'Video 1', 'From Telegram · Dec 7, 2026 · 0:42'),
  ROW('p', 'Photos at delivery', 'From Telegram · Dec 7, 2026'),
  ROW('p', 'BOL or delivery receipt with the receiver’s notes', 'From Telegram · Dec 7, 2026'),
  ROW('f', 'Claim form.pdf', 'Added by Dana Brooks · Dec 8, 2026'),
];
const ADD_BUTTONS = `h('div', { className: 'row-actions' }, h(U.Button, { size: 'sm', variant: 'outline', icon: 'upload' }, 'Add'), h(U.Button, { size: 'sm', variant: 'outline', icon: 'play' }, 'Add video'))`;
const FILES = (rows, { description, actions, foot } = {}) => `h(U.Card, { title: 'Photos and files', ${description ? `description: '${esc(description)}', ` : ''}actions: ${actions || ADD_BUTTONS}, flush: true },
  h('ul', { className: 'flist' }, ${rows.join(', ')})${foot ? ', ' + foot : ''})`;
const NEED = (label, have, note) => `{ e: h('span', null, '${esc(label)}'), s: ${have ? "h(U.Badge, { tone: 'success', dot: true }, 'Have it')" : "h(U.Badge, { tone: 'warning', dot: true }, 'Still needed')"}, n: h('span', { className: 'small muted' }, '${esc(note)}') }`;
const NEEDS = rows => `h(U.Card, { title: 'What it needs', description: 'Before filing with the insurer.', flush: true },
  h(U.Table, { caption: 'Evidence', columns: [{ key: 'e', label: 'Item' }, { key: 's', label: 'Status' }, { key: 'n', label: 'Where it is' }], rows: [${rows.join(', ')}] }))`;
const TIMELINE = items => `h(U.Card, { title: 'Timeline', description: 'Every change and note, with who made it.' }, h(U.Timeline, { items: [${items.join(', ')}] }))`;
const T = (title, meta, body) => `{ title: '${esc(title)}', meta: '${esc(meta)}'${body ? `, body: '${esc(body)}'` : ''} }`;
const CLAIM = (main, toast) => `h(Shell, { active: 'claims', sections: INS_NAV, user: INS, crumbs: ${crumbs('Insurance', 'Claims', 'C-0022')} },
  ${CLAIM_HEAD}, h('div', { className: 'stack' }, ${main.join(', ')})${toast ? ', ' + toast : ''})`;

// 1. The card: Add video beside Add -------------------------------------------------------------------------------------------------
const CARD = CLAIM([
  FILES(BASE_ROWS, { foot: `h('p', { className: 'small muted', style: { padding: '0 var(--space-5) var(--space-4)', margin: 0 } }, 'Add takes photos and PDFs. Add video takes one MP4 or MOV video at a time, up to 250 MB.')` }),
  NEEDS([NEED('Photos at delivery', true, 'Video 1 and a photo, from Telegram'), NEED('BOL or delivery receipt with the receiver’s notes', true, 'From Telegram'), NEED('Invoice or value of the goods', false, 'Ask the broker')]),
]);

// 2. Choosing the video -------------------------------------------------------------------------------------------------------------
const WHAT = `h(U.Select, { label: 'What it shows', optional: true, width: 'full', placeholder: 'Something else', value: 'PHOTOS_DELIVERY', options: [{ value: 'PHOTOS_DELIVERY', label: 'Photos at delivery' }, { value: 'BOL', label: 'BOL or delivery receipt with the receiver’s notes' }, { value: 'INVOICE', label: 'Invoice or value of the goods' }] })`;
const NAME = value => `h(U.Input, { label: 'Name', optional: true, width: 'full', value: '${esc(value || '')}', hint: 'For example: Unloading at the dock.' })`;
const DROP = `h('div', { className: 'drop' }, h(U.Icon, { name: 'upload' }), h('p', null, h('b', null, 'Choose a video'), ' or drop it here'), h('p', { className: 'muted' }, 'MP4 or MOV, up to 250 MB. On a phone, a video from the camera roll or a new one from the camera.'), h(U.Button, { size: 'sm', variant: 'outline' }, 'Choose video'))`;
const CHOSEN = (name, meta, { bad, change = true } = {}) => `h('div', { className: 'chosen${bad ? ' chosen--bad' : ''}' }, h('div', { className: 'vid${bad ? ' bad' : ''}' }, ${bad ? "h(U.Icon, { name: 'video-off' })" : "h('span', { className: 'vid__len' }, '1:24'), h('span', { className: 'vid__play' }, h(U.Icon, { name: 'play' }))"}),
  h('div', null, h('b', null, '${esc(name)}'), h('span', { className: 'm' }, '${esc(meta)}')), ${change ? "h(U.Button, { size: 'sm', variant: 'ghost' }, 'Change')" : 'null'})`;
const DLG = (title, body, actions, extra = '') => `h(U.Dialog, { title: '${esc(title)}', description: 'C-0022 · Cargo · Northwind Freight', ${extra}actions: ${actions} }, h('div', { className: 'dstack' }, ${body.join(', ')}))`;
const BG = inner => `h('div', { className: 'dlgbg' }, ${inner})`;
const CHOOSE = BG(DLG('Add a video', [WHAT, NAME(''), DROP,
  `h('p', { className: 'dnote' }, 'It goes straight to the workspace’s private storage, the same place as the claim’s photos. Keep this page open until it’s added.')`],
  "h(U.Button, { disabled: true }, 'Upload')"));
const READY = BG(DLG('Add a video', [WHAT, NAME('Unloading at the dock'), CHOSEN('IMG_5210.MOV', '184 MB · 1:24 · MOV'),
  `h('p', { className: 'dnote' }, 'Keep this page open until it’s added. On a phone, keep the screen on.')`],
  "h(U.Button, { icon: 'upload' }, 'Upload')"));

// 2b. Rate confirmation in What it shows (Add only: it is a document) -----------------------------------------------------------
const OPTIONS = ['Something else', 'Photos at delivery', 'BOL or delivery receipt with the receiver’s notes', 'The formal claim with its amount', 'Invoice or value of the goods', 'Rate confirmation'];
const LIST_OPEN = `h('div', { className: 'whatlist', role: 'listbox', 'aria-label': 'What it shows' }, ${OPTIONS.map(o => o === 'Rate confirmation'
  ? `h('div', { role: 'option', className: 'on', 'aria-selected': 'true' }, '${esc(o)}', h(U.Badge, { tone: 'info' }, 'New'))`
  : `h('div', { role: 'option' }, '${esc(o)}')`).join(', ')})`;
const RATECON = `h('div', { className: 'states', style: { padding: 24 } },
  h('div', null, h('h3', null, 'What it shows: the list, with Rate confirmation'), h(U.Dialog, { title: 'Add photos or files', description: 'C-0022 · Cargo · Northwind Freight', actions: h(U.Button, null, 'Add') }, h('div', { className: 'dstack' },
    h(U.Field, { label: 'What it shows', optional: true, htmlFor: 'what-open' }, h('div', { className: 'uo-select-wrap' }, h('div', { id: 'what-open', className: 'uo-input uo-select uo-input--md', style: { display: 'flex', alignItems: 'center' } }, 'Rate confirmation'), h(U.Icon, { name: 'chevron-down', className: 'uo-select-wrap__icon' })), ${LIST_OPEN}),
    h(U.Input, { label: 'Name', optional: true, width: 'full', value: 'Rate con, load 448172' }),
    h(U.Field, { label: 'Photos or PDFs', hint: 'Up to 10 at a time. Each PDF up to 3 MB.', htmlFor: 'f' }, h('div', { className: 'chosen', style: { gridTemplateColumns: '28px minmax(0,1fr)' } }, h(U.Icon, { name: 'file-text' }), h('div', null, h('b', null, 'RateCon_448172.pdf'), h('span', { className: 'm' }, '2 pages · 180 KB'))))))),
  h('div', null, h('h3', null, 'Added: the row and the timeline'), h(U.Card, { title: 'Photos and files', actions: ${ADD_BUTTONS}, flush: true }, h('ul', { className: 'flist' }, ${ROW('f', 'Rate con, load 448172', 'Rate confirmation · Added by Dana Brooks · Dec 10, 2026', 'new')}, ${BASE_ROWS.slice(0, 2).join(', ')})),
    h(U.Card, { title: 'Timeline' }, h(U.Timeline, { items: [${T('File added · Rate confirmation', 'Dana Brooks · Dec 10, 2026, 10:51')}] })),
    h('p', { className: 'small muted' }, 'Offered for every kind of claim, in Add (photos and PDFs) only: a rate confirmation is a document, so Add video doesn’t list it. It isn’t one of the things a claim needs before filing, so What it needs doesn’t list it.')))`;

// 3. Uploading, then checking ---------------------------------------------------------------------------------------------------
const PROG = (value, label, valueLabel) => `h(U.Progress, { label: '${esc(label)}', value: ${value}, max: 100, valueLabel: '${esc(valueLabel)}' })`;
const UPLOADING = BG(DLG('Adding a video', [CHOSEN('IMG_5210.MOV', '184 MB · 1:24 · Unloading at the dock', { change: false }),
  PROG(62, 'Uploading', '114 of 184 MB'),
  `h('p', { className: 'dnote', role: 'status' }, 'About 40 seconds left. You can close this window: the upload goes on in the card below while you stay on this claim.')`],
  "h(U.Button, { disabled: true }, 'Uploading…')", "cancelLabel: 'Cancel upload', "));
const CHECKING = BG(DLG('Adding a video', [CHOSEN('IMG_5210.MOV', '184 MB · 1:24 · Unloading at the dock', { change: false }),
  PROG(100, 'Uploaded', '184 of 184 MB'),
  `h('p', { className: 'dnote', role: 'status' }, 'Checking the video and adding it to the claim. This takes a few seconds.')`],
  "h(U.Button, { disabled: true }, 'Adding…')", "cancelLabel: 'Cancel upload', "));
const UPLOAD_SCREEN = `h('div', { className: 'states', style: { padding: 24 } },
  h('div', null, h('h3', null, 'Uploading'), ${UPLOADING.replace(/^h\('div', \{ className: 'dlgbg' \}, /, '').replace(/\)$/, '')}),
  h('div', null, h('h3', null, 'Uploaded: the workspace checks it'), ${CHECKING.replace(/^h\('div', \{ className: 'dlgbg' \}, /, '').replace(/\)$/, '')}))`;

// 4. In the card while it uploads (the window was closed) ----------------------------------------------------------------------
const IN_CARD = CLAIM([
  FILES([UPLOADING_ROW, ...BASE_ROWS], { actions: `h('div', { className: 'row-actions' }, h(U.Button, { size: 'sm', variant: 'outline', icon: 'upload' }, 'Add'), h(U.Button, { size: 'sm', variant: 'outline', icon: 'play', disabled: true }, 'Add video'))` }),
  TIMELINE([T('Claim started from report R-0041', 'Dana Brooks · Dec 8, 2026, 09:14', '2 photos and 1 video kept.')]),
]);

// 5. Problems: each state of the dialog ----------------------------------------------------------------------------------------
const ERR = (title, text, actions) => `h(U.Alert, { tone: 'danger', title: '${esc(title)}' }, h('p', null, '${esc(text)}')${actions ? `, ${actions}` : ''})`;
const STATE = (heading, dialog) => `h('div', null, h('h3', null, '${esc(heading)}'), ${dialog})`;
const PROBLEMS = `h('div', { className: 'states', style: { padding: 24 } },
  ${STATE('Too large (checked before anything is sent)', DLG('Add a video', [WHAT, CHOSEN('IMG_5333.MOV', '612 MB · 4:10 · MOV', { bad: true }),
    ERR('This video is 612 MB. The limit is 250 MB.', 'Trim it on the phone first (in Photos: Edit, then drag the ends), or record a shorter one. Sending it in Telegram as a video also makes it smaller.')],
    "h(U.Button, { disabled: true }, 'Upload')"))},
  ${STATE('Not an MP4 or MOV', DLG('Add a video', [WHAT, CHOSEN('dashcam_0412.avi', '38 MB · AVI', { bad: true }),
    ERR('This file isn’t an MP4 or MOV video.', 'Only MP4 and MOV videos can be added; they play on every computer and phone. A camera app or the dash camera’s own software can save it as MP4. Photos and PDFs go in with Add.')],
    "h(U.Button, { disabled: true }, 'Upload')"))},
  ${STATE('The connection dropped', DLG('Adding a video', [CHOSEN('IMG_5210.MOV', '184 MB · 1:24 · Unloading at the dock', { change: false }),
    PROG(62, 'Stopped', '114 of 184 MB'),
    ERR('The upload stopped at 114 MB.', 'The connection dropped. Try again goes on from where it stopped, for the next 24 hours, while this page stays open.')],
    "h(U.Button, { icon: 'refresh-cw' }, 'Try again')", "cancelLabel: 'Cancel upload', "))},
  ${STATE('The check refused it', DLG('Adding a video', [CHOSEN('IMG_5210.MOV', '184 MB · MOV', { change: false }),
    ERR('This file isn’t a video the workspace can play.', 'It was uploaded but doesn’t start like an MP4 or MOV video, so it wasn’t added and has been removed. Try saving it again from the phone or camera.')],
    "h(U.Button, { variant: 'outline' }, 'Choose another')", "cancelLabel: 'Close', "))},
  ${STATE('Storage isn’t answering', DLG('Add a video', [WHAT, CHOSEN('IMG_5210.MOV', '184 MB · 1:24 · MOV'),
    ERR('File storage is unavailable.', 'Nothing was sent. Try again in a few minutes.')],
    "h(U.Button, { icon: 'refresh-cw' }, 'Try again')"))},
  ${STATE('Ten added here already', DLG('Add a video', [
    `h(U.Alert, { tone: 'warning', title: 'This claim has 10 videos added here' }, h('p', null, 'That’s the most for one claim. Remove one you don’t need to add another. Videos from Telegram don’t count toward this.'))`],
    "h(U.Button, { disabled: true }, 'Upload')", "cancelLabel: 'Close', "))})`;

// 6. Leaving while it uploads --------------------------------------------------------------------------------------------------
const LEAVE = BG(`h(U.Dialog, { size: 'sm', tone: 'warning', title: 'Stop uploading the video?', description: 'Video at the dock is 62% uploaded (114 of 184 MB).', cancelLabel: 'Keep uploading', actions: h(U.Button, { variant: 'danger' }, 'Stop and leave') },
  h('p', { className: 'dnote' }, 'If you leave this claim, the upload stops and nothing is added. You would choose the video again and start over.'))`);
const LEAVE_SCREEN = `h('div', { className: 'states', style: { padding: 24 } },
  h('div', null, h('h3', null, 'Leaving the claim, or closing it with Cancel upload'), ${LEAVE.replace(/^h\('div', \{ className: 'dlgbg' \}, /, '').replace(/\)$/, '')}),
  h('div', null, h('h3', null, 'Closing the tab or the browser'), h(U.Card, { title: 'The browser’s own question' }, h('p', { className: 'small muted', style: { margin: 0 } }, 'Closing the tab, reloading or typing another address shows the browser’s Leave site? question; its words can’t be changed. Stopping removes the part already sent (the workspace asks storage to delete it, and the nightly clean-up removes anything left).'))))`;

// 7. Added: the row, the toast, the timeline, What it needs -------------------------------------------------------------------
const ADDED = CLAIM([
  FILES([ROW('v', 'Unloading at the dock', 'Added by Dana Brooks · Dec 10, 2026 · 1:24 · 184 MB', 'new'), ...BASE_ROWS]),
  NEEDS([NEED('Photos at delivery', true, 'Video 1, a photo and Unloading at the dock'), NEED('BOL or delivery receipt with the receiver’s notes', true, 'From Telegram'), NEED('Invoice or value of the goods', false, 'Ask the broker')]),
  TIMELINE([T('Video added · Photos at delivery', 'Dana Brooks · Dec 10, 2026, 10:42', 'Unloading at the dock, 1:24.'), T('Claim started from report R-0041', 'Dana Brooks · Dec 8, 2026, 09:14', '2 photos and 1 video kept.')]),
], `h('div', { style: { position: 'fixed', right: 24, bottom: 24, width: 360 } }, h(U.Toast, { title: 'Video added', description: 'Unloading at the dock · 1:24' }))`);

// 8. The viewer, as section 54's -----------------------------------------------------------------------------------------------
const VIEWER = `h('div', { className: 'vw' }, h('div', { className: 'vw__box', role: 'dialog', 'aria-label': 'Unloading at the dock' },
  h('div', { className: 'vw__head' }, h('div', null, h('h2', null, 'Unloading at the dock · C-0022'), h('p', null, 'Added by Dana Brooks · Dec 10, 2026, 10:42 · 1:24 · 184 MB · Photos at delivery')), h('div', { className: 'row-actions' }, h(U.Button, { variant: 'outline', size: 'sm', icon: 'download' }, 'Download'), h(U.Button, { variant: 'ghost', size: 'sm', icon: 'x', 'aria-label': 'Close' }))),
  h('div', { className: 'vw__stage' }, h('div', { className: 'vw__frame' }, h('span', { className: 'vid__play' }, h(U.Icon, { name: 'pause' })),
    h('div', { className: 'vw__ctl' }, h(U.Icon, { name: 'pause' }), h('span', null, '0:31 / 1:24'), h('span', { className: 'bar' }, h('i')), h(U.Icon, { name: 'volume-2' }), h(U.Icon, { name: 'maximize' })))),
  h('div', { className: 'vw__foot' }, h(U.Button, { variant: 'outline', icon: 'arrow-left', disabled: true }, 'Back'), h('span', { className: 'vw__n' }, '1 of 2 videos'), h(U.Button, { variant: 'outline', iconRight: 'arrow-right' }, 'Video 1'))))`;

// 9. Phone ------------------------------------------------------------------------------------------------------------------
const PHONE_CARD = `h(Shell, { active: 'claims', sections: INS_NAV, user: INS, crumbs: ${crumbs('Claims', 'C-0022')} },
  ${CLAIM_HEAD}, h('div', { className: 'stack' }, ${FILES(BASE_ROWS.slice(0, 3), { actions: `h(U.Button, { size: 'sm', variant: 'outline', icon: 'plus', iconRight: 'chevron-down', 'aria-expanded': 'true' }, 'Add')`,
    foot: `h('div', { className: 'sheetmenu', role: 'menu' }, h('div', { role: 'menuitem' }, h(U.Icon, { name: 'image' }), h('span', null, 'Photos or PDFs', h('small', null, 'From the camera, photos or files'))), h('div', { role: 'menuitem', className: 'on' }, h(U.Icon, { name: 'play' }), h('span', null, 'Video', h('small', null, 'MP4 or MOV, up to 250 MB'))))` })}))`;
const PHONE_UP = `h('div', { className: 'phonefull', role: 'dialog', 'aria-label': 'Adding a video' },
  h('div', { className: 'phonefull__head' }, h('h2', null, 'Adding a video'), h(U.Button, { variant: 'ghost', size: 'sm', icon: 'x', 'aria-label': 'Close' })),
  h('div', { className: 'phonefull__body' }, h('p', { className: 'dnote', style: { margin: 0 } }, 'C-0022 · Cargo'), ${CHOSEN('Video from Camera', '96 MB · 0:44 · Unloading at the dock', { change: false })},
    ${PROG(35, 'Uploading', '34 of 96 MB')},
    h(U.Alert, { tone: 'info', title: 'Keep the screen on' }, h('p', null, 'A phone stops uploads when the screen locks or you switch apps. If it stops, Try again goes on from where it was.'))),
  h('div', { className: 'phonefull__foot' }, h(U.Button, { disabled: true }, 'Uploading…'), h(U.Button, { variant: 'outline' }, 'Cancel upload')))`;
const PHONE_STOPPED = `h('div', { className: 'phonefull', role: 'dialog', 'aria-label': 'Adding a video' },
  h('div', { className: 'phonefull__head' }, h('h2', null, 'Adding a video'), h(U.Button, { variant: 'ghost', size: 'sm', icon: 'x', 'aria-label': 'Close' })),
  h('div', { className: 'phonefull__body' }, h('p', { className: 'dnote', style: { margin: 0 } }, 'C-0022 · Cargo'), ${CHOSEN('Video from Camera', '96 MB · 0:44 · Unloading at the dock', { change: false })},
    ${PROG(35, 'Stopped', '34 of 96 MB')},
    ${ERR('The upload stopped at 34 MB.', 'The screen locked or the signal dropped. Try again goes on from where it stopped.')}),
  h('div', { className: 'phonefull__foot' }, h(U.Button, { icon: 'refresh-cw' }, 'Try again'), h(U.Button, { variant: 'outline' }, 'Cancel upload')))`;
const PHONE_VIEWER = `h('div', { className: 'phonevw', role: 'dialog', 'aria-label': 'Unloading at the dock' },
  h('div', { className: 'phonevw__head' }, h('div', null, 'Unloading at the dock', h('span', null, 'Dana Brooks · 1:24 · 184 MB')), h(U.Icon, { name: 'x' })),
  h('div', { className: 'vw__frame' }, h('span', { className: 'vid__play' }, h(U.Icon, { name: 'play' })), h('div', { className: 'vw__ctl' }, h(U.Icon, { name: 'play' }), h('span', null, '0:00 / 1:24'), h('span', { className: 'bar' }, h('i', { style: { right: '100%' } })), h(U.Icon, { name: 'maximize' }))),
  h('div', { className: 'phonevw__foot' }, h('span', null, '1 of 2 videos'), h('span', null, 'Video 1 →')))`;

// 10. How it works, and what to decide ------------------------------------------------------------------------------------------
const RULE = (icon, title, text) => `h('div', { className: 'rule' }, h(U.Icon, { name: '${icon}' }), h('div', null, h('b', null, '${esc(title)}'), h('p', { className: 'small muted', style: { margin: '2px 0 0' } }, '${esc(text)}')))`;
const CORS = `[{"origin": ["https://<the workspace web address>"], "method": ["PUT", "DELETE"], "responseHeader": ["Content-Type", "Content-Range", "Range", "X-Goog-Resumable"], "maxAgeSeconds": 3600}]`;
const RULES = `h('div', { className: 'stack', style: { padding: 24 } },
  h(U.Card, { title: 'How a video gets to the claim' }, h('div', { className: 'rules' },
    ${RULE('lock', 'The API starts the upload', 'Add video asks the API (claims manager, GM, administrators) to start one: it checks the claim, the type and size the browser says (at most 250 MB), the count and the rate limits, makes the key claims/<claim>/videos/<file>.(mp4|mov) itself (claimFileKey), records a waiting upload (a new table, so a migration) and opens a resumable upload in the bucket for exactly that key, type and size (X-Upload-Content-Length), only if nothing is stored there yet (ifGenerationMatch 0). Storage refuses anything larger. The upload’s address goes to the browser once and is never stored or logged.')},
    ${RULE('upload', 'The browser sends it straight to storage, in pieces', 'In 8 MB pieces, never through Vercel (its limit is 4.5 MB). The browser keeps the upload’s address in memory only; after a dropped connection it asks storage how much arrived (the Range header) and goes on from there, which is why Try again works only while the page stays open. The address stops working after 24 hours.')},
    ${RULE('shield-check', 'The API checks it, then records it', 'When the last piece is in, the browser asks the API to add it. The API reads the stored file’s size (exactly what was started) and its first bytes (an MP4 or MOV box, section 54’s check) without reading the whole file, then, locking the claim, counts its added videos again (another upload may have finished first) and records the claim file (source UPLOAD) and a VIDEO_ADDED entry; the claim’s version stays, so a video finishing in the background never makes Edit details stale, and confirming again answers the same. This takes a second or two, well inside the 90 seconds a request may take. A file that fails is removed.')},
    ${RULE('trash-2', 'Nothing left behind', 'Cancel: the browser ends the upload in storage itself (whoever holds the address may end it, and only the browser has it), then tells the API, which marks the waiting upload cancelled and removes the file if one was stored; so does a refused check. A closed tab or a dropped connection never ends it: the waiting upload expires after 24 hours, and ScanSweeper already removes a file under claims/<claim>/videos/ that no claim file names once it is a day old, so a video that can still be added is never removed.')},
    ${RULE('play', 'Playing, as section 54', 'It plays and downloads through the same short-lived signed links as Telegram videos (LINK_SECONDS, 15 minutes). The fingerprint every claim file keeps (SHA-256) is worked out afterwards by a background job, as section 54 copies Telegram videos, since reading 250 MB could outlast a request. Until then the column is empty, which a database rule allows only for a video added here (source UPLOAD, a video type). The length shown comes from the browser, for display only. Nothing is converted, cut or made smaller.')},
    ${RULE('hard-drive', 'Development and staging', 'Staging has its own bucket and works as production, once its CORS rule is in place and tested there. Locally (development) there is no bucket: the pieces go through the BFF to an API route as JSON in about 3 MB pieces (4 MB once written as text), since the BFF takes only JSON and at most 4.4 MB; that route exists only with local storage, as the local video route does today.')})),
  h(U.Card, { title: 'One setting you make on each bucket: CORS' }, h('div', { className: 'stack-sm' },
    h('p', { className: 'small', style: { margin: 0 } }, 'A browser may send a file to storage.googleapis.com only when storage allows the workspace’s address. Playing videos needs no rule (a video element doesn’t ask), but uploading does, and resuming needs the browser to read storage’s Range header. A resumable upload may follow the address given when it was opened as well as the bucket’s rule, so this is tested on staging (its own bucket) before production relies on it. Production and staging each get a rule with their own web address only, PUT to send and DELETE to stop:'),
    h('pre', { className: 'cors' }, '${esc(CORS)}'),
    h('p', { className: 'small muted', style: { margin: 0 } }, 'Set with: gcloud storage buckets update gs://<bucket> --cors-file=cors.json. The workspace never changes bucket settings itself. The build’s first step on staging is a real upload from a phone and a computer, including a dropped connection.'))),
  h(U.Card, { title: 'For you to decide' }, h('div', { className: 'decide' }, h('ol', null,
    h('li', null, h('b', null, 'Size: 250 MB a video. '), 'About 2 minutes of phone video at 1080p, or 30 seconds of 4K. Larger is possible, but slow on a phone signal. Telegram videos stay at 20 MB (Telegram’s limit for bots).'),
    h('li', null, h('b', null, 'Count: 10 added here per claim. '), 'Counted: videos added on the claim page (source UPLOAD) and not removed. Telegram videos stay out (they have their own 5 per report).'),
    h('li', null, h('b', null, 'Rate: 20 videos started per person per hour. '), 'Opening and downloading keep section 54’s limits.'),
    h('li', null, h('b', null, 'One video at a time on a page. '), 'Add takes up to 10 photos or PDFs together; videos are large, so one each on a page, with its own progress. A person may have at most 3 uploading at once, across tabs and devices.'),
    h('li', null, h('b', null, 'Rate confirmation: an option, not required. '), 'Offered in What it shows for every kind of claim, in Add only (it is a document). You decided Dec 10: optional for every kind, never required. The API goes first when deploying, since an older API refuses the new item.'),
    h('li', null, h('b', null, 'Who: the claims manager, the GM and administrators, '), 'as for the claim’s other files. Removing an added video works as for photos: it comes off the claim and the file is kept. A removed video no longer counts toward the 10, so stored videos have no overall limit; with the hourly limit that stays small.'))))
  , h(U.Alert, { tone: 'neutral', title: 'Not part of this' }, h('ul', { className: 'bullets' }, h('li', null, 'Making videos smaller or converting other formats (AVI, MKV, WebM).'), h('li', null, 'Videos on From Telegram’s reports or anywhere else in the workspace.'), h('li', null, 'Uploads that go on after the page is closed.'))))`;

module.exports = [
  page('ClaimVideoAddCardScreen', 1440, 1000, 'The claim’s Photos and files card gets Add video beside Add', CARD),
  page('ClaimVideoChooseScreen', 1100, 800, 'Add a video: what it shows, a name, and choosing one MP4 or MOV up to 250 MB', CHOOSE),
  page('ClaimVideoReadyScreen', 1100, 760, 'A video chosen: its name, size and length, then Upload', READY),
  page('ClaimVideoUploadingScreen', 1300, 620, 'Uploading with progress and Cancel upload, then the check before it is added', UPLOAD_SCREEN),
  page('ClaimVideoInCardScreen', 1440, 860, 'With the window closed, the upload goes on as a row in the card, with Cancel', IN_CARD),
  page('ClaimVideoProblemsScreen', 1300, 1500, 'Too large, wrong type, a dropped connection with Try again, a refused check, storage down, and the limit reached', PROBLEMS),
  page('ClaimVideoLeaveScreen', 1300, 560, 'Leaving the claim mid-upload asks first; closing the tab gets the browser’s question', LEAVE_SCREEN),
  page('ClaimVideoAddedScreen', 1440, 1100, 'Added: the new row, the toast, the timeline entry and What it needs', ADDED),
  page('ClaimVideoAddedViewerScreen', 1440, 900, 'An added video opens in the same viewer as Telegram videos, with who added it', VIEWER),
  page('ClaimVideoAddPhoneScreen', 390, 900, 'On a phone: one Add menu with Photos or PDFs and Video', PHONE_CARD),
  page('ClaimVideoUploadPhoneScreen', 390, 760, 'On a phone: full-screen progress, keep the screen on', PHONE_UP),
  page('ClaimVideoStoppedPhoneScreen', 390, 760, 'On a phone: stopped when the screen locked, Try again goes on', PHONE_STOPPED),
  page('ClaimVideoAddedPhoneViewerScreen', 390, 700, 'On a phone: an added video fills the screen', PHONE_VIEWER),
  page('ClaimFileRateConScreen', 1300, 900, 'What it shows gets Rate confirmation in Add (photos and PDFs), on every kind of claim', RATECON),
  page('ClaimVideoUploadRulesScreen', 1100, 1600, 'How it works (upload straight to storage, the check, clean-up, CORS) and the limits to decide', RULES),
];
