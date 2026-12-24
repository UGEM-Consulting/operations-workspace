'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowDown } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Alert, Notice } from '@/components/ui/alert';
import { DescriptionList } from '@/components/ui/description-list';
import { Table } from '@/components/ui/table';
import { Badge } from '@/components/ui/status-badge';
import { LocalTime } from '@/components/ui/local-time';
import { ShowMore } from '@/components/ui/show-more';
import { useToast } from '@/components/ui/toast';
import { mutate } from '@/lib/client-api';
import type { SystemHealth } from '@/lib/api-schemas';
import { banner, finishedAt, isTurnedOff, type Job, jobEvery, jobName, type Line, lookAt, LOST_SHOWN, type Lost, lostFor, lostWhy, type Message, type MessageLine, notRetried, problems, PROBLEMS_SHOWN, retryAdvice, splitJobs, splitMessages, stateLines, stateOf, stateWords, waitsForSetup, whyFailed, whyWords } from './job-view';
import { KIND, OUTBOX, TO, TO_MANY, WAITING_HELP } from './words';

const word = (map: Record<string, string>, key: string | null) => (key ? map[key] ?? key.replace(/_/g, ' ').toLowerCase() : '—');

/** Both halves of a list line up: the rows shown and the rest are two tables with the same widths. */
const FIXED = 'border-t border-border [&_table]:table-fixed';

function StateLine({ line }: { line: Line }) {
  return <span className="text-xs text-muted-foreground">{line.text}{line.iso && <> <span className="whitespace-nowrap"><LocalTime iso={line.iso} format="when" /></span></>}
    {line.link && <> <Link href={line.link.href} className="font-medium text-primary underline underline-offset-2 max-sm:flex max-sm:min-h-10 max-sm:items-center">{line.link.label}</Link></>}</span>;
}
function JobRows({ jobs, setup, caption }: { jobs: Job[]; setup: SystemHealth['setup']; caption: string }) {
  const key = (job: Job) => `${job.job}:${job.connectionId ?? job.mcName ?? job.domain ?? ''}`, state = (job: Job) => { const { label, tone } = stateWords(stateOf(job)); return <Badge label={label} tone={tone} />; };
  return <>
    <Table caption={caption} rows={jobs} rowKey={key} className={`${FIXED} max-sm:hidden [&_th:first-child]:w-2/5 [&_th:last-child]:w-1/3`} columns={[
      { key: 'job', label: 'Job', primary: true, cell: job => <span className="flex flex-col"><span>{jobName(job)}</span><span className="text-xs text-muted-foreground">{jobEvery(job)}</span></span> },
      { key: 'last', label: 'Last finished', muted: true, cell: job => finishedAt(job) ? <LocalTime iso={finishedAt(job)} format="dayTime" /> : 'Not yet' },
      { key: 'state', label: 'State', cell: job => <span className="flex flex-col items-start gap-0.5">{state(job)}{stateLines(job, setup).map(line => <StateLine key={line.text} line={line} />)}</span> },
    ]} />
    <ul aria-label={caption} className="divide-y divide-border border-t border-border sm:hidden">{jobs.map(job => <li key={key(job)} className="flex flex-col gap-1 px-4 py-3">
      <span className="flex items-start justify-between gap-3 text-sm font-medium"><span className="min-w-0">{jobName(job)}</span><span className="shrink-0">{state(job)}</span></span>
      {stateLines(job, setup).map(line => <StateLine key={line.text} line={line} />)}
      <span className="text-xs text-muted-foreground">{finishedAt(job) ? <>Last finished <LocalTime iso={finishedAt(job)} format="dayTime" /></> : 'Hasn’t finished a run yet'}</span>
      <span className="text-xs text-muted-foreground">{jobEvery(job)}</span>
    </li>)}</ul>
  </>;
}
const lostKey = (line: Lost) => `${line.kind}-${line.to.join()}-${line.reasons.join()}`;
/** Section 93 slice 4: alerts no one got, which aren't sent later: how many of each, why, and the page that has what they were about. */
function LostRows({ lines, caption }: { lines: Lost[]; caption: string }) {
  return <><Table caption={caption} rows={lines} rowKey={lostKey} className={`${FIXED} max-sm:hidden [&_th:nth-child(3)]:w-20`} columns={[
    { key: 'what', label: 'What', primary: true, cell: line => <span className="flex flex-col"><span>{word(KIND, line.kind)}</span><span className="text-xs text-muted-foreground md:hidden">For: {lostFor(line)}</span></span> },
    { key: 'for', label: 'For', hideBelow: 'md', cell: lostFor },
    { key: 'count', label: 'Alerts', align: 'right', cell: line => line.count },
    { key: 'latest', label: 'Latest', muted: true, cell: line => <LocalTime iso={line.latest} format="dayTime" /> },
    { key: 'why', label: 'Why', cell: lostWhy },
    { key: 'look', label: 'Look at', cell: line => { const page = lookAt(line); return page ? <Link href={page.href} className="font-medium text-primary underline underline-offset-2">{page.label}<span className="sr-only">: {word(KIND, line.kind)}</span></Link> : '—'; } },
  ]} />
    <ul aria-label={caption} className="divide-y divide-border border-t border-border sm:hidden">{lines.map(line => { const page = lookAt(line); return <li key={lostKey(line)} className="flex flex-col items-start gap-1 px-4 py-3">
      <span className="flex w-full items-start justify-between gap-3 text-sm font-medium"><span className="min-w-0">{word(KIND, line.kind)}</span><span className="shrink-0">{line.count} {line.count === 1 ? 'alert' : 'alerts'}</span></span>
      <span className="text-xs text-muted-foreground">{lostWhy(line)}</span>
      <span className="text-xs text-muted-foreground">For: {lostFor(line)} · latest <span className="whitespace-nowrap"><LocalTime iso={line.latest} format="dayTime" /></span></span>
      {page && <Button asChild size="sm" variant="outline" className="h-11"><Link href={page.href}>Open {page.label}<span className="sr-only">: {word(KIND, line.kind)}</span></Link></Button>}
    </li>; })}</ul></>;
}
function ProblemRows({ items }: { items: ReturnType<typeof problems> }) {
  return <dl className="divide-y divide-border border-t border-border">{items.map(item => <div key={item.key} className="space-y-1 px-4 py-3 text-sm sm:px-5">
    <dt className="font-medium">{item.title}</dt>
    <dd className="text-muted-foreground">{item.means}</dd>
    <dd><span className="font-medium">What to do: </span>{item.todo}</dd>
  </div>)}</dl>;
}

/**
 * Section 67 part 2: messages the workspace couldn't deliver (what, which outbox, to whom as a role or a group, why), the
 * background jobs' last runs and what is set up. Try again sends a staff alert or applicant update again, once, through its
 * usual sender (refused while its channel isn't set up); its dialog says first whether it would fail again (section 93). Section 90: each job's state is the API's (Failing, Late, No longer set
 * up, Off…), what needs a look comes first and is named in the banner, and no list grows without a limit.
 */
export function SystemHealthPage({ data }: { data: SystemHealth }) {
  const router = useRouter(), toast = useToast();
  const [retry, setRetry] = useState<Message | null>(null), [pending, setPending] = useState(false), [error, setError] = useState('');
  // The line and its button go away once it is put back, so the focus goes to the card's title; after Cancel the dialog gives it back to the button.
  const messagesTitle = useRef<HTMLHeadingElement>(null), putBack = useRef(false);
  useEffect(() => { if (!retry && putBack.current) { putBack.current = false; messagesTitle.current?.focus(); } }, [retry]);
  async function confirm() {
    if (!retry) return;
    setPending(true); setError('');
    try {
      await mutate('system-health/retry', 'POST', { outbox: retry.outbox, id: retry.id });
      toast({ title: 'Put back to send', description: 'It goes within a few minutes. If it fails again, it shows here.' });
      putBack.current = true; setRetry(null); router.refresh();
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Request failed'); }
    finally { setPending(false); }
  }
  const top = banner(data), { first, rest, more } = splitJobs(data.jobs), help = problems(data), lost = data.reachedNobody ?? [], total = data.counts.failed + data.counts.stuck;
  const lines = splitMessages(data), waits = !!data.waiting?.length;
  const order = waits ? `: ${data.counts.stuck ? 'stuck and waiting ones' : 'waiting ones'} first, then the newest. Waiting ones are one line for each kind.` : `, ${data.counts.stuck ? 'stuck ones first, then the newest' : 'newest first'}.`;
  // See background jobs, and Needs you's row, land on the card's title, below the top bar.
  const jobsTitle = useRef<HTMLHeadingElement>(null), lostTitle = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (window.location.hash === '#background-jobs') jobsTitle.current?.focus({ preventScroll: true }); }, []);
  const waitsFor = (waiting: NonNullable<MessageLine['waiting']>) => { const missing = waitsForSetup(waiting, data.setup); return missing ? WAITING_HELP[missing].title : 'Goes by itself'; };
  const toWhom = ({ message, waiting }: MessageLine) => (message ? TO[message.to] : (waiting.count > 1 && TO_MANY[waiting.to]) || TO[waiting.to]) ?? 'Recorded recipient';
  // One message, or (section 93) one line for each kind that waits over an hour: nobody can act on a single one of those.
  const lineKey = ({ message, waiting }: MessageLine) => message ? `${message.outbox}-${message.id}` : `${waiting.outbox}-${waiting.kind}-${waiting.to}-${waiting.channel}`;
  const lineBadge = ({ message, waiting }: MessageLine) => waiting ? <Badge label={`${waiting.count} waiting`} tone="warning" /> : message.status === 'SENDING' ? <Badge label="Stuck sending" tone="warning" /> : <Badge label="Not delivered" tone={isTurnedOff(message) ? 'neutral' : 'danger'} />;
  const why = ({ message }: MessageLine) => message && message.status !== 'SENDING' ? <span className="text-xs text-muted-foreground">{whyWords(whyFailed(message))}</span> : null;
  const from = (line: MessageLine) => { const { outbox, channel } = line.message ?? line.waiting; return `${OUTBOX[outbox] ?? outbox} · ${channel === 'EMAIL' ? 'Email' : 'Telegram'}`; };
  // On a phone there is no column title over it, so the line names what isn't offered.
  const action = ({ message, waiting }: MessageLine, phone = false) => message?.canRetry ? <Button size="sm" variant="outline" className="max-sm:h-11" onClick={() => { setRetry(message); setError(''); }}>Try again<span className="sr-only">: {word(KIND, message.kind)}, {TO[message.to] ?? 'Recorded recipient'}, <LocalTime iso={message.createdAt} format="dayTime" /></span></Button>
    : phone && message ? notRetried(message) && <span className="text-xs text-muted-foreground">Try again: {notRetried(message)!.replace(/^./, first => first.toLowerCase())}</span>
    : <span className="text-xs text-muted-foreground">{waiting ? waitsFor(waiting) : notRetried(message) ?? '—'}</span>;
  const messageRows = (rows: MessageLine[], caption: string) => <><Table caption={caption} rows={rows} rowKey={lineKey} className={`${FIXED} max-sm:hidden`} columns={[
    { key: 'when', label: 'When', muted: true, cell: ({ message, waiting }) => message ? <LocalTime iso={message.createdAt} format="dayTime" /> : <>Since <LocalTime iso={waiting.since} format="dayTime" /></> },
    { key: 'what', label: 'What', primary: true, cell: line => <span className="flex flex-col"><span>{word(KIND, (line.message ?? line.waiting).kind)}</span><span className="text-xs text-muted-foreground">{from(line)}<span className="md:hidden"> · To: {toWhom(line)}</span></span></span> },
    { key: 'to', label: 'To', hideBelow: 'md', cell: toWhom },
    { key: 'why', label: 'Why', cell: line => <span className="flex flex-col items-start">{lineBadge(line)}{why(line)}</span> },
    { key: 'action', label: 'Try again', cell: line => action(line) },
  ]} />
    <ul aria-label={caption} className="divide-y divide-border border-t border-border sm:hidden">{rows.map(line => <li key={lineKey(line)} className="flex flex-col items-start gap-1 px-4 py-3">
      <span className="flex w-full items-start justify-between gap-3 text-sm font-medium"><span className="min-w-0">{word(KIND, (line.message ?? line.waiting).kind)}</span><span className="shrink-0">{lineBadge(line)}</span></span>
      {why(line)}
      <span className="text-xs text-muted-foreground">To: {toWhom(line)} · {line.waiting && 'since '}<span className="whitespace-nowrap"><LocalTime iso={line.message?.createdAt ?? line.waiting?.since ?? null} format="dayTime" /></span></span>
      <span className="text-xs text-muted-foreground">{from(line)}</span>
      {action(line, true)}
    </li>)}</ul></>;
  const advice = retry && retryAdvice(retry.channel, data);
  return <div className="space-y-6">
    <Alert tone={top.tone} title={top.title}><p>{top.text}</p>
      {(top.jobs || top.lost) && <div className="mt-2 flex flex-wrap gap-2">
        {top.jobs && <Button asChild size="sm" variant="outline" className="max-sm:h-11"><a href="#background-jobs">See background jobs<ArrowDown aria-hidden="true" className="size-4" /></a></Button>}
        {top.lost && <Button asChild size="sm" variant="outline" className="max-sm:h-11"><a href="#reached-nobody">See these alerts<ArrowDown aria-hidden="true" className="size-4" /></a></Button>}</div>}</Alert>
    <Card>
      <CardHeader headingRef={messagesTitle} headingId="messages-not-delivered" title="Messages not delivered" description={`The last 30 days${order}${total > data.messages.length ? ` Only the first ${data.messages.length} of ${total} that failed or are stuck are listed here.` : ''} Try again is offered once, within a week, for staff alerts and applicant updates; never for announcements, Safety reminders or groups.`} />
      {lines.first.length ? <div className="mt-3">{messageRows(lines.first, 'Messages not delivered')}
        {lines.rest.length > 0 && <ShowMore more={lines.more} fewer="Show fewer messages">{messageRows(lines.rest, 'More messages not delivered')}</ShowMore>}</div>
        : <p className="px-4 pb-4 pt-3 text-sm text-muted-foreground sm:px-5 sm:pb-5">No message failed or is waiting.</p>}
    </Card>
    {lost.length > 0 && <Card>
      <CardHeader headingRef={lostTitle} headingId="reached-nobody" title="Alerts that reached nobody" description="The last 7 days. These aren’t sent later, so look at each one’s page." />
      <div className="mt-3"><LostRows lines={lost.slice(0, LOST_SHOWN)} caption="Alerts that reached nobody" />
        {lost.length > LOST_SHOWN && <ShowMore more={`Show ${lost.length - LOST_SHOWN} more`}><LostRows lines={lost.slice(LOST_SHOWN)} caption="More alerts that reached nobody" /></ShowMore>}</div>
    </Card>}
    <div className="grid items-start gap-6 xl:grid-cols-5">
      <Card className="xl:col-span-3">
        <CardHeader headingRef={jobsTitle} headingId="background-jobs" title="Background jobs" description="What needs a look comes first. Finished means the run ended, even if it failed or had nothing to do." />
        <div className="mt-3">{first.length ? <JobRows jobs={first} setup={data.setup} caption="Background jobs" /> : <p className="border-t border-border px-4 py-4 text-sm text-muted-foreground sm:px-5">No job needs a look.</p>}
          {rest.length > 0 && <ShowMore more={more} fewer="Show fewer jobs"><JobRows jobs={rest} setup={data.setup} caption="Other background jobs" /></ShowMore>}</div>
      </Card>
      <div className="space-y-6 xl:col-span-2">
      {help.length > 0 && <Card>
        <CardHeader title="What these problems mean" description="Each problem once, with what to do." />
        <div className="mt-3"><ProblemRows items={help.slice(0, PROBLEMS_SHOWN)} />
          {help.length > PROBLEMS_SHOWN && <ShowMore more={`Show ${help.length - PROBLEMS_SHOWN} more ${help.length - PROBLEMS_SHOWN === 1 ? 'problem' : 'problems'}`} fewer="Show fewer problems"><ProblemRows items={help.slice(PROBLEMS_SHOWN)} /></ShowMore>}</div>
      </Card>}
      <Card>
        <CardHeader title="Set up" description="Shown only here, to administrators; the public health check shows none of it." />
        <dl className="mt-3 grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-2 border-t border-border px-4 pb-4 pt-3 text-sm [overflow-wrap:anywhere] sm:px-5 sm:pb-5">
          <dt className="text-muted-foreground">File storage</dt><dd>{data.setup.storage === 'gcs' ? 'Google Cloud Storage' : data.setup.storage === 'local' ? 'This computer (development)' : 'Not set up'}</dd>
          <dt className="text-muted-foreground">Email</dt><dd>{!data.setup.email ? 'Not set up' : data.setup.emailStaffCodes === false ? 'Set up, but not for staff sign-in codes' : 'Set up'}</dd>
          <dt className="text-muted-foreground">Telegram bot</dt><dd>{data.setup.telegram ? 'Set up' : 'Not set up'}</dd>
          <dt className="text-muted-foreground">Claude</dt><dd>{!data.setup.claude ? 'Not connected' : data.claude?.on ? `On · ${data.claude.asked} of ${data.claude.monthlyLimit} this month` : 'Connected, off'}</dd>
          {data.setup.google !== undefined && <><dt className="text-muted-foreground">Google Workspace</dt><dd>{!data.setup.google ? 'Not connected' : data.setup.googleChecks ? 'Read-only checks on' : 'Connected, checks off'}</dd></>}
          <dt className="text-muted-foreground">Database</dt><dd>PostgreSQL {data.database.version}</dd>
          <dt className="text-muted-foreground">Latest migration</dt><dd className="break-all">{data.database.migration ?? '—'}</dd>
        </dl>
      </Card>
      </div>
    </div>
    {retry && <Dialog open size="sm" onClose={() => setRetry(null)} busy={pending} protectChanges={false} title="Try this message again?"
      description={advice?.state === 'OFF' ? advice.first : `${advice ? `${advice.first} ` : ''}It is put back to send, with up to 5 tries, to the person’s current email or Telegram. If the workspace sees it is no longer needed, it is dropped. You can do this once.`}
      closeLabel={advice?.state === 'OFF' ? 'Close' : undefined} actions={advice?.state !== 'OFF' && <Button disabled={pending} onClick={() => void confirm()}>{pending ? 'Saving…' : 'Try again'}</Button>}>
      <div className="space-y-4">
        <DescriptionList layout="rows" items={[{ label: 'What', value: word(KIND, retry.kind) }, { label: 'To', value: TO[retry.to] ?? 'Recorded recipient' }, { label: 'Why it failed', value: whyWords(whyFailed(retry)) }]} />
        {advice && <Alert tone={advice.state === 'REFUSED' ? 'info' : 'warning'} title={advice.title}>{advice.todo}</Alert>}
        <Notice message={error} error />
      </div>
    </Dialog>}
  </div>;
}
