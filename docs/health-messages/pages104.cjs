// Section 93 (drawn Dec 23, 2026, for approval; rules sheet docs/workflow/sheets/section-93-emails-and-waiting-messages.md):
// System health gets a Sending email line, messages that wait, and alerts that reached nobody. Same page as section 90, whose
// parts it uses (pages101.cjs). Fictional people and MCs.
const { kit: K } = require('./pages101.cjs');
const { esc, BADGE, LINE, MORE, FAIL, WORDS, J, OK, QUIET, G_OK, S_OK } = K;
const G = 'System health: emails and waiting messages';
const STYLE = K.STYLE + '.act{font:400 12px/16px var(--font-sans);color:var(--muted-foreground)}.dlgbg .fail{margin:0 calc(-1*var(--space-5))}';
const page = (name, width, height, subtitle, body) => ({ name, group: G, width, height, subtitle, body, style: STYLE, pre: K.PRE });
const today = row => row.map((cell, i) => i === 2 ? cell.replace('Dec 22', 'Dec 23') : cell);

// Sending email, in each state
const EVERY = 'Checked every 10 minutes';
const EMAIL = ['Sending email', EVERY, 'Dec 23, 2:14 PM', 'Working'];
const EMAILBAD = ['Sending email', 'Checked every hour while the sign-in is refused', 'Dec 23, 2:14 PM', 'Failing', [['Email sign-in refused'], ['Last worked Dec 23, 1:04 PM']]];
const REST = [...OK, S_OK, G_OK].map(today), QUIETS = QUIET.map((row, i) => i ? row : today(row));
const STAFFLATE = ['Staff alerts', J.staff[1], 'Dec 23, 12:46 PM', 'Late', [['Should have finished by 1:01 PM']]];

// Messages ---------------------------------------------------------------------------------------------------------------------
// One message: [when, what, outbox · channel, to, 'wait' | 'stuck' | 'fail', why, action]
const HOW = { wait: ['warning', 'Waiting'], stuck: ['warning', 'Stuck sending'], fail: ['danger', 'Not delivered'], off: ['neutral', 'Not delivered'] };
// Waiting messages are one line for each kind: how many, and when the oldest was made.
const HOWOF = how => /^\d/.test(how) ? ['warning', `${how} waiting`] : HOW[how];
const ACT = action => action === 'Try again' ? `h(U.Button, { size: 'sm', variant: 'outline' }, 'Try again')` : `h('span', { className: 'act' }, '${esc(action)}')`;
const WHY = ([, , , , how, why]) => `h('div', { className: 'cell' }, ${BADGE(...HOWOF(how))}${why ? `, h('small', null, '${esc(why)}')` : ''})`;
const TEXT = 'The last 30 days: stuck and waiting ones first, then the newest. Waiting ones are one line for each kind. Try again is offered once, within a week, for staff alerts and applicant updates; never for announcements, Safety reminders or groups.';
const MSG = (rows, more, text = TEXT) => `h(U.Card, { title: 'Messages not delivered', description: '${esc(text)}', flush: true }, h(U.Table, { caption: 'Messages not delivered', columns: [{ key: 'w', label: 'When', nowrap: true, muted: true }, { key: 'k', label: 'What', primary: true }, { key: 't', label: 'To' }, { key: 'y', label: 'Why' }, { key: 'a', label: 'Try again' }],
      rows: [${rows.map(row => `{ w: '${esc(row[0])}', k: h('div', { className: 'cell' }, h('span', null, '${esc(row[1])}'), h('small', null, '${esc(row[2])}')), t: '${esc(row[3])}', y: ${WHY(row)}, a: ${ACT(row[6])} }`).join(', ')}] })${more ? `, ${MORE(more)}` : ''})`;
const PMSG = (rows, more) => `h(U.Card, { title: 'Messages not delivered', description: 'The last 30 days: stuck and waiting ones first, then the newest.', flush: true }, h('ul', { className: 'jl' }, ${rows.map(row => `h('li', null, h('div', { className: 'top' }, h('b', null, '${esc(row[1])}'), h('span', null, ${BADGE(...HOWOF(row[4]))})), ${[row[5], `To ${row[3].startsWith('IT') ? row[3] : row[3][0].toLowerCase() + row[3].slice(1)} · ${row[0].replace('Since', 'since')}`, row[2]].filter(Boolean).map(text => LINE([text])).join(', ')}, ${row[6] === 'Try again' ? `h(U.Button, { variant: 'outline', style: { justifySelf: 'start', minHeight: 44 } }, 'Try again')` : ACT(/^(Goes|Telegram)/.test(row[6]) ? row[6] : `Try again: ${row[6][0].toLowerCase()}${row[6].slice(1)}`)})`).join(', ')})${more ? `, ${MORE(more)}` : ''})`;
const NONE = `h(U.Card, { title: 'Messages not delivered', description: 'The last 30 days, newest first.' }, h('p', { className: 'small muted', style: { margin: 0 } }, 'No message failed or is waiting.'))`;
const ITSELF = 'Goes by itself';
const FAILED = [
  ['Dec 23, 1:41 PM', 'Changes requested', 'Applicant updates · Email', 'An applicant', 'fail', 'Email sign-in refused', 'Try again'],
  ['Dec 23, 1:22 PM', 'Setup complete', 'Staff alerts · Email', 'An applicant', 'fail', 'Email sign-in refused', 'Try again'],
  ['Dec 23, 1:10 PM', 'Document reminder', 'Safety reminders · Email', 'A driver', 'fail', 'Email sign-in refused', 'Not offered'],
];
const WAITING = [
  ['Since Dec 23, 12:48 PM', 'Removal waiting', 'Staff alerts · Telegram', 'IT specialists', '5', '', ITSELF],
  ['Since Dec 23, 12:51 PM', 'Application waiting for review', 'Staff alerts · Telegram', 'Dispatch managers', '4', '', ITSELF],
  ['Since Dec 23, 1:02 PM', 'Claim report', 'Staff alerts · Telegram', 'The claims manager', '3', '', ITSELF],
];
const NOBOT = 'Telegram isn’t set up';
const GROUPWAIT = [
  ['Since Dec 22, 6:20 PM', 'Removal due', 'Telegram groups · Telegram', 'IT’s group', '3', '', NOBOT],
  ['Since Dec 23, 9:00 AM', 'Announcement', 'Announcements · Telegram', 'Teams’ groups', '1', '', NOBOT],
];

// Alerts that reached nobody ---------------------------------------------------------------------------------------------------
// One line: [what, to, how many, latest, why, the page to look at]
const LOST = [
  ['Removal waiting', 'IT specialists', '3', 'Dec 22, 5:12 PM', 'Telegram wasn’t set up', 'IT tasks'],
  ['Application waiting for review', 'Dispatch managers', '2', 'Dec 22, 4:40 PM', 'Telegram wasn’t set up', 'Applications'],
  ['Claim date due', 'The claims manager', '2', 'Dec 23, 9:00 AM', 'Not connected to Telegram', 'Claims'],
];
const LOSTNOW = [LOST[0], LOST[1], ['Claim report', 'The claims manager', '1', 'Dec 23, 10:32 AM', 'Telegram wasn’t set up', 'Claims']];
const PAGELINK = text => `h('a', { className: 'link', href: '#' }, '${esc(text)}')`;
const LOSTTEXT = 'The last 7 days. These aren’t sent later, so look at each one’s page.';
const NOBODY = rows => `h(U.Card, { title: 'Alerts that reached nobody', description: '${LOSTTEXT}', flush: true }, h(U.Table, { caption: 'Alerts that reached nobody', columns: [{ key: 'k', label: 'What', primary: true }, { key: 't', label: 'For' }, { key: 'n', label: 'Alerts', align: 'right' }, { key: 'l', label: 'Latest', nowrap: true, muted: true }, { key: 'y', label: 'Why' }, { key: 'p', label: 'Look at' }],
      rows: [${rows.map(([what, to, count, last, why, look]) => `{ k: '${esc(what)}', t: '${esc(to)}', n: '${count}', l: '${esc(last)}', y: '${esc(why)}', p: ${PAGELINK(look)} }`).join(', ')}] }))`;
const PNOBODY = rows => `h(U.Card, { title: 'Alerts that reached nobody', description: '${LOSTTEXT}', flush: true }, h('ul', { className: 'jl' }, ${rows.map(([what, to, count, last, why, look]) => `h('li', null, h('div', { className: 'top' }, h('b', null, '${esc(what)}'), h('span', null, '${count} ${count === '1' ? 'alert' : 'alerts'}')), ${[why, `For ${to[0] === 'T' ? to[0].toLowerCase() + to.slice(1) : to} · latest ${last}`].map(text => LINE([text])).join(', ')}, h(U.Button, { variant: 'outline', style: { justifySelf: 'start', minHeight: 44 } }, 'Open ${esc(look)}'))`).join(', ')}))`;

// What these problems mean -----------------------------------------------------------------------------------------------------
const W = {
  signin: ['Email sign-in refused', 'The email server refuses the workspace’s sign-in, so no email goes out: sign-in codes, applicants’ and drivers’ codes, updates and reminders.', 'Make a new app password for the sending account in Google, put it in the API’s secret settings on Render, then restart the API service. Until then, staff who get their code by email can sign in with a recovery code.'],
  refused: ['The email server refused the message', 'It accepts the sign-in but not the email. Google does this when the account has sent too many emails in a day, or may not send from that address.', 'Look at the sending account in Google Admin. A daily limit ends by itself within 24 hours. If you’ve fixed it, use Try again on a message: an email that goes clears Failing.'],
  waiting: ['Waiting', 'The message should have gone within minutes. It isn’t lost: it goes by itself if it is still needed.', 'Look at its job under Background jobs. If it is Failing or Late, follow what this page says about that. If it says Working, wait an hour, then restart the API service on Render.'],
  nobot: ['Telegram isn’t set up', 'Messages to groups wait until it is. Alerts to people are skipped and aren’t sent later.', 'Set up the bot again. If a group shouldn’t get messages any more, unlink it in Admin › Telegram.'],
  sender: ['Staff sign-in codes have no sender', 'Email works, but staff who get their sign-in code by email can’t sign in without a recovery code.', 'Add the sender for staff codes (STAFF_EMAIL_FROM) in the API’s secret settings on Render, then restart the API service.'],
  off: ['Telegram wasn’t set up', 'The bot wasn’t set up when the alert was made, so it was skipped.', 'Open the page beside each alert and look for what came in that day.'],
  link: ['Not connected to Telegram', 'Nobody the alert is for has connected Telegram, and no group gets it.', 'Ask them to connect Telegram in Account security. Some alerts can go to a group instead: see Where each alert goes in Admin › Telegram.'],
};
const TWO = 'two', BTN = label => `h(U.Button, { size: 'sm', variant: 'outline', iconRight: 'arrow-down' }, '${label}')`;
const ALERT = (tone, title, text, button) => `h(U.Alert, { tone: '${tone}', title: '${esc(title)}'${button ? `, actions: ${button === TWO ? `h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: 'var(--space-2)' } }, ${BTN(SEEJOBS)}, ${BTN(SEELOST)})` : BTN(button)}` : ''} }, '${esc(text)}')`;
const SEEJOBS = 'See background jobs', SEELOST = 'See these alerts';
const HEALTH = (alert, messages, rows, words, extra) => K.HEALTH(alert, rows, words).replace(K.MESSAGES, () => [messages, ...(extra ? [extra] : [])].join(',\n  '));
const FINE = 'Every job that is on and set up is running on time. 2 jobs are turned off.';

const DOWNALERT = ALERT('warning', 'Failing: Sending email', '3 not delivered in the last 7 days.', SEEJOBS);
const DOWN = HEALTH(DOWNALERT, MSG(FAILED), [EMAILBAD, ...REST, ...QUIETS], [W.signin]);
const WAITALERT = ALERT('warning', 'Late: Staff alerts', '12 waiting over an hour.', SEEJOBS);
const WAIT = HEALTH(WAITALERT, MSG(WAITING), [STAFFLATE, EMAIL, ...REST.filter(row => row[0] !== 'Staff alerts'), ...QUIETS], [WORDS.late, W.waiting]);
const LOSTALERT = ALERT('info', '5 alerts reached nobody while Telegram wasn’t set up', `They were skipped in the last 7 days and aren’t sent later. ${FINE}`, SEELOST);
const ALLOK = [EMAIL, ...REST, ...QUIETS];
const REACHED = HEALTH(LOSTALERT, NONE, ALLOK, [W.off, W.link], NOBODY(LOST));
// Telegram's setting lost in a deploy, now: section 90's banner, with what was missed under it.
const GONE = ([name, every]) => [name, every, 'Dec 22, 4:31 PM', 'No longer set up', [['Worked until Dec 22, 4:31 PM'], ['The Telegram bot isn’t set up any more']]];
const GONEJOBS = [J.telegram, J.groups, J.ann].map(GONE), GONENAMES = [...GONEJOBS.map(row => row[0]), 'Staff alerts'];
const OFFALERT = ALERT('warning', 'No longer set up: Reading Telegram, Telegram group messages and 1 more job', '6 alerts reached nobody while Telegram wasn’t set up. 4 waiting over an hour.', TWO);
const OFFWORDS = [WORDS.setup, W.nobot, W.off];
const NOTSET = text => text.replace("{ label: 'Telegram bot', value: 'Set up' }", "{ label: 'Telegram bot', value: 'Not set up' }");
const OFFNOW = NOTSET(HEALTH(OFFALERT, MSG(GROUPWAIT), [...GONEJOBS, EMAIL, [...today(J.staff), [['Emails only: the Telegram bot isn’t set up']]], ...REST.filter(row => !GONENAMES.includes(row[0])), ...QUIETS], OFFWORDS, NOBODY(LOSTNOW)));
const EXCEPT = 'No undelivered messages in the last 7 days, except to accounts that are turned off.';
const OLD = [['Dec 22, 8:02 AM', 'IT setup waiting', 'Staff alerts · Telegram', 'An IT specialist', 'off', 'Account turned off', 'Not offered'], ['Nov 28, 3:15 PM', 'Removal due', 'Telegram groups · Telegram', 'IT’s group', 'fail', 'The bot was blocked or removed', 'Not offered']];
const GREEN = HEALTH(ALERT('success', 'Everything is working', `${EXCEPT} ${FINE}`), MSG(OLD, '', 'The last 30 days, newest first. Try again is offered once, within a week, for staff alerts and applicant updates; never for announcements, Safety reminders or groups.'), ALLOK, [['The bot was blocked or removed', 'Telegram refused the message: the bot is no longer in the group, or the person blocked it.', 'Add the bot back to the group and link it again in Admin › Telegram, or ask the person to unblock the bot and press Start.'], ['Account turned off', 'The account it was for is turned off, so nothing is sent to it.', 'Nothing, unless the account should be on.']]);

// Every state ------------------------------------------------------------------------------------------------------------------
const SECTION = (title, text, body) => `h('section', null, h('h2', null, '${esc(title)}'), h('p', { className: 'small muted', style: { margin: '0 0 var(--space-2)' } }, '${esc(text)}'), ${body})`;
const BARE = card => card.replace(/title: '[^']*', description: '[^']*', /, '');
const STATES = `h('div', { className: 'page' }, h('div', { className: 'states', style: { padding: 'var(--space-6)' } }, ${[
  SECTION('Sending email', 'One line in Background jobs. One mistyped address never changes it.', BARE(K.ROWSCARD([EMAIL, EMAILBAD,
    ['Sending email', EVERY, 'Dec 23, 2:14 PM', 'Failing', [['Couldn’t reach the service'], ['Last worked Dec 23, 1:04 PM']]],
    ['Sending email', EVERY, 'Dec 23, 2:14 PM', 'Failing', [['The email server refused the message'], ['Last worked Dec 23, 9:31 AM']]],
    ['Sending email', EVERY, 'Dec 23, 2:14 PM', 'Failing', [['Staff sign-in codes have no sender']]],
    ['Sending email', EVERY, 'Dec 23, 1:14 PM', 'Late', [['Should have finished by 1:44 PM']]],
    ['Sending email', EVERY, 'Dec 22, 6:04 PM', 'No longer set up', [['Worked until Dec 22, 6:04 PM'], ['Email isn’t set up any more']]],
    ['Sending email', EVERY, 'Not yet', 'Not set up', [['Email isn’t set up']]]]))),
  SECTION('Messages not delivered', 'Stuck, waiting, then the newest that failed.', BARE(MSG([
    ['Dec 23, 1:58 PM', 'Removal due', 'Telegram groups · Telegram', 'IT’s group', 'stuck', '', '—'], WAITING[0], GROUPWAIT[0], FAILED[0], FAILED[2],
    ['Dec 21, 4:12 PM', 'Approved', 'Applicant updates · Email', 'An applicant', 'fail', 'Email address refused', 'Tried again already'],
    ['Dec 20, 8:30 AM', 'IT setup waiting', 'Staff alerts · Telegram', 'An IT specialist', 'fail', 'Something went wrong (57014)', 'Try again']]))),
  SECTION('What the banner says', 'The first that fits.', `h('div', { className: 'stack' }, ${[DOWNALERT, WAITALERT, OFFALERT,
    ALERT('warning', '3 not delivered in the last 7 days · 1 stuck sending · 2 waiting over an hour', 'Message text isn’t kept, so only what each was, who it was for and why it failed are shown.'),
    ALERT('info', NOBOT, `6 alerts reached nobody while Telegram wasn’t set up. Every job that is on and set up is running on time. 2 jobs are turned off and 3 aren’t set up.`, SEELOST), LOSTALERT,
    ALERT('success', 'Everything is working', `No undelivered messages in the last 7 days. ${FINE}`)].join(', ')})`),
  SECTION('Email in Set up', 'Staff sign-in codes have their own sender.', `h(U.Card, null, h(U.DescriptionList, { layout: 'rows', items: [{ label: 'Email', value: 'Set up' }, { label: 'Email', value: 'Set up, but not for staff sign-in codes' }, { label: 'Email', value: 'Not set up' }] }))`)].join(', ')}))`;

// Try again --------------------------------------------------------------------------------------------------------------------
const DIALOG = (title, first, why, box) => `h('section', null, h('h2', null, '${esc(title)}'), h('div', { className: 'dlgbg' }, h(U.Dialog, { title: 'Try this message again?', description: '${esc(`${first}It is put back to send, with its usual 5 tries. Before it goes, the workspace checks that it is still needed and who gets it. You can do this once.`)}', actions: h(U.Button, null, 'Try again') },
  h(U.DescriptionList, { layout: 'rows', items: [{ label: 'What', value: 'Changes requested' }, { label: 'To', value: 'An applicant' }, { label: 'Why it failed', value: '${esc(why)}' }] })${box ? `,
  h(U.Alert, { tone: '${box[0]}', title: '${esc(box[1])}' }, '${esc(box[2])}')` : ''})))`;
const RETRY = `h('div', { className: 'page' }, h('div', { className: 'states', style: { padding: 'var(--space-6)' } }, ${[
  DIALOG('Email is still failing', 'Email is still failing, so it would fail again. ', 'Email sign-in refused', ['warning', 'Fix this first', `${W.signin[2].split('. Until')[0]}.`]),
  DIALOG('The email server refused the message', 'If you’ve fixed it, try again: an email that goes clears Failing. ', W.refused[0], ['info', 'Not fixed yet?', 'Look at the sending account in Google Admin first. A daily limit ends by itself within 24 hours.']),
  DIALOG('Email works again', '', 'Email sign-in refused')].join(', ')}))`;

// Needs you --------------------------------------------------------------------------------------------------------------------
const JOBROW = (title, detail) => ['d', 'server-off', title, detail, 'Open System health'];
const SENDROW = title => ['w', 'send', title, 'Messages the workspace sends by itself', 'Open System health'];
const FIRST = 'Background jobs first, then overdue, due today, blocked, messages that didn’t go and security.';
const NEEDS = `h('div', { className: 'page' }, h('div', { className: 'states', style: { padding: 'var(--space-6)' } }, ${[
  SECTION('Email stopped', 'After 30 minutes without working.', K.CARD([JOBROW('Failing: Sending email', 'Email sign-in refused · last worked 1:04 PM'), ...K.REST, SENDROW('Applicant updates: 1 not delivered in the last 7 days')], FIRST)),
  SECTION('Staff alerts stopped', 'One cause, one row: the 12 that wait are on System health.', K.CARD([JOBROW('Late: Staff alerts', 'Last finished 12:46 PM · should have finished by 1:01 PM'), K.REST[0]], FIRST)),
  SECTION('Messages wait, and no job needs a look', 'Alerts that reached nobody have no row here.', K.CARD([K.REST[0], SENDROW('Telegram groups: 2 not delivered in the last 7 days, 1 stuck sending, 4 waiting over an hour')], 'Overdue first, then due today, blocked, messages that didn’t go and security.'))].join(', ')}))`;

// Phone ------------------------------------------------------------------------------------------------------------------------
const PHONE = (alert, messages, jobs, words, extra) => K.PHONEPAGE(alert, jobs, words).replace(K.MESSAGES, () => [messages, ...(extra ? [extra] : [])].join(', '));
const PDOWN = PHONE(DOWNALERT, PMSG(FAILED), K.PJOBS([EMAILBAD], 'Show 19 other jobs'), [W.signin]);
const PWAIT = PHONE(WAITALERT, PMSG(WAITING), K.PJOBS([STAFFLATE], 'Show 19 other jobs'), [WORDS.late, W.waiting]);
const PLOST = PHONE(LOSTALERT, NONE, K.PJOBS([], 'Show all 20 jobs'), [W.off, W.link], PNOBODY(LOST));
const POFF = NOTSET(PHONE(OFFALERT, PMSG(GROUPWAIT), K.PJOBS(GONEJOBS, 'Show 17 other jobs'), OFFWORDS, PNOBODY(LOSTNOW)));

module.exports = [
  page('HealthEmailDownScreen', 1440, 1400, 'Email stopped: Sending email is a job like the others, so the banner names it and says what to do', DOWN),
  page('HealthWaitingScreen', 1440, 1400, 'Staff alerts stopped: what waits over an hour is one line for each kind, and goes by itself', WAIT),
  page('HealthTelegramOffScreen', 1440, 1600, 'Telegram’s setting was lost: its jobs in the banner, what waits, and what reached nobody', OFFNOW),
  page('HealthReachedNobodyScreen', 1440, 1400, 'Alerts nobody could get: blue, in their own card, because they aren’t sent later', REACHED),
  page('HealthOldFailuresScreen', 1440, 1400, 'Failures older than 7 days, or to an account that is turned off, stay in the list and don’t change the banner', GREEN),
  page('HealthMessageStatesScreen', 1100, 2600, 'Every state: Sending email, the messages, the banner and Set up', STATES),
  page('HealthTryAgainScreen', 1100, 1650, 'Try again, three ways: still failing, refused, and working again', RETRY),
  page('HealthMessagesNeedsYouScreen', 900, 1300, 'Needs you: the job’s row on top, the messages’ row below the work', NEEDS),
  page('HealthEmailDownPhoneScreen', 390, 2200, 'Email stopped, on a phone', PDOWN),
  page('HealthWaitingPhoneScreen', 390, 2300, 'Waiting alerts on a phone', PWAIT),
  page('HealthTelegramOffPhoneScreen', 390, 3000, 'Telegram’s setting was lost, on a phone', POFF),
  page('HealthReachedNobodyPhoneScreen', 390, 1900, 'Alerts that reached nobody, on a phone', PLOST),
];
