import type { SystemHealth } from '../../lib/api-schemas.ts';
import { FAILURE_HELP, JOB, JOB_HELP, MISSING, REASON, SAME_PROBLEM, STATE, WHY } from './words.ts';

/** Section 90: what System health says about its jobs. The API decides each job's state; this only puts it into words. */
export type Job = SystemHealth['jobs'][number];
/** One line under a state: words, then a time, a day or the setting it names. */
export type Line = { text: string; iso?: string; link?: { label: string; href: string } };

export const JOBS_SHOWN = 10, MESSAGES_SHOWN = 10, PROBLEMS_SHOWN = 5;
const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;
export const jobName = (job: Job) => { const label = JOB[job.job]?.label ?? job.job; return job.mcName ? `${label}: ${job.mcName}` : label; };
export const whyWords = (code: string | null | undefined) => (code ? WHY[code] ?? code.replace(/_/g, ' ').toLowerCase() : 'Something went wrong');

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

const day = (value: string) => new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'short', day: 'numeric', timeZone: 'UTC' }).format(new Date(`${value}T12:00:00Z`));
/** An MC's line without its connection's id (the emergency administrator can't open those pages) names the setting without a link. */
const GOOGLE = (job: Job, text: string): Line => job.mcName && !job.connectionId ? { text: `${text} Settings › Google Workspace` }
  : { text, link: { label: 'Settings › Google Workspace', href: job.connectionId ? `/settings/google/${job.connectionId}` : '/settings/google' } };
const RC = { label: 'Settings › RingCentral', href: '/settings/ringcentral' };

/** The lines under a job's state. */
export function stateLines(job: Job, setup: Pick<SystemHealth['setup'], 'telegram' | 'email'>): Line[] {
  const state = stateOf(job), again: Line[] = job.runsAgainOn ? [{ text: `Runs again ${day(job.runsAgainOn)}` }] : [];
  if (state === 'OFF') return job.off === 'GOOGLE_CHECKS' ? [GOOGLE(job, 'Checks turned off in')] : job.off === 'GOOGLE_ACTIONS' ? [GOOGLE(job, 'One-click actions turned off in')]
    : job.off === 'RC_CHECKS' ? [{ text: 'Turned off in', link: RC }] : job.off === 'RETENTION' ? [{ text: 'Deleting is turned off in', link: { label: 'Keeping records', href: '/retention' } }]
      : job.off === 'SERVER' ? [{ text: 'Turned off in the API’s settings on Render' }] : [];
  if (state === 'LOST_SETUP') return [...(job.lastOkAt ? [{ text: 'Worked until', iso: job.lastOkAt }] : []), { text: `${MISSING[job.job] ?? 'What it needs isn’t'} set up any more` }];
  if (state === 'NOT_SET_UP') return [{ text: `${MISSING[job.job] ?? 'What it needs isn’t'} set up` }];
  if (state === 'LATE') return [...(job.dueAt ? [{ text: 'Should have finished by', iso: job.dueAt }] : []), ...(job.restartedAt ? [{ text: 'Server restarted', iso: job.restartedAt }] : [])];
  if (state === 'FAILING') {
    if (job.reason === 'DIDNT_FINISH') return [{ text: job.mondayOn ? `Didn’t finish on ${day(job.mondayOn)}` : 'Didn’t finish' }, ...again];
    const words = job.reason ? REASON[job.reason] : undefined;
    return fromSetting(job) && words ? [{ text: words }] : [words ? job.reason === 'RC_REFUSED' ? { text: words, link: RC } : GOOGLE(job, words) : { text: whyWords(job.failureCode) }, ...(job.lastOkAt ? [{ text: 'Last worked', iso: job.lastOkAt }] : []), ...again];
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
/** The morning plan never gets that row, so with nothing else in Needs you there is nothing to plan. */
export const rowsToPlan = <T extends Keyed>(rows: T[]) => rows.filter(row => row.key !== JOBS_ROW);
/**
 * Whether Claude would get any row: two-step verification (worked out on the page), leavers in RingCentral and locks after wrong
 * passwords (sections 85 and 92) are never sent, so they alone give nothing to plan.
 */
export const canPlan = (rows: Keyed[]) => rowsToPlan(rows).some(row => row.key !== 'mfa' && row.key !== 'rc-left' && !row.key.startsWith('passwords-'));
/** The Needs you card's text, in the order its rows come. jobs: how many the row counts; loaded: whether IT's own list could be read. */
export function needsYouText(rows: Keyed[], jobs = 1, loaded = true) {
  const one = jobs === 1, first = rows[0]?.key === JOBS_ROW;
  if (!loaded) return `${one ? 'A background job needs' : 'Background jobs need'} a look. The rest of this list couldn’t be loaded.`;
  if (!rows.length) return 'Nothing overdue, due today or blocked.';
  if (first && rows.length === 1) return `Nothing overdue, due today or blocked, but ${one ? 'a background job needs' : 'background jobs need'} a look.`;
  return first ? 'Background jobs first, then overdue, due today, blocked, messages that didn’t go and security.' : 'Overdue first, then due today, blocked, messages that didn’t go and security.';
}

export interface Banner { tone: 'success' | 'info' | 'warning'; title: string; text: string; jobs: boolean }
export function banner(data: Pick<SystemHealth, 'jobs' | 'counts' | 'setup'>): Banner {
  const { failed, stuck } = data.counts, undelivered = failed + stuck, known = data.jobs.some(job => job.state);
  const skipped = known && !data.setup.telegram ? 'Telegram alerts are being skipped.' : '';
  const none = skipped || 'No undelivered messages in the last 30 days.';
  if (data.jobs.some(needsLook)) return { tone: 'warning', jobs: true, title: jobsTitle(data.jobs),
    text: undelivered ? [skipped, `${plural(undelivered, 'message')} not delivered in the last 30 days${stuck ? `, ${stuck} of them stuck sending` : ''}.`].filter(Boolean).join(' ') : none };
  if (undelivered) return { tone: 'warning', jobs: false, title: [failed ? `${failed} not delivered in the last 30 days` : '', stuck ? `${stuck} stuck sending` : ''].filter(Boolean).join(' · '),
    text: [skipped, 'Message text isn’t kept, so only what each was, who it was for and why it failed are shown.'].filter(Boolean).join(' ') };
  if (!known) return { tone: 'success', jobs: false, title: 'Everything is working', text: `${none} Every background job’s last run worked.` };
  const count = (state: string) => data.jobs.filter(job => stateOf(job) === state).length, off = count('OFF'), not = count('NOT_SET_UP');
  const quiet = [off ? `${plural(off, 'job')} ${off === 1 ? 'is' : 'are'} turned off` : '', not ? `${off ? not : plural(not, 'job')} ${not === 1 ? 'isn’t' : 'aren’t'} set up` : ''].filter(Boolean).join(' and ');
  const text = [none, 'Every job that is on and set up is running on time.', quiet && `${quiet}.`].filter(Boolean).join(' ');
  return data.setup.telegram ? { tone: 'success', jobs: false, title: 'Everything is working', text } : { tone: 'info', jobs: false, title: 'Telegram isn’t set up', text };
}

/** Each problem on the page once, with what to do: the jobs' first, in the order they are listed, then the messages'. */
export function problems(data: Pick<SystemHealth, 'jobs' | 'messages'>) {
  const keys = sortJobs(data.jobs.filter(needsLook)).flatMap(job => {
    const state = stateOf(job);
    return state === 'FAILING' ? job.reason ?? job.failureCode ?? [] : state === 'LATE' && job.job === 'TELEGRAM_READ' ? 'LATE_TELEGRAM' : state;
  });
  // Reading Telegram late says what the plain Late says, and more.
  const all = new Set([...keys.map(key => key === 'LATE' && keys.includes('LATE_TELEGRAM') ? 'LATE_TELEGRAM' : key), ...data.messages.filter(row => row.status !== 'SENDING').map(row => row.failureCode)].map(key => key && sameProblem(key)));
  return [...all].flatMap(key => {
    if (!key) return [];
    if (Object.hasOwn(JOB_HELP, key)) return [{ key, ...JOB_HELP[key] }];
    return Object.hasOwn(FAILURE_HELP, key) ? [{ key, title: whyWords(key), ...FAILURE_HELP[key] }] : [];
  });
}
