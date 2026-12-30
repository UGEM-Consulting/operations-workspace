import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { banner, canPlan, finishedAt, isTurnedOff, type Job, jobEvery, JOBS_ROW, jobsTitle, lookAt, type Lost, lostFor, lostWhy, needsYouJobs, needsYouText, notRetried, placeJobsRow, problems, retryAdvice, rowsToPlan, sortJobs, splitJobs, splitMessages, stateLines, stateOf, stateWords, undeliveredRows, undeliveredTotal, whyFailed, whyWords } from './job-view.ts';
import { FAILURE_HELP, JOB, JOB_HELP, KIND, LOOK_AT, LOST_HELP, MESSAGE_HELP, MISSING, PAGE_OF, REASON, SAME_PROBLEM, STATE, TELL_DRIVERS, WHY } from './words.ts';

// Section 90 slice 1: the words, order and limits of System health's jobs.
const T = '2026-12-22T15:00:00.000Z', EARLIER = '2026-12-22T11:00:00.000Z';
const job = (name: string, over: Partial<Job> = {}): Job => ({ job: name, lastRunAt: T, lastOkAt: T, lastFailedAt: null, failureCode: null, state: 'WORKING', needsLook: false, lastFinishedAt: T, off: null, reason: null, dueAt: null, restartedAt: null, ...over });
const failing = (name: string, over: Partial<Job> = {}) => job(name, { state: 'FAILING', needsLook: true, lastOkAt: EARLIER, lastFailedAt: T, failureCode: 'NETWORK', ...over });
const late = (name: string, over: Partial<Job> = {}) => job(name, { state: 'LATE', needsLook: true, dueAt: T, ...over });
const old = (name: string, over: Partial<Job> = {}): Job => ({ job: name, lastRunAt: T, lastOkAt: T, lastFailedAt: null, failureCode: null, ...over });
const both = { telegram: true, email: true };
const page = (jobs: Job[], counts = { failed: 0, stuck: 0 }, telegram = true) => banner({ jobs, counts, setup: { telegram, email: true } } as Parameters<typeof banner>[0]);
const api = (file: string) => readFileSync(new URL(`../../../../api/src/modules/health/${file}`, import.meta.url), 'utf8');
const listed = (source: string, name: string) => [...new RegExp(`export const ${name}\\b[^=]*= \\[([^\\]]*)\\]`).exec(source)![1].matchAll(/'([A-Z_]+)'/g)].map(match => match[1]);

describe('System health’s jobs (section 90)', () => {
  it('has words for every job, state and reason the API can send', () => {
    const states = api('job-states.ts'), jobs = listed(api('job-runs.ts'), 'JOBS'), reasons = listed(states, 'JOB_REASONS');
    assert.equal(jobs.length, 19);
    for (const name of [...jobs, 'RC_READ']) assert.ok(JOB[name], `name of ${name}`);
    for (const state of listed(states, 'JOB_STATES')) assert.ok(STATE[state], `words for ${state}`);
    assert.equal(reasons.length, 8);
    for (const reason of reasons) assert.ok(reason === 'KEY_REFUSED' ? REASON[reason] : JOB_HELP[reason], `help for ${reason}`);
    for (const off of listed(states, 'OFF_IN')) assert.ok(stateLines(job('GOOGLE_READ', { state: 'OFF', off }), both)[0]?.text, `where ${off} is`);
    // Every job that needs a setting says which one it is missing.
    const needing = [...api('job-runs.ts').matchAll(/^\s*([A-Z_]+): \{[^}]*needs: '/gm)].map(match => match[1]);
    assert.equal(needing.length, 13);
    for (const name of needing) assert.ok(MISSING[name], `what ${name} needs`);
  });
  it('explains a late nightly copy by itself, not with advice for the API’s own jobs (section 97)', () => {
    const late = (name: string) => job(name, { state: 'LATE', needsLook: true });
    const keys = problems({ jobs: [late('DATABASE_COPY'), late('LEAVING')], messages: [], setup: both } as never).map(problem => problem.key);
    assert.deepEqual(keys.sort(), ['LATE', 'LATE_COPY']);
    // The API's restart explains the API's own late jobs, never this one.
    const lines = (name: string) => stateLines(job(name, { state: 'LATE', dueAt: T, restartedAt: T }), both).map(line => line.text);
    assert.deepEqual([lines('LEAVING'), lines('DATABASE_COPY')], [['Should have finished by', 'Server restarted'], ['Should have finished by']]);
    // Every way the job can fail has its words.
    for (const code of ['DB_COPY_FAILED', 'DB_COPY_EMPTY', 'DB_COPY_UNLOCKED', 'DB_COPY_REFUSED']) assert.ok(WHY[code] && FAILURE_HELP[code], code);
  });
  it('shows a state it doesn’t know in grey, as recorded', () => {
    assert.deepEqual(stateWords('PAUSED_BY_VENDOR'), { label: 'Paused by vendor', tone: 'neutral' });
  });
  it('keeps the earlier rule for an API that sends no state', () => {
    assert.deepEqual([old('LEAVING'), old('LEAVING', { lastFailedAt: '2026-12-22T16:00:00.000Z' }), old('LEAVING', { lastOkAt: null }), old('LEAVING', { lastRunAt: null, lastOkAt: null })].map(stateOf), ['WORKING', 'FAILING', 'NOTHING_YET', 'NOT_RECORDED']);
    assert.equal(finishedAt(old('LEAVING')), T);
    assert.deepEqual(page([old('LEAVING')]), { tone: 'success', jobs: false, lost: false, title: 'Everything is working', text: 'No undelivered messages in the last 30 days. Every background job’s last run worked.' });
  });
  it('lists failing, lost and late jobs first, then the rest, then what is off or not set up', () => {
    const list = [job('TELEGRAM_READ', { state: 'OFF' }), job('LEAVING'), late('SAFETY_REMINDERS'), job('GOOGLE_TRANSFERS', { state: 'NOT_SET_UP' }), job('CLAIM_VIDEOS', { state: 'LOST_SETUP', needsLook: true }), failing('GOOGLE_READ'), job('RETENTION', { state: 'NOTHING_YET' })];
    assert.deepEqual(sortJobs(list).map(item => item.job), ['GOOGLE_READ', 'CLAIM_VIDEOS', 'SAFETY_REMINDERS', 'LEAVING', 'RETENTION', 'TELEGRAM_READ', 'GOOGLE_TRANSFERS']);
  });
  it('shows at most 10 jobs that need a look, and says when hidden ones do too', () => {
    const many = (count: number, make: (name: string) => Job) => Array.from({ length: count }, (_, index) => make(`JOB_${index}`));
    const split = (jobs: Job[]) => { const { first, rest, more } = splitJobs(jobs); return [first.length, rest.length, more]; };
    assert.deepEqual(split([failing('A'), late('B'), ...many(16, name => job(name))]), [2, 16, 'Show 16 other jobs']);
    assert.deepEqual(split([failing('A'), job('B')]), [1, 1, 'Show 1 other job']);
    assert.deepEqual(split([...many(15, name => failing(name)), ...many(4, name => job(name))]), [10, 9, 'Show 9 more jobs, 5 need a look']);
    assert.deepEqual(split(many(11, name => failing(name))), [10, 1, 'Show 1 more job, 1 needs a look']);
    assert.deepEqual(split(many(18, name => job(name))), [0, 18, 'Show all 18 jobs']);
  });
  it('names two jobs in the banner, then counts the rest', () => {
    assert.equal(jobsTitle([failing('GOOGLE_READ')]), `Failing: ${JOB.GOOGLE_READ.label}`);
    assert.equal(jobsTitle([late('SAFETY_REMINDERS'), failing('GOOGLE_READ', { mcName: 'Bluebird Logistics' })]), `Failing: ${JOB.GOOGLE_READ.label}: Bluebird Logistics · Late: ${JOB.SAFETY_REMINDERS.label}`);
    assert.equal(jobsTitle([late('SAFETY_REMINDERS'), late('LEAVING')]), `Late: ${JOB.SAFETY_REMINDERS.label}, ${JOB.LEAVING.label}`);
    assert.equal(jobsTitle(['A', 'B', 'C'].map(name => late(name))), 'Late: A, B and 1 more job');
    assert.equal(jobsTitle(Array.from({ length: 15 }, (_, index) => late(`J${index}`))), 'Late: J0, J1 and 13 more jobs');
  });
  it('writes the banner’s three states', () => {
    assert.deepEqual(page([failing('LEAVING')], { failed: 127, stuck: 3 }), { tone: 'warning', jobs: true, lost: false, title: `Failing: ${JOB.LEAVING.label}`, text: '127 not delivered in the last 30 days, 3 stuck sending.' });
    assert.equal(page([late('LEAVING')], undefined, false).text, 'Telegram alerts are being skipped.');
    assert.equal(page([job('LEAVING')], { failed: 1, stuck: 2 }).title, '1 not delivered in the last 30 days · 2 stuck sending');
    assert.equal(page([job('LEAVING'), job('GOOGLE_TRANSFERS', { state: 'NOT_SET_UP' }), job('TELEGRAM_READ', { state: 'OFF' })]).text, 'No undelivered messages in the last 30 days. Every job that is on and set up is running on time. 1 job is turned off and 1 isn’t set up.');
    assert.deepEqual([page([job('LEAVING')], undefined, false).tone, page([job('LEAVING')], undefined, false).title], ['info', 'Telegram isn’t set up']);
  });
  it('writes the lines under a state, with links to where it is changed', () => {
    assert.deepEqual(stateLines(job('GOOGLE_READ', { state: 'OFF', off: 'GOOGLE_CHECKS', connectionId: 'c1' }), both), [{ text: 'Checks turned off in', link: { label: 'Settings › Google Workspace', href: '/settings/google/c1' } }]);
    assert.deepEqual(stateLines(failing('RETENTION', { reason: 'DIDNT_FINISH', mondayOn: '2026-12-21', runsAgainOn: '2026-12-28' }), both), [{ text: 'Didn’t finish on Monday, Dec 21' }, { text: 'Runs again Monday, Dec 28' }]);
    assert.deepEqual(stateLines(late('LEAVING', { restartedAt: EARLIER }), both), [{ text: 'Should have finished by', iso: T }, { text: 'Server restarted', iso: EARLIER }]);
    assert.deepEqual(stateLines(job('STAFF_ALERTS'), { telegram: false, email: true }), [{ text: 'Emails only: the Telegram bot isn’t set up' }]);
    assert.deepEqual(stateLines(job('STAFF_ALERTS'), both), []);
    // An MC's line for the emergency administrator, who can't open its connection: named, never the main company's page.
    assert.deepEqual(stateLines(failing('GOOGLE_READ', { mcName: 'Bluebird Logistics', reason: 'KEY_NOT_TESTED', lastOkAt: null }), both), [{ text: 'The new key hasn’t been tested. Test it in Settings › Google Workspace' }]);
    const missing = (name: string, state: string) => stateLines(job(name, { state }), both).map(line => line.text);
    assert.deepEqual(missing('SAFETY_REMINDERS', 'NOT_SET_UP'), ['Neither email nor the Telegram bot is set up']);
    assert.deepEqual(missing('SAFETY_REMINDERS', 'LOST_SETUP'), ['Worked until', 'Neither email nor the Telegram bot is set up any more']);
    assert.deepEqual(missing('CLAIM_VIDEOS', 'LOST_SETUP'), ['Worked until', 'File storage isn’t set up any more']);
  });
  it('writes Needs you’s one row for one job, in each state', () => {
    const row = (one: Job) => { const { urgent, title, detail } = needsYouJobs([one])!; return [urgent, title, ...detail.map(line => [line.text, line.iso].filter(Boolean).join(' @'))]; };
    assert.equal(needsYouJobs([]), null);
    assert.deepEqual(row(late('SAFETY_REMINDERS', { lastFinishedAt: EARLIER })), [true, 'Late: Safety reminders', `Last finished @${EARLIER}`, `should have finished by @${T}`]);
    assert.deepEqual(row(late('SAFETY_REMINDERS', { lastFinishedAt: null, lastOkAt: null, lastRunAt: null })), [true, 'Late: Safety reminders', 'Hasn’t finished a run yet', `should have finished by @${T}`]);
    assert.deepEqual(row(failing('GOOGLE_READ', { failureCode: 'TOKEN_HTTP_400' })), [true, 'Failing: Reading Google Workspace', 'Google refused the key', `last worked @${EARLIER}`]);
    assert.deepEqual(row(failing('GOOGLE_READ', { mcName: 'Lakeside', reason: 'KEY_REFUSED', failureCode: null, lastOkAt: null })), [true, 'Failing: Reading Google Workspace: Lakeside', 'Google refused the key']);
    assert.deepEqual(row(job('TELEGRAM_READ', { state: 'LOST_SETUP', needsLook: true })), [true, 'No longer set up: Reading Telegram', 'The Telegram bot isn’t set up any more', `last worked @${T}`]);
    // An MC's RingCentral opens its own page; the emergency administrator, whose connections answer 404, gets words only.
    const ringcentral = (over: Partial<Job>) => stateLines(failing('RC_READ', { mcName: 'Lakeside', reason: 'RC_REFUSED', failureCode: null, ...over }), both)[0];
    assert.equal(ringcentral({ connectionId: 'c1' }).link?.href, '/settings/ringcentral/c1'); assert.equal(ringcentral({}).link, undefined);
    // Every reason the API can send has its own words, and a code without words is never shown as a code.
    const why = (over: Partial<Job>) => row(failing('RC_READ', over))[2];
    assert.deepEqual(Object.fromEntries(listed(api('job-states.ts'), 'JOB_REASONS').map(reason => [reason, why({ reason, failureCode: null })])), { KEY_REFUSED: 'Google refused the key', KEY_UNREADABLE: 'The key can’t be opened',
      KEY_NOT_TESTED: 'The new key hasn’t been tested', RC_REFUSED: 'RingCentral refused the sign-in', RC_UNREADABLE: 'The RingCentral credentials can’t be opened', RC_NOT_TESTED: 'The RingCentral credentials haven’t passed a test', DIDNT_FINISH: 'Didn’t finish on Monday', NO_STAFF_SENDER: 'Staff sign-in codes have no sender' });
    assert.deepEqual(['RC_403', 'RC_TOKEN_5XX', '57014', null].map(failureCode => why({ failureCode })), ['Not allowed by RingCentral', 'RingCentral had an error', 'Something went wrong', 'Something went wrong']);
    // Keeping records alone waits for Monday; with another job the row is urgent.
    const keeping = failing('RETENTION', { reason: 'DIDNT_FINISH', failureCode: null, mondayOn: '2026-12-21', runsAgainOn: '2026-12-28' });
    assert.deepEqual(row(keeping), [false, 'Failing: Keeping records', 'Didn’t finish on Monday, Dec 21', 'runs again Monday, Dec 28']);
    assert.equal(needsYouJobs([keeping, late('LEAVING')])!.urgent, true);
    assert.equal(needsYouJobs([late('RETENTION')])!.urgent, false);
  });
  it('says what stopped email, how often it is checked, and what to do (section 93)', () => {
    const email = (over: Partial<Job> = {}) => failing('SENDING_EMAIL', over), HOURLY = 'Checked every hour while the sign-in is refused';
    // Every code the API can record for an email, read from its own list, has words and advice.
    const source = readFileSync(new URL('../../../../api/src/modules/email/failures.ts', import.meta.url), 'utf8');
    const safe = [.../SAFE_FAILURE_CODES[^=]*= new Set[^(]*\(\[([^\]]*)\]/.exec(source)![1].matchAll(/'([A-Z_]+)'/g)].map(match => match[1]);
    assert.equal(safe.length, 7);
    for (const code of [...safe, 'EENVELOPE', 'EMAIL_REFUSED', 'EMESSAGE', 'SEND_FAILED']) {
      assert.ok(source.includes(code), code);
      assert.ok(WHY[code], `words for ${code}`); assert.ok(FAILURE_HELP[SAME_PROBLEM[code] ?? code], `advice for ${code}`);
    }
    assert.deepEqual([job('SENDING_EMAIL', { failureCode: 'EAUTH' }), email({ failureCode: 'EAUTH' }), email({ failureCode: 'EMAIL_REFUSED' }), email({ failureCode: 'EAUTH', reason: 'NO_STAFF_SENDER' }), failing('LEAVING', { failureCode: 'EAUTH' })].map(jobEvery),
      ['Checked every 10 minutes', HOURLY, 'Checked every 10 minutes', 'Checked every 10 minutes', JOB.LEAVING.every]);
    assert.deepEqual(['EAUTH', 'EMAIL_REFUSED', 'ETIMEDOUT'].map(failureCode => stateLines(email({ failureCode }), both)[0].text), ['Email sign-in refused', 'The email server refused the message', 'Couldn’t reach the service']);
    // Staff codes with no sender: a setting, not a run, so nothing about when it last worked, here or in Needs you.
    const sender = email({ reason: 'NO_STAFF_SENDER', failureCode: null });
    assert.deepEqual([stateLines(sender, both), needsYouJobs([sender])!.detail], [[{ text: 'Staff sign-in codes have no sender' }], [{ text: 'Staff sign-in codes have no sender' }]]);
    assert.deepEqual(stateLines(job('SENDING_EMAIL', { state: 'NOT_SET_UP' }), both), [{ text: 'Email isn’t set up' }]);
    // One problem under two names is explained once.
    const messages = ['EMESSAGE', 'ECONNECTION'].map(failureCode => ({ failureCode, status: 'FAILED' })) as never[];
    assert.deepEqual(problems({ jobs: [email({ failureCode: 'EMAIL_REFUSED' }), failing('LEAVING')], messages, setup: both }).map(item => [item.key, item.title]), [['EMAIL_REFUSED', 'The email server refused the message'], ['NETWORK', 'Couldn’t reach the service']]);
  });
  it('counts several jobs in Needs you’s row, then names two', () => {
    const text = (jobs: Job[]) => { const { title, detail } = needsYouJobs(jobs)!; return [title, detail.map(line => line.text).join()]; };
    assert.deepEqual(text([late('SAFETY_REMINDERS'), failing('GOOGLE_READ')]), ['2 background jobs need a look', 'Failing: Reading Google Workspace · Late: Safety reminders']);
    assert.deepEqual(text([late('TELEGRAM_READ'), late('STAFF_ALERTS'), late('LEAVING'), late('RETENTION'), late('CLAIM_VIDEOS')]), ['5 background jobs need a look', 'Late: Reading Telegram, Staff alerts and 3 more jobs']);
  });
  it('puts Needs you’s row for jobs first, or Keeping records alone after the work and before the messages', () => {
    const rows = ['overdue', 'blocked', 'out-STAFF', 'mfa'].map(key => ({ key })), jobs = { key: JOBS_ROW }, keys = (list: { key: string }[]) => list.map(row => row.key).join();
    assert.equal(keys(placeJobsRow(rows, jobs, true, 2)), 'jobs,overdue,blocked,out-STAFF,mfa');
    assert.equal(keys(placeJobsRow(rows, jobs, false, 2)), 'overdue,blocked,jobs,out-STAFF,mfa');
    assert.equal(keys(placeJobsRow(rows, null, true, 2)), 'overdue,blocked,out-STAFF,mfa');
    assert.equal(keys(rowsToPlan(placeJobsRow(rows, jobs, true, 2))), 'overdue,blocked,out-STAFF,mfa');
    assert.deepEqual(rowsToPlan([jobs]), []);
    // Rows Claude never gets give nothing to plan by themselves.
    assert.equal(canPlan([jobs, { key: 'mfa' }, { key: 'google-left' }, { key: 'rc-left' }, { key: 'by-hand' }, { key: 'passwords-lee' }]), false);
    assert.equal(canPlan([{ key: 'passwords-lee' }, { key: 'lock-casey' }]), true);
    assert.match(needsYouText([jobs, ...rows]), /^Background jobs first, then overdue, accounts still on for people who left, due today,/);
    assert.match(needsYouText([...rows, jobs]), /^Overdue first, then accounts still on for people who left, due today, blocked, accounts to check by hand,/);
    assert.equal(needsYouText([]), 'Nothing overdue, due today or blocked.');
    assert.equal(needsYouText([jobs]), 'Nothing overdue, due today or blocked, but a background job needs a look.');
    assert.equal(needsYouText([jobs], 2), 'Nothing overdue, due today or blocked, but background jobs need a look.');
    // IT's list couldn't be read: nothing is claimed about it.
    assert.equal(needsYouText([jobs], 1, false), 'A background job needs a look. The rest of this list couldn’t be loaded.');
    assert.equal(needsYouText([jobs], 3, false), 'Background jobs need a look. The rest of this list couldn’t be loaded.');
  });
  it('counts the last 7 days in the banner, and what waits (section 93)', () => {
    const none = { failed: 0, turnedOff: 0, stuck: 0, waiting: 0 }, FINE = 'Every job that is on and set up is running on time.';
    // The list's 30 days hold more: they never change the banner.
    const says = (jobs: Job[], recent: Partial<typeof none>, telegram = true) => { const { tone, title, text } = page(jobs, { failed: 9, stuck: 0, recent: { ...none, ...recent } } as never, telegram); return [tone, title, text]; };
    assert.deepEqual(says([job('LEAVING')], {}), ['success', 'Everything is working', `No undelivered messages in the last 7 days. ${FINE}`]);
    assert.deepEqual(says([job('LEAVING')], { turnedOff: 2 }), ['success', 'Everything is working', `No undelivered messages in the last 7 days, except to accounts that are turned off. ${FINE}`]);
    assert.equal(says([job('LEAVING')], { failed: 3, stuck: 1, waiting: 2 })[1], '3 not delivered in the last 7 days · 1 stuck sending · 2 waiting over an hour');
    assert.deepEqual(says([job('LEAVING')], { waiting: 2 }).slice(0, 2), ['warning', '2 waiting over an hour']);
    assert.deepEqual(says([late('STAFF_ALERTS')], { waiting: 12 }), ['warning', 'Late: Staff alerts', '12 waiting over an hour.']);
    assert.equal(says([late('STAFF_ALERTS')], { failed: 3, stuck: 1, waiting: 4 })[2], '3 not delivered in the last 7 days, 1 stuck sending, 4 waiting over an hour.');
    assert.equal(says([late('STAFF_ALERTS')], {})[2], 'No undelivered messages in the last 7 days.');
    assert.deepEqual(says([job('LEAVING')], {}, false).slice(0, 2), ['info', 'Telegram isn’t set up']);
    // Telegram missing never hides what waits, and only turned-off accounts add nothing to a late job.
    assert.deepEqual(says([job('LEAVING')], { waiting: 4 }, false).slice(0, 2), ['warning', '4 waiting over an hour']);
    assert.deepEqual(says([late('STAFF_ALERTS')], { waiting: 4 }, false), ['warning', 'Late: Staff alerts', 'Telegram alerts are being skipped. 4 waiting over an hour.']);
    assert.deepEqual(says([late('STAFF_ALERTS')], { turnedOff: 2 }), ['warning', 'Late: Staff alerts', 'No undelivered messages in the last 7 days, except to accounts that are turned off.']);
  });
  it('says in the banner which alerts reached nobody, only for a missing Telegram or email (section 93 slice 4)', () => {
    const line = (reasons: string[], count: number, kind = 'IT_REMOVAL_WAITING'): Lost => ({ kind, to: ['IT_SPECIALIST'], reasons, count, latest: T }), FINE = 'Every job that is on and set up is running on time.';
    const says = (jobs: Job[], reachedNobody: Lost[] | undefined, recent = {}, telegram = true) => banner({ jobs, reachedNobody, counts: { failed: 0, stuck: 0, recent: { failed: 0, turnedOff: 0, stuck: 0, waiting: 0, ...recent } }, setup: { telegram, email: true } } as never);
    const bot = [line(['NO_BOT'], 3), line(['NO_BOT'], 2, 'REVIEW_WAITING'), line(['NOT_CONNECTED'], 9)], five = '5 alerts reached nobody while Telegram wasn’t set up';
    assert.deepEqual(says([job('LEAVING')], bot), { tone: 'info', jobs: false, lost: true, title: five, text: `They were skipped in the last 7 days and aren’t sent later. ${FINE}` });
    assert.deepEqual(says([job('LEAVING')], bot, {}, false), { tone: 'info', jobs: false, lost: true, title: 'Telegram isn’t set up', text: `${five}. ${FINE}` });
    assert.deepEqual(says([failing('TELEGRAM_READ')], bot, { failed: 3, waiting: 4 }), { tone: 'warning', jobs: true, lost: true, title: 'Failing: Reading Telegram', text: `${five}. 3 not delivered in the last 7 days, 4 waiting over an hour.` });
    assert.deepEqual([says([failing('TELEGRAM_READ')], bot).text, says([job('LEAVING')], bot, { failed: 1 }).tone, says([job('LEAVING')], bot, { failed: 1 }).lost], [`${five}.`, 'warning', true]);
    // One alert, and email.
    assert.deepEqual([says([job('LEAVING')], [line(['NO_BOT'], 1)])].map(({ title, text }) => [title, text]), [['1 alert reached nobody while Telegram wasn’t set up', `It was skipped in the last 7 days and isn’t sent later. ${FINE}`]]);
    assert.equal(says([job('LEAVING')], [line(['NO_EMAIL'], 2)]).title, '2 alerts reached nobody while email wasn’t set up');
    assert.equal(says([job('LEAVING')], [line(['NO_EMAIL'], 2), line(['NO_BOT', 'NOT_CONNECTED'], 1)]).title, '3 alerts reached nobody while Telegram or email wasn’t set up');
    // Someone who never connects, or an unlinked group, never changes the banner; neither does an older API.
    for (const lines of [[line(['NOT_CONNECTED'], 9), line(['NO_ADDRESS'], 1), line(['UNLINKED'], 1)], [], undefined]) assert.deepEqual([says([job('LEAVING')], lines).tone, says([job('LEAVING')], lines).lost], ['success', false]);
    assert.match(says([job('LEAVING')], [], {}, false).text, /^Telegram alerts are being skipped\./);
  });
  it('says who an alert that reached nobody was for, why, and where to look (section 93 slice 4)', () => {
    assert.deepEqual([lostFor({ to: ['IT_SPECIALIST'], count: 3 }), lostFor({ to: ['IT_SPECIALIST'], count: 1 }), lostFor({ to: ['INSURANCE_CLAIMS_MANAGER'], count: 2 }), lostFor({ to: ['GROUP_IT', 'IT_SPECIALIST', 'SYSTEM_ADMIN'], count: 1 }), lostFor({ to: ['NEW_ROLE'], count: 1 }), lostFor({ to: ['GROUP_SAFETY', 'SAFETY_STAFF'], count: 1 })],
      ['IT specialists', 'An IT specialist', 'The claims manager', 'IT’s group, IT specialists and administrators', 'Recorded recipients', 'Safety’s group and Safety Managers']);
    assert.equal(lostWhy({ reasons: ['UNLINKED', 'NOT_CONNECTED', 'NO_EMAIL'] }), 'Email wasn’t set up · Not connected to Telegram · The group isn’t linked any more');
    assert.equal(lookAt({ kind: 'SOMETHING_NEW' }), null);
    // Every kind the API can list has its name and its page, and every reason its words.
    const source4 = (file: string) => readFileSync(new URL(`../../../../api/src/modules/${file}`, import.meta.url), 'utf8'), quoted = (text: string) => [...text.replace(/\/\/.*/g, '').matchAll(/'([A-Z_]+)'/g)].map(match => match[1]);
    const joining = ['IT_HELP_POSSIBLE', 'IT_HELP_PASSWORD'], kinds = [...quoted(/NOTIFICATION_KINDS = \[([^\]]*)\]/.exec(source4('updates/updates.entity.ts'))![1]), ...quoted(/ONBOARDING_KINDS = \[([^\]]*)\]/.exec(source4('updates/groups.ts'))![1]),
      ...[...source4('updates/groups.ts').matchAll(/kinds: \[([^\]]*)\]/g)].flatMap(match => quoted(match[1])), 'CHANGES_REQUESTED', 'APPROVED', 'REJECTED', 'SAFETY_DAILY', 'DRIVER_REMINDER', 'INSURANCE_EXPIRING_COI'].filter(kind => !joining.includes(kind));
    assert.ok(kinds.length > 40, `${kinds.length} kinds`);
    assert.deepEqual([...new Set(kinds)].filter(kind => !Object.hasOwn(KIND, kind) || !Object.hasOwn(PAGE_OF, kind)), []);
    // Every kind of Telegram group has its name too.
    const purposes = quoted(/GROUP_PURPOSES = \[([^\]]*)\]/.exec(source4('updates/groups.ts'))![1]);
    assert.ok(purposes.length > 5, `${purposes.length} purposes`);
    assert.deepEqual(purposes.filter(purpose => lostFor({ to: [`GROUP_${purpose}`], count: 1 }) === 'Recorded recipients'), []);
    // The list opened has the record: its page's usual list leaves out what is decided, scheduled or gone.
    const page = (kind: string) => lookAt({ kind })?.href;
    assert.deepEqual(['REVIEW_WAITING', 'APPROVED', 'ONB_APPROVED', 'SETUP_COMPLETE', 'REJECTED', 'CHANGES_REQUESTED'].map(page), ['', '?status=APPROVED', '?status=APPROVED', '?status=APPROVED', '?status=REJECTED', '?status=CHANGES_REQUESTED'].map(query => `/onboarding/applications${query}`));
    assert.deepEqual(['IT_REMOVAL_WAITING', 'IT_REMOVAL_SCHEDULED', 'ONB_LEAVING', 'ONB_LAST_DAY', 'ONB_REMOVED', 'INSURANCE_EXPIRING', 'INSURANCE_EXPIRING_COI'].map(page),
      ['/it/tasks?view=removal', '/it/tasks?view=scheduled', ...Array(3).fill('/dispatch/dispatchers?status=ALL'), '/insurance/policies', '/insurance/company-documents']);
    // Each is called what the menu calls it.
    const menu = readFileSync(new URL('../../demo/access.ts', import.meta.url), 'utf8');
    for (const { label, href } of Object.values(LOOK_AT)) assert.match(menu, new RegExp(`href: '${href.split('?')[0]}', label: '${label}'`), label);
    assert.deepEqual(listed(api('reached-nobody.ts'), 'LOST_REASONS').sort(), Object.keys(LOST_HELP).sort());
    const help = (reachedNobody: Lost[], failureCode?: string) => problems({ jobs: [], messages: failureCode ? [{ failureCode, status: 'FAILED' } as never] : [], reachedNobody, setup: both });
    const line = (reasons: string[], to: string[]): Lost => ({ kind: 'APPROVED', to, reasons, count: 1, latest: T });
    assert.deepEqual(help([line(['NOT_CONNECTED'], ['IT_SPECIALIST']), line(['NO_BOT'], ['IT_SPECIALIST'])]).map(item => item.title), ['Telegram wasn’t set up', 'Not connected to Telegram']);
    assert.match(help([line(['NO_EMAIL'], ['APPLICANT'])])[0].todo, /weren’t told about their application or setup, so contact them\.$/); assert.doesNotMatch(help([line(['NO_BOT'], ['IT_SPECIALIST'])])[0].todo, /pplicants/);
    // An applicant can't connect Telegram in Account security: only staff are told to.
    assert.doesNotMatch(help([line(['NOT_CONNECTED'], ['APPLICANT'])])[0].todo, /Account security/);
    assert.match(help([line(['NOT_CONNECTED'], ['APPLICANT']), line(['NOT_CONNECTED'], ['IT_SPECIALIST'])])[0].todo, /Account security.*contact them\.$/);
    // Nor is a driver told what staff are; a missing address is still worth adding.
    assert.deepEqual([help([line(['NO_EMAIL'], ['DRIVER'])])[0].todo, help([line(['NO_ADDRESS'], ['DRIVER'])])[0].todo], [TELL_DRIVERS, `${LOST_HELP.NO_ADDRESS.todo} ${TELL_DRIVERS}`]);
    // A failed message with the same problem says the rest, not that a driver or an applicant wasn't told.
    assert.deepEqual(help([line(['NO_ADDRESS'], ['DRIVER', 'SAFETY_STAFF'])], 'NO_ADDRESS').map(item => [item.key, item.todo]).at(-1), ['LOST_NO_ADDRESS', TELL_DRIVERS]);
    // Said once when a failed message has the same problem; never "Try again" for an alert that isn't sent later.
    assert.equal(help([line(['NOT_CONNECTED'], ['IT_SPECIALIST'])], 'NOT_CONNECTED').length, 1);
    for (const { todo } of Object.values(LOST_HELP)) assert.doesNotMatch(todo, /Try again/);
  });
  it('lists stuck messages, then what waits, then the failed ones, and 130 waiting never hide a failed one', () => {
    const message = (id: number, status = 'FAILED') => ({ id: String(id), status }) as never, wait = (count: number, channel = 'TELEGRAM') => ({ count, channel }) as never;
    const names = (lines: ReturnType<typeof splitMessages>['first']) => lines.map(line => line.message ? line.message.status : `${line.waiting.count} waiting`);
    const { first, rest } = splitMessages({ messages: [message(1, 'SENDING'), message(2)], waiting: [wait(130)] });
    assert.deepEqual([names(first), rest], [['SENDING', '130 waiting', 'FAILED'], []]);
    const failed = Array.from({ length: 12 }, (_, index) => message(index));
    const many = splitMessages({ messages: failed, waiting: Array.from({ length: 11 }, () => wait(1)) });
    assert.deepEqual([many.first.length, many.rest.length, many.more], [20, 3, 'Show 3 more lines']);
    assert.equal(splitMessages({ messages: failed.slice(0, 11), waiting: [wait(1)] }).more, 'Show 1 more message');
    // An older API sends no waiting lines.
    assert.equal(splitMessages({ messages: failed.slice(0, 2) }).first.length, 2);
    const help = (channels: string[], setup: { telegram: boolean; email: boolean }) => problems({ jobs: [late('STAFF_ALERTS')], messages: [{ failureCode: 'FORBIDDEN', status: 'FAILED' } as never], waiting: channels.map(channel => wait(1, channel)), setup }).map(item => item.key);
    assert.deepEqual(help(['TELEGRAM', 'EMAIL', 'EMAIL'], both), ['LATE', 'WAITING', 'FORBIDDEN']);
    assert.deepEqual(help(['TELEGRAM', 'EMAIL'], { telegram: false, email: false }), ['LATE', 'NO_BOT', 'NO_EMAIL', 'FORBIDDEN']);
  });
  it('goes by whether the account is off now, and an older API’s failure code', () => {
    const message = (over: object) => ({ outbox: 'STAFF', status: 'FAILED', failureCode: 'FORBIDDEN', retriedAt: null, ...over });
    const says = (over: object) => { const item = message(over); return [isTurnedOff(item), whyFailed(item), notRetried(item)]; }, OLD = 'Too old, or no longer applies';
    assert.deepEqual(says({ turnedOff: true }), [true, 'INACTIVE', 'Not offered']);
    // Off when its turn came, on again now.
    assert.deepEqual(says({ turnedOff: false, failureCode: 'INACTIVE' }), [false, 'WAS_INACTIVE', OLD]);
    assert.deepEqual([says({}), says({ failureCode: 'INACTIVE' })], [[false, 'FORBIDDEN', OLD], [true, 'INACTIVE', 'Not offered']]);
    assert.deepEqual([notRetried(message({ status: 'SENDING' })), notRetried(message({ retriedAt: T })), notRetried(message({ outbox: 'GROUPS' }))], [null, 'Tried again already', 'Not offered']);
    assert.deepEqual(problems({ jobs: [], messages: [message({ turnedOff: true })] as never[], setup: both }).map(item => item.key), ['INACTIVE']);
  });
  it('has words for every reason a message or a job can record, and shows the code of one it doesn’t know (section 93)', () => {
    const source = (file: string) => readFileSync(new URL(`../../../../api/src/${file}`, import.meta.url), 'utf8');
    const reasons = [.../MESSAGE_REASONS = \[([^\]]*)\]/.exec(source('common/delivery-reasons.ts'))![1].replace(/\/\/.*/g, '').matchAll(/'([A-Z_]+)'/g)].map(match => match[1]);
    assert.ok(reasons.length >= 37 && reasons.includes('TAKEN_BACK'), `${reasons.length} reasons`);
    // The codes the jobs' own clients name; an HTTP status or a database error's number without words is shown as recorded.
    const jobs = ['modules/google/google.client.ts', 'modules/google/google.service.ts', 'modules/ringcentral/ringcentral.client.ts', 'modules/ringcentral/ringcentral-read.ts', 'modules/retention/retention.service.ts', 'modules/safety/scan-sweeper.ts', 'modules/updates/updates.service.ts']
      .flatMap(file => [...source(file).matchAll(/(?:new (?:Google|Rc)Error\(|noteJobFailure\(\{ code: |notSaved \? )'([A-Z_0-9]{3,})'/g)].map(match => match[1]));
    assert.ok(['BAD_KEY', 'TOO_MANY_PAGES', 'UNKNOWN_TABLE', 'FILES_WITHOUT_RECORDS', 'NOT_SAVED'].every(code => jobs.includes(code)), jobs.join());
    // Google's and RingCentral's refusals are built from the HTTP status (their clients' read()).
    const built = ['HTTP_', 'TOKEN_HTTP_', 'RC_', 'RC_TOKEN_'].flatMap(prefix => ['400', '401', '403', '404', '429', '5XX'].map(status => prefix + status));
    assert.deepEqual([...new Set([...reasons, ...jobs, ...built])].filter(code => !Object.hasOwn(WHY, code)), []);
    // Reasons the outboxes write in SQL, where the type can't check them.
    const inSql = ['updates/updates.service.ts', 'updates/notifications.service.ts', 'updates/groups.service.ts', 'announcements/announcements.service.ts', 'safety/reminders.ts'].flatMap(file => [...source(`modules/${file}`).matchAll(/"failureCode" = (?:CASE [^\n]*? THEN )?'([A-Z_]+)'/g)].map(match => match[1])).filter(code => !code.startsWith('DELETE_'));
    assert.ok(inSql.includes('MAX_ATTEMPTS') && inSql.includes('UNLINKED'), inSql.join());
    assert.deepEqual(inSql.filter(code => !reasons.includes(code)), []);
    // Every reason a message can be listed as failed with says what to do; a skipped one is never listed.
    const skipped = ['NO_LONGER_TRUE', 'TAKEN_BACK', 'RENEWED', 'CHANGED', 'WAITING', 'CLOSED'], neverSending = ['CONFLICT', 'NOT_FOUND', 'NOT_MODIFIED', 'TOO_LARGE', 'NO_MESSAGE'];
    const helped = (code: string) => Object.hasOwn(MESSAGE_HELP, SAME_PROBLEM[code] ?? code) || Object.hasOwn(FAILURE_HELP, SAME_PROBLEM[code] ?? code);
    assert.deepEqual(reasons.filter(code => !skipped.includes(code) && !neverSending.includes(code) && !helped(code)), []);
    assert.deepEqual([whyWords('57014'), whyWords(null), whyWords('FAILED'), whyWords('constructor')], ['Something went wrong (57014)', 'Something went wrong', 'Something went wrong', 'Something went wrong (constructor)']);
  });
  it('never tells anyone that a failed message is tried again by itself', () => {
    const message = (failureCode: string) => ({ failureCode, status: 'FAILED' }) as never, failed = ['TIMEOUT', 'ETIMEDOUT', 'SERVER', 'EPROTOCOL', 'SEND_FAILED', 'RATE_LIMITED', 'REJECTED', 'MAX_ATTEMPTS'].map(message);
    const alone = problems({ jobs: [], messages: failed, setup: both });
    assert.equal(alone.length, 8);
    for (const item of alone) assert.doesNotMatch(item.todo, /next run|tries again/, item.key);
    // A job and a message with one problem: one entry, with what to do about each.
    const [one, ...more] = problems({ jobs: [failing('GOOGLE_READ', { failureCode: 'TIMEOUT' })], messages: [message('TIMEOUT')], setup: both });
    assert.equal(more.length, 0);
    assert.match(one.todo, /the next run tries again\..* For messages that failed: it isn’t sent again by itself\. Use Try again/);
    assert.doesNotMatch(problems({ jobs: [failing('GOOGLE_READ', { failureCode: 'TIMEOUT' })], messages: [], setup: both })[0].todo, /message/);
    // A wrong bot token refuses every message, so the token comes before the chat.
    assert.match(problems({ jobs: [], messages: [message('REJECTED')], setup: both })[0].todo, /^If many failed at the same time, it was the token/);
  });
  it('says in Try again’s dialog whether the message would fail again', () => {
    const says = (channel: string, jobs: Job[], setup = both) => { const advice = retryAdvice(channel, { jobs, setup }); return advice && [advice.state, advice.first]; };
    const EMAIL_DOWN = ['DOWN', 'Email is still failing, so it would fail again.'], BOT_DOWN = ['DOWN', 'Telegram is still failing, so it would fail again.'];
    const email = (over: Partial<Job>) => [failing('SENDING_EMAIL', over)], bot = (over: Partial<Job>) => [failing('TELEGRAM_READ', over)];
    assert.deepEqual(says('EMAIL', email({ failureCode: 'EAUTH' })), EMAIL_DOWN);
    assert.deepEqual(says('EMAIL', email({ failureCode: 'ETIMEDOUT' })), EMAIL_DOWN);
    assert.deepEqual(says('EMAIL', email({ failureCode: 'EMAIL_REFUSED' })), ['REFUSED', 'The email server refused the last email. If you’ve fixed that, try again: an email that goes clears Failing.']);
    // It works again, or only the staff codes have no sender: only why it failed.
    assert.equal(says('EMAIL', [job('SENDING_EMAIL', { failureCode: 'EAUTH' })]), null);
    assert.equal(says('EMAIL', email({ reason: 'NO_STAFF_SENDER', failureCode: 'EAUTH' })), null);
    assert.equal(says('EMAIL', []), null);
    // Each channel by itself, and Reading Telegram can fail while the bot still sends.
    assert.equal(says('TELEGRAM', email({ failureCode: 'EAUTH' })), null);
    for (const failureCode of ['REJECTED', 'NETWORK', 'TIMEOUT', 'SERVER']) assert.deepEqual(says('TELEGRAM', bot({ failureCode })), BOT_DOWN);
    for (const failureCode of ['CONFLICT', 'NOT_SAVED', '57014']) assert.equal(says('TELEGRAM', bot({ failureCode })), null);
    assert.deepEqual(says('TELEGRAM', [], { telegram: false, email: true }), ['OFF', 'Telegram isn’t set up, so it can’t go. Nothing is sent until it is.']);
    assert.deepEqual(says('EMAIL', [], { telegram: true, email: false }), ['OFF', 'Email isn’t set up, so it can’t go. Nothing is sent until it is.']);
    assert.match(retryAdvice('EMAIL', { jobs: email({ failureCode: 'EAUTH' }), setup: both })!.todo, /new app password/);
    const box = (channel: string, jobs: Job[]) => { const { title, todo } = retryAdvice(channel, { jobs, setup: both })!; return [title, /can’t reach the service/.test(todo)]; };
    for (const failureCode of ['EDNS', 'ETIMEDOUT', 'ETLS']) assert.deepEqual(box('EMAIL', email({ failureCode })), ['Wait first', true]);
    // It answered, so it isn't blamed on the connection.
    for (const failureCode of ['EPROTOCOL', 'SEND_FAILED']) assert.deepEqual(box('EMAIL', email({ failureCode })), ['Wait first', false]);
    assert.deepEqual(['NETWORK', 'TIMEOUT', 'SERVER', 'REJECTED'].map(failureCode => box('TELEGRAM', bot({ failureCode }))), [['Wait first', true], ['Wait first', true], ['Wait first', false], ['Fix this first', false]]);
  });
  it('counts what waits in the home page’s number, whichever row says it', () => {
    const boxes = [{ failed: 2, stuck: 1 }, { failed: 0, stuck: 0 }];
    assert.deepEqual(undeliveredTotal(boxes, [{ waiting: 4, inJobs: true }, { waiting: 1, inJobs: false }] as never), { waiting: 5, total: 8 });
    assert.deepEqual(undeliveredTotal(boxes), { waiting: 0, total: 3 });
  });
  it('gives Needs you one row for each outbox, without what waits for a job that has its own row', () => {
    const box = (outbox: string, failed = 0, stuck = 0) => ({ outbox, failed, stuck }), wait = (outbox: string, inJobs = false) => ({ outbox, waiting: 4, inJobs });
    const rows = (...args: Parameters<typeof undeliveredRows>) => undeliveredRows(...args).map(row => [row.key, row.parts.join(', ')]);
    assert.deepEqual(rows([box('STAFF'), box('GROUPS', 2, 1)], [wait('GROUPS')]), [['out-GROUPS', '2 not delivered in the last 7 days, 1 stuck sending, 4 waiting over an hour']]);
    assert.deepEqual(rows([box('STAFF')], [wait('STAFF')]), [['waiting-STAFF', '4 waiting over an hour']]);
    assert.deepEqual(rows([box('STAFF'), box('GROUPS', 2)], [wait('STAFF', true), wait('GROUPS', true)]), [['out-GROUPS', '2 not delivered in the last 7 days']]);
    // The morning plan never gets a row that only waits: Claude isn't told about it.
    assert.equal(canPlan([{ key: 'waiting-STAFF' }]), false);
    assert.deepEqual(rowsToPlan([{ key: 'waiting-STAFF' }, { key: 'out-GROUPS' }]), [{ key: 'out-GROUPS' }]);
  });
  it('explains each problem once, the jobs’ before the messages’', () => {
    const message = (failureCode: string, status = 'FAILED') => ({ failureCode, status }) as never;
    const keys = (jobs: Job[], messages: never[] = []) => problems({ jobs, messages, setup: both }).map(item => item.key);
    assert.deepEqual(keys([late('LEAVING'), late('TELEGRAM_READ'), failing('GOOGLE_READ', { reason: 'KEY_REFUSED' })], [message('MAX_ATTEMPTS'), message('NETWORK', 'SENDING')]), ['TOKEN_HTTP_400', 'LATE_TELEGRAM', 'MAX_ATTEMPTS']);
    assert.deepEqual(keys([failing('LEAVING'), job('RETENTION', { failureCode: 'NETWORK' })]), ['NETWORK']);
    assert.deepEqual(keys([failing('LEAVING', { failureCode: 'constructor' })]), []);
  });
});
