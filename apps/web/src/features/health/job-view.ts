import type { SystemHealth } from '../../lib/api-schemas.ts';
import { FAILURE_HELP, FIX_FIRST, JOB, JOB_HELP, LOOK_AT, LOST_HELP, MESSAGE_HELP, MISSING, PAGE_OF, REASON, SAME_PROBLEM, STATE, TELL_APPLICANTS, TELL_DRIVERS, TO, TO_MANY, WAITING_HELP, WHY } from './words.ts';

/** Section 90: what System health says about its jobs. The API decides each job's state; this only puts it into words. */
export type Job = SystemHealth['jobs'][number];
/** One line under a state: words, then a time, a day or the setting it names. */
export type Line = { text: string; iso?: string; link?: { label: string; href: string } };

export const JOBS_SHOWN = 10, MESSAGES_SHOWN = 10, PROBLEMS_SHOWN = 5, LOST_SHOWN = 5;
const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;
export const jobName = (job: Job) => { const label = JOB[job.job]?.label ?? job.job; return job.mcName ? `${label}: ${job.mcName}` : label; };
/** A code nobody wrote words for (a database error's number) stands after the words, for whoever looks into it. */
export const whyWords = (code: string | null | undefined) => (code && Object.hasOwn(WHY, code) ? WHY[code] : `Something went wrong${code ? ` (${code})` : ''}`);

const sameProblem = (key: string) => (Object.hasOwn(SAME_PROBLEM, key) ? SAME_PROBLEM[key] : key);
/** How often the job runs. After a refused sign-in, email is checked less often (section 93). */
export const jobEvery = (job: Job) => job.job === 'SENDING_EMAIL' && stateOf(job) === 'FAILING' && !job.reason && job.failureCode === 'EAUTH' ? 'Checked every hour while the sign-in is refused' : JOB[job.job]?.every;
/** Worked out from a setting, not from a run: when the job last worked says nothing about it. */
const fromSetting = (job: Job) => job.reason === 'NO_STAFF_SENDER';

/** An older API sends no state: then the rule from before section 90, which knows only failing, working and nothing yet. */
export function stateOf(job: Job): string {
  if (job.state) return job.state;
  if (!job.lastRunAt) return 'NOT_RECORDED';
  if (!job.lastOkAt && !job.lastFailedAt) return 'NOTHING_YET';
  return job.lastFailedAt && (!job.lastOkAt || job.lastFailedAt > job.lastOkAt) ? 'FAILING' : 'WORKING';
}
/** A state this page doesn't know shows in grey, as recorded. */
export const stateWords = (state: string) => STATE[state] ?? { label: state.replace(/_/g, ' ').toLowerCase().replace(/^./, first => first.toUpperCase()), tone: 'neutral' as const };
export const needsLook = (job: Job) => job.needsLook ?? stateOf(job) === 'FAILING';
export const finishedAt = (job: Job) => (job.state ? job.lastFinishedAt : job.lastRunAt) ?? null;

const URGENCY = ['FAILING', 'LOST_SETUP', 'LATE'], QUIET = ['OFF', 'NOT_SET_UP'];
/** What needs a look first (failing, lost, late), then the rest as listed, then what is off or not set up. */
export function sortJobs(jobs: Job[]) {
  const rank = (job: Job) => needsLook(job) ? Math.max(URGENCY.indexOf(stateOf(job)), 0) : QUIET.includes(stateOf(job)) ? 11 : 10;
  return jobs.map((job, index) => ({ job, index })).sort((a, b) => rank(a.job) - rank(b.job) || a.index - b.index).map(({ job }) => job);
}
/** The jobs shown, and the rest behind one line that says when some of those need a look too. */
export function splitJobs(jobs: Job[]) {
  const sorted = sortJobs(jobs), look = sorted.filter(needsLook), first = look.slice(0, JOBS_SHOWN), rest = sorted.slice(first.length), hidden = look.length - first.length;
  const more = !first.length ? `Show all ${plural(rest.length, 'job')}` : hidden ? `Show ${plural(rest.length, 'more job', 'more jobs')}, ${hidden} ${hidden === 1 ? 'needs' : 'need'} a look` : `Show ${plural(rest.length, 'other job')}`;
  return { first, rest, more: first.length || rest.length !== 1 ? more : 'Show 1 job' };
}

export type Message = SystemHealth['messages'][number];
export type Waiting = NonNullable<SystemHealth['waiting']>[number];
export type MessageLine = { message: Message; waiting?: undefined } | { waiting: Waiting; message?: undefined };
/**
 * Section 93: stuck ones, then what waits (one line for each kind), then the newest that failed. The first lines and the rest
 * behind one line: MESSAGES_SHOWN of each sort, so many waiting never hide a failed one that can still be tried again.
 */
export function splitMessages(data: Pick<SystemHealth, 'messages' | 'waiting'>): { first: MessageLine[]; rest: MessageLine[]; more: string } {
  const waits = data.waiting ?? [], line = (rows: Message[]) => rows.map((message): MessageLine => ({ message })), wait = (rows: Waiting[]) => rows.map((waiting): MessageLine => ({ waiting }));
  const order = (rows: Message[], waiting: Waiting[]) => [...line(rows.filter(row => row.status === 'SENDING')), ...wait(waiting), ...line(rows.filter(row => row.status !== 'SENDING'))];
  const rest = order(data.messages.slice(MESSAGES_SHOWN), waits.slice(MESSAGES_SHOWN));
  return { first: order(data.messages.slice(0, MESSAGES_SHOWN), waits.slice(0, MESSAGES_SHOWN)), rest, more: `Show ${plural(rest.length, waits.length > MESSAGES_SHOWN ? 'more line' : 'more message')}` };
}
/** Why a waiting line isn't going: the channel it needs isn't set up here. */
export const waitsForSetup = (line: Pick<Waiting, 'channel'>, setup: Pick<SystemHealth['setup'], 'telegram' | 'email'>) => line.channel === 'EMAIL' ? !setup.email && 'NO_EMAIL' as const : !setup.telegram && 'NO_BOT' as const;
/** What didn't go, always in this order, here and in Needs you; a part that is 0 is left out. */
export const undeliveredParts = ({ failed, stuck, waiting }: { failed: number; stuck: number; waiting: number }) =>
  [failed ? `${failed} not delivered in the last 7 days` : '', stuck ? `${stuck} stuck sending` : '', waiting ? `${waiting} waiting over an hour` : ''].filter(Boolean);

const day = (value: string) => new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'short', day: 'numeric', timeZone: 'UTC' }).format(new Date(`${value}T12:00:00Z`));
/** An MC's line without its connection's id (the emergency administrator can't open those pages) names the setting without a link. */
const GOOGLE = (job: Job, text: string): Line => job.mcName && !job.connectionId ? { text: `${text} Settings › Google Workspace` }
  : { text, link: { label: 'Settings › Google Workspace', href: job.connectionId ? `/settings/google/${job.connectionId}` : '/settings/google' } };
const RC = (job: Job, text: string): Line => job.connectionId ? { text, link: { label: 'Settings › RingCentral', href: `/settings/ringcentral/${job.connectionId}` } } : { text: `${text} Settings › RingCentral` };

/** The lines under a job's state. */
export function stateLines(job: Job, setup: Pick<SystemHealth['setup'], 'telegram' | 'email'>): Line[] {
  const state = stateOf(job), again: Line[] = job.runsAgainOn ? [{ text: `Runs again ${day(job.runsAgainOn)}` }] : [];
  if (state === 'OFF') return job.off === 'GOOGLE_CHECKS' ? [GOOGLE(job, 'Checks turned off in')] : job.off === 'GOOGLE_ACTIONS' ? [GOOGLE(job, 'One-click actions turned off in')]
    : job.off === 'RC_CHECKS' ? [RC(job, 'Checks turned off in')] : job.off === 'RETENTION' ? [{ text: 'Deleting is turned off in', link: { label: 'Keeping records', href: '/retention' } }]
      : job.off === 'SERVER' ? [{ text: 'Turned off in the API’s settings on Render' }] : [];
  if (state === 'LOST_SETUP') return [...(job.lastOkAt ? [{ text: 'Worked until', iso: job.lastOkAt }] : []), { text: `${MISSING[job.job] ?? 'What it needs isn’t'} set up any more` }];
  if (state === 'NOT_SET_UP') return [{ text: `${MISSING[job.job] ?? 'What it needs isn’t'} set up` }];
  // The nightly copy isn't one of the API's own jobs, so a restart says nothing about it.
  if (state === 'LATE') return [...(job.dueAt ? [{ text: 'Should have finished by', iso: job.dueAt }] : []), ...(job.restartedAt && job.job !== 'DATABASE_COPY' ? [{ text: 'Server restarted', iso: job.restartedAt }] : [])];
  if (state === 'FAILING') {
    if (job.reason === 'DIDNT_FINISH') return [{ text: job.mondayOn ? `Didn’t finish on ${day(job.mondayOn)}` : 'Didn’t finish' }, ...again];
    const words = job.reason ? REASON[job.reason] : undefined;
    return fromSetting(job) && words ? [{ text: words }] : [words ? job.reason?.startsWith('RC_') ? RC(job, words) : GOOGLE(job, words) : { text: whyWords(job.failureCode) }, ...(job.lastOkAt ? [{ text: 'Last worked', iso: job.lastOkAt }] : []), ...again];
  }
  return job.job === 'STAFF_ALERTS' && job.state && setup.email && !setup.telegram ? [{ text: 'Emails only: the Telegram bot isn’t set up' }] : [];
}

/** The states first, then the jobs: "Failing: A · Late: B", "Late: A, B and 13 more jobs". */
export function jobsTitle(jobs: Job[]) {
  const [one, two, ...rest] = sortJobs(jobs.filter(needsLook));
  if (!one) return '';
  const word = (job: Job) => stateWords(stateOf(job)).label;
  const names = !two ? `${word(one)}: ${jobName(one)}` : word(one) === word(two) ? `${word(one)}: ${jobName(one)}, ${jobName(two)}` : `${word(one)}: ${jobName(one)} · ${word(two)}: ${jobName(two)}`;
  return rest.length ? `${names} and ${plural(rest.length, 'more job', 'more jobs')}` : names;
}

/**
 * Section 90 slice 2: the one row for all jobs in the administrators' Needs you. One job says what happened to it; several are
 * counted, then named as the banner does. Keeping records alone waits for Monday, so it isn't urgent.
 */
export function needsYouJobs(jobs: Job[]): { urgent: boolean; title: string; detail: Line[] } | null {
  if (!jobs.length) return null;
  if (jobs.length > 1) return { urgent: true, title: `${jobs.length} background jobs need a look`, detail: [{ text: jobsTitle(jobs) }] };
  const [job] = jobs, state = stateOf(job), last = finishedAt(job);
  const worked: Line[] = job.lastOkAt && !fromSetting(job) ? [{ text: 'last worked', iso: job.lastOkAt }] : [];
  // Words only on the home page: a code nobody wrote words for (a database error's number) is on System health as recorded.
  const why = (job.reason ? JOB_HELP[job.reason]?.title : undefined) ?? WHY[sameProblem(job.reason ?? job.failureCode ?? '')] ?? 'Something went wrong';
  const detail: Line[] = state === 'LATE' ? [last ? { text: 'Last finished', iso: last } : { text: 'Hasn’t finished a run yet' }, ...(job.dueAt ? [{ text: 'should have finished by', iso: job.dueAt }] : [])]
    : state === 'LOST_SETUP' ? [{ text: `${MISSING[job.job] ?? 'What it needs isn’t'} set up any more` }, ...worked]
      : [{ text: job.reason === 'DIDNT_FINISH' && job.mondayOn ? `Didn’t finish on ${day(job.mondayOn)}` : why }, ...(job.runsAgainOn ? [{ text: `runs again ${day(job.runsAgainOn)}` }] : worked)];
  return { urgent: job.job !== 'RETENTION', title: jobsTitle(jobs), detail };
}

/** The row's key in Needs you. */
export const JOBS_ROW = 'jobs';
type Keyed = { key: string };
/**
 * Where the row for jobs goes: first, because a stopped job can be why the rest looks empty; when it isn't urgent, after the
 * work (the first workRows rows) and before the messages.
 */
export const placeJobsRow = <T extends Keyed>(rows: T[], row: T | null, urgent: boolean, workRows: number): T[] =>
  !row ? rows : urgent ? [row, ...rows] : [...rows.slice(0, workRows), row, ...rows.slice(workRows)];
/** The key of a row that only has waiting messages (section 93). */
const WAITING_ROW = 'waiting-';
/** The home page's number: what didn't go, and what waits whichever row says it. */
export const undeliveredTotal = (boxes: { failed: number; stuck: number }[], waits: { waiting: number }[] = []) => {
  const waiting = waits.reduce((total, box) => total + box.waiting, 0);
  return { waiting, total: boxes.reduce((total, box) => total + box.failed + box.stuck, waiting) };
};
/**
 * Needs you's rows for messages that didn't go, one for each outbox. What waits is left out while the job that sends it is in
 * the jobs' row: one cause, one row.
 */
export const undeliveredRows = (boxes: { outbox: string; failed: number; stuck: number }[], waits: { outbox: string; waiting: number; inJobs: boolean }[] = []) => boxes.flatMap(({ outbox, failed, stuck }) => {
  const parts = undeliveredParts({ failed, stuck, waiting: waits.find(item => item.outbox === outbox && !item.inJobs)?.waiting ?? 0 });
  return parts.length ? [{ key: `${failed || stuck ? 'out-' : WAITING_ROW}${outbox}`, outbox, parts }] : [];
});
/** The morning plan never gets the jobs' row or one with only waiting messages, so with nothing else in Needs you there is nothing to plan. */
export const rowsToPlan = <T extends Keyed>(rows: T[]) => rows.filter(row => row.key !== JOBS_ROW && !row.key.startsWith(WAITING_ROW));
/**
 * Whether Claude would get any row: two-step verification (worked out on the page), accounts of people who left and locks after wrong
 * passwords (sections 85, 99 and 92) are never sent, so they alone give nothing to plan.
 */
export const canPlan = (rows: Keyed[]) => rowsToPlan(rows).some(row => !['mfa', 'google-left', 'rc-left', 'by-hand'].includes(row.key) && !row.key.startsWith('passwords-'));
/** The Needs you card's text, in the order its rows come. jobs: how many the row counts; loaded: whether IT's own list could be read. */
export function needsYouText(rows: Keyed[], jobs = 1, loaded = true) {
  const one = jobs === 1, first = rows[0]?.key === JOBS_ROW;
  if (!loaded) return `${one ? 'A background job needs' : 'Background jobs need'} a look. The rest of this list couldn’t be loaded.`;
  if (!rows.length) return 'Nothing overdue, due today or blocked.';
  if (first && rows.length === 1) return `Nothing overdue, due today or blocked, but ${one ? 'a background job needs' : 'background jobs need'} a look.`;
  return `${first ? 'Background jobs first, then overdue, ' : 'Overdue first, then '}accounts still on for people who left, due today, blocked, accounts to check by hand, messages that didn’t go and security.`;
}

/** Section 93 slice 4: one line under Alerts that reached nobody. */
export type Lost = NonNullable<SystemHealth['reachedNobody']>[number];
const NO_SETUP = ['NO_BOT', 'NO_EMAIL'];
/** Who a line is for: "IT specialists and administrators". Several alerts, or several sorts of people, are named in the plural. */
export function lostFor({ to, count }: Pick<Lost, 'to' | 'count'>): string {
  const names = to.map(key => ((count > 1 || to.length > 1) && TO_MANY[key]) || TO[key] || 'Recorded recipients').map((name, index) => index && !/^(IT|View|Safety)/.test(name) ? name[0].toLowerCase() + name.slice(1) : name);
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0] ?? 'Recorded recipients';
}
export const lostWhy = ({ reasons }: Pick<Lost, 'reasons'>) => { const order = Object.keys(LOST_HELP); return [...reasons].sort((a, b) => order.indexOf(a) - order.indexOf(b)).map(reason => LOST_HELP[reason]?.title ?? whyWords(reason)).join(' · '); };
/** The page to look at, for a kind this page knows. */
export const lookAt = ({ kind }: Pick<Lost, 'kind'>) => (Object.hasOwn(PAGE_OF, kind) ? LOOK_AT[PAGE_OF[kind]] : null);
/**
 * What the banner says of alerts that reached nobody: only the ones skipped because Telegram or email wasn't set up. The others
 * stay in their card, because one person who never connects Telegram would keep the banner blue for good.
 */
export function lostWithoutSetup(lines: Lost[] = []): { count: number; words: string } | null {
  const lost = lines.filter(line => line.reasons.some(reason => NO_SETUP.includes(reason))), count = lost.reduce((total, line) => total + line.count, 0);
  const has = (reason: string) => lost.some(line => line.reasons.includes(reason));
  return count ? { count, words: `${plural(count, 'alert')} reached nobody while ${has('NO_BOT') ? has('NO_EMAIL') ? 'Telegram or email' : 'Telegram' : 'email'} wasn’t set up` } : null;
}

/** jobs, lost: whether the banner names them, so whether it has their button. */
export interface Banner { tone: 'success' | 'info' | 'warning'; title: string; text: string; jobs: boolean; lost: boolean }
export function banner(data: Pick<SystemHealth, 'jobs' | 'counts' | 'setup' | 'reachedNobody'>): Banner {
  const missed = lostWithoutSetup(data.reachedNobody), lost = !!missed;
  const { recent, failed, stuck } = data.counts, known = data.jobs.some(job => job.state);
  // Section 93: the last 7 days, as the home page counts. An older API sends only the list's 30 days, so the words say 30.
  const parts = recent ? undeliveredParts(recent) : [failed ? `${failed} not delivered in the last 30 days` : '', stuck ? `${stuck} stuck sending` : ''].filter(Boolean);
  const skipped = missed ? `${missed.words}.` : known && !data.setup.telegram ? 'Telegram alerts are being skipped.' : '';
  const none = skipped || `No undelivered messages in the last ${recent ? '7' : '30'} days${recent?.turnedOff ? ', except to accounts that are turned off' : ''}.`;
  if (data.jobs.some(needsLook)) return { tone: 'warning', jobs: true, lost, title: jobsTitle(data.jobs), text: parts.length ? [skipped, `${parts.join(', ')}.`].filter(Boolean).join(' ') : none };
  if (parts.length) return { tone: 'warning', jobs: false, lost, title: parts.join(' · '),
    text: [skipped, 'Message text isn’t kept, so only what each was, who it was for and why it failed are shown.'].filter(Boolean).join(' ') };
  if (!known) return { tone: 'success', jobs: false, lost: false, title: 'Everything is working', text: `${none} Every background job’s last run worked.` };
  const count = (state: string) => data.jobs.filter(job => stateOf(job) === state).length, off = count('OFF'), not = count('NOT_SET_UP');
  const quiet = [off ? `${plural(off, 'job')} ${off === 1 ? 'is' : 'are'} turned off` : '', not ? `${off ? not : plural(not, 'job')} ${not === 1 ? 'isn’t' : 'aren’t'} set up` : ''].filter(Boolean).join(' and ');
  const running = ['Every job that is on and set up is running on time.', quiet && `${quiet}.`].filter(Boolean).join(' '), text = `${none} ${running}`;
  if (!data.setup.telegram) return { tone: 'info', jobs: false, lost, title: 'Telegram isn’t set up', text };
  return missed ? { tone: 'info', jobs: false, lost, title: missed.words, text: `${missed.count === 1 ? 'It was skipped in the last 7 days and isn’t' : 'They were skipped in the last 7 days and aren’t'} sent later. ${running}` }
    : { tone: 'success', jobs: false, lost, title: 'Everything is working', text };
}

/** Why a message failed. For an account that is turned off now, that says it all: nothing else can be done about it. One that was off then may be on again. */
export const whyFailed = (message: Pick<Message, 'failureCode' | 'turnedOff'>) => (message.turnedOff ? 'INACTIVE' : message.turnedOff === false && message.failureCode === 'INACTIVE' ? 'WAS_INACTIVE' : message.failureCode);
export const isTurnedOff = (message: Pick<Message, 'failureCode' | 'turnedOff'>) => message.turnedOff ?? message.failureCode === 'INACTIVE';
/** What stands where Try again would be, for a message that can't be tried again; nothing for one being sent. */
export const notRetried = (message: Pick<Message, 'outbox' | 'status' | 'failureCode' | 'turnedOff' | 'retriedAt'>) => message.retriedAt ? 'Tried again already' : !['STAFF', 'APPLICANT'].includes(message.outbox) ? 'Not offered'
  : message.status !== 'FAILED' ? null : isTurnedOff(message) ? 'Not offered' : 'Too old, or no longer applies';
/** Reading Telegram can fail while the bot still sends (another reader, or a message that couldn't be saved); these stop both. */
const BOT_DOWN = ['REJECTED', 'NETWORK', 'TIMEOUT', 'SERVER'];
/**
 * Section 93: what Try again's dialog says first about the message's channel as it is now. OFF: not set up, so the API refuses
 * to put it back. DOWN: it would fail again. REFUSED: only an email that goes shows whether it is fixed. Nothing while it works, or while only staff codes have no sender.
 */
export function retryAdvice(channel: string, data: Pick<SystemHealth, 'jobs'> & { setup: Pick<SystemHealth['setup'], 'telegram' | 'email'> }): { state: 'OFF' | 'DOWN' | 'REFUSED'; first: string; title: string; todo: string } | null {
  const email = channel === 'EMAIL', name = email ? 'Email' : 'Telegram';
  if (email ? !data.setup.email : !data.setup.telegram) return { state: 'OFF', first: `${name} isn’t set up, so it can’t go. Nothing is sent until it is.`, title: 'Fix this first', todo: FIX_FIRST[email ? 'EMAIL' : 'TELEGRAM'] };
  const job = data.jobs.find(item => item.job === (email ? 'SENDING_EMAIL' : 'TELEGRAM_READ')), code = job?.failureCode ?? '';
  if (!job || stateOf(job) !== 'FAILING' || fromSetting(job) || (!email && !BOT_DOWN.includes(code))) return null;
  if (sameProblem(code) === 'EMAIL_REFUSED') return { state: 'REFUSED', first: 'The email server refused the last email. If you’ve fixed that, try again: an email that goes clears Failing.', title: 'Not fixed yet?', todo: FIX_FIRST.EMAIL_REFUSED };
  // Fixed by someone, or usually over by itself; the server is blamed for no connection only when that is what failed.
  const fix = FIX_FIRST[code], wait = sameProblem(code) === 'NETWORK' || code === 'TIMEOUT' ? FIX_FIRST.NO_CONNECTION : FIX_FIRST.OTHER;
  return { state: 'DOWN', first: `${name} is still failing, so it would fail again.`, title: fix ? 'Fix this first' : 'Wait first', todo: fix ?? wait };
}
/** Each problem on the page once, with what to do: the jobs' first, in the order they are listed, then what waits, the messages', and why alerts reached nobody. */
export function problems(data: Pick<SystemHealth, 'jobs' | 'messages' | 'waiting' | 'reachedNobody'> & { setup: Pick<SystemHealth['setup'], 'telegram' | 'email'> }) {
  const keys = sortJobs(data.jobs.filter(needsLook)).flatMap(job => {
    const state = stateOf(job);
    return state === 'FAILING' ? job.reason ?? job.failureCode ?? [] : state === 'LATE' && job.job === 'TELEGRAM_READ' ? 'LATE_TELEGRAM' : state === 'LATE' && job.job === 'DATABASE_COPY' ? 'LATE_COPY' : state;
  });
  // Reading Telegram late says what the plain Late says, and more.
  const ofJobs = new Set<string | null>(keys.map(key => sameProblem(key === 'LATE' && keys.includes('LATE_TELEGRAM') ? 'LATE_TELEGRAM' : key)));
  const ofMessages = new Set(data.messages.filter(row => row.status !== 'SENDING').map(whyFailed).map(code => code && sameProblem(code)));
  const waits = [...new Set((data.waiting ?? []).map(line => waitsForSetup(line, data.setup) || 'WAITING' as const))].map(key => ({ key, ...WAITING_HELP[key] }));
  // A job runs again by itself and a message that failed doesn't, so a problem both have says what to do about each.
  const forJobs = [...ofJobs].flatMap(key => {
    if (!key) return [];
    if (Object.hasOwn(JOB_HELP, key)) return [{ key, ...JOB_HELP[key] }];
    if (!Object.hasOwn(FAILURE_HELP, key)) return [];
    const { means, todo } = FAILURE_HELP[key], message = ofMessages.has(key) && Object.hasOwn(MESSAGE_HELP, key) ? ` For messages that failed: ${MESSAGE_HELP[key].todo.replace(/^./, first => first.toLowerCase())}` : '';
    return [{ key, title: whyWords(key), means, todo: todo + message }];
  });
  const forMessages = [...ofMessages].flatMap(key => {
    const help = key && !ofJobs.has(key) ? Object.hasOwn(MESSAGE_HELP, key) ? MESSAGE_HELP[key] : Object.hasOwn(FAILURE_HELP, key) ? FAILURE_HELP[key] : null : null;
    return key && help ? [{ key, title: whyWords(key), ...help }] : [];
  });
  // An alert that reached nobody isn't sent later, so its advice stands apart. The advice for staff is left out when a failed message already says the same, or when only applicants
  // or drivers missed it: they are contacted instead. A driver's missing address is still worth adding.
  const lost = data.reachedNobody ?? [], forLost = Object.keys(LOST_HELP).flatMap(key => {
    const { todo, ...help } = LOST_HELP[key], people = new Set(lost.filter(line => line.reasons.includes(key)).flatMap(line => line.to)), drivers = people.has('DRIVER'), applicants = people.has('APPLICANT');
    const staff = [...people].some(to => to !== 'APPLICANT' && to !== 'DRIVER') || (key === 'NO_ADDRESS' && drivers);
    const says = [staff && !ofMessages.has(key) && todo, applicants && TELL_APPLICANTS, drivers && TELL_DRIVERS].filter(Boolean);
    return says.length ? [{ key: `LOST_${key}`, ...help, todo: says.join(' ') }] : [];
  });
  return [...forJobs, ...waits, ...forMessages, ...forLost];
}
