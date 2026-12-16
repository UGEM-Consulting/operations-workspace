'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Alert, Notice } from '@/components/ui/alert';
import { Table } from '@/components/ui/table';
import { Badge } from '@/components/ui/status-badge';
import { LocalTime } from '@/components/ui/local-time';
import { useToast } from '@/components/ui/toast';
import { mutate } from '@/lib/client-api';
import type { SystemHealth } from '@/lib/api-schemas';
import { FAILURE_HELP, JOB, KIND, OUTBOX, TO, WHY } from './words';

type Message = SystemHealth['messages'][number];
const word = (map: Record<string, string>, key: string | null) => (key ? map[key] ?? key.replace(/_/g, ' ').toLowerCase() : '—');

/**
 * Section 67 part 2: messages the workspace couldn't deliver (what, which outbox, to whom as a role or a group, why), the
 * background jobs' last runs and what is set up. Try again sends a staff alert or applicant update again, once, through its
 * usual sender (refused while its channel isn't set up).
 */
export function SystemHealthPage({ data }: { data: SystemHealth }) {
  const router = useRouter(), toast = useToast();
  const [retry, setRetry] = useState<Message | null>(null), [pending, setPending] = useState(false), [error, setError] = useState('');
  async function confirm() {
    if (!retry) return;
    setPending(true); setError('');
    try {
      await mutate('system-health/retry', 'POST', { outbox: retry.outbox, id: retry.id });
      toast({ title: 'Sent again', description: 'It went to its usual sender now. If it fails again, it shows here once more.' });
      setRetry(null); router.refresh();
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Request failed'); }
    finally { setPending(false); }
  }
  const failingJobs = data.jobs.filter(job => job.lastFailedAt && (!job.lastOkAt || job.lastFailedAt > job.lastOkAt));
  // Section 68 part 4: each failure code on the page once, with its fixed words on what it means and what to do.
  const codes = [...new Set([...data.messages.filter(row => row.status !== 'SENDING').map(row => row.failureCode), ...failingJobs.map(job => job.failureCode)])].flatMap(code => code && Object.hasOwn(FAILURE_HELP, code) ? [code] : []);
  return <div className="space-y-6">
    {data.counts.failed + data.counts.stuck === 0 && failingJobs.length === 0
      ? <Alert tone="success" title="Everything is working"><p>No undelivered messages in the last 30 days, and every background job’s last run worked.</p></Alert>
      : <Alert tone="warning" title={[data.counts.failed ? `${data.counts.failed} not delivered in the last 30 days` : '', data.counts.stuck ? `${data.counts.stuck} stuck sending` : '', failingJobs.length ? `${failingJobs.length} background ${failingJobs.length === 1 ? 'job' : 'jobs'} failing` : ''].filter(Boolean).join(' · ')}>
        <p>Message text isn’t kept, so only what each was, who it was for and why it failed are shown.</p></Alert>}
    <Card>
      <CardHeader title="Messages not delivered" description="The last 30 days, newest first. Try again is offered once, within a week, for staff alerts and applicant updates; never for announcements, Safety reminders or groups." />
      {data.messages.length ? <Table caption="Messages not delivered" rows={data.messages} rowKey={row => `${row.outbox}-${row.id}`} className="mt-3 border-t border-border" columns={[
        { key: 'when', label: 'When', nowrap: true, muted: true, cell: row => <LocalTime iso={row.createdAt} format="datetime" /> },
        { key: 'what', label: 'What', primary: true, cell: row => <span className="flex flex-col"><span>{word(KIND, row.kind)}</span><span className="text-xs text-muted-foreground">{OUTBOX[row.outbox] ?? row.outbox} · {row.channel === 'EMAIL' ? 'Email' : 'Telegram'}</span></span> },
        { key: 'to', label: 'To', hideBelow: 'md', cell: row => TO[row.to] ?? 'Recorded recipient' },
        { key: 'why', label: 'Why', cell: row => row.status === 'SENDING' ? <Badge label="Stuck sending" tone="warning" /> : <span className="flex flex-col"><Badge label="Not delivered" tone="danger" /><span className="text-xs text-muted-foreground">{word(WHY, row.failureCode)}</span></span> },
        { key: 'action', label: 'Try again', cell: row => row.canRetry ? <Button size="sm" variant="outline" onClick={() => { setRetry(row); setError(''); }}>Try again</Button>
          : <span className="text-xs text-muted-foreground">{row.retriedAt ? 'Tried again already' : row.outbox === 'STAFF' || row.outbox === 'APPLICANT' ? row.status === 'FAILED' ? 'Too old, or no longer applies' : '—' : 'Not offered'}</span> },
      ]} /> : <p className="px-4 pb-4 pt-3 text-sm text-muted-foreground sm:px-5 sm:pb-5">Nothing undelivered.</p>}
    </Card>
    {codes.length > 0 && <Card>
      <CardHeader title="What these failures mean" description="Written once for each failure code, with what to do. No Claude." />
      <dl className="mt-3 divide-y divide-border border-t border-border">{codes.map(code => <div key={code} className="space-y-1 px-4 py-3 text-sm sm:px-5">
        <dt className="font-medium">{word(WHY, code)}</dt>
        <dd className="text-muted-foreground">{FAILURE_HELP[code].means}</dd>
        <dd><span className="font-medium">What to do: </span>{FAILURE_HELP[code].todo}</dd>
      </div>)}</dl>
    </Card>}
    <div className="grid gap-6 lg:grid-cols-2">
      <Card>
        <CardHeader title="Background jobs" description="When each last ran on any server. A run with nothing to do doesn’t change whether it’s working." />
        <Table caption="Background jobs" rows={data.jobs} rowKey={job => `${job.job}:${job.domain ?? ''}`} className="mt-3 border-t border-border" columns={[
          { key: 'job', label: 'Job', primary: true, cell: job => <span className="flex flex-col"><span>{job.mcName ? `${JOB[job.job]?.label ?? job.job}: ${job.mcName}` : JOB[job.job]?.label ?? job.job}</span><span className="text-xs text-muted-foreground">{JOB[job.job]?.every}</span></span> },
          { key: 'last', label: 'Last run', nowrap: true, muted: true, cell: job => job.lastRunAt ? <LocalTime iso={job.lastRunAt} format="datetime" /> : 'Not yet recorded' },
          { key: 'state', label: 'State', cell: job => !job.lastRunAt ? <Badge label="Not recorded" tone="neutral" /> : !job.lastOkAt && !job.lastFailedAt ? <Badge label="Nothing to do yet" tone="neutral" /> : failingJobs.includes(job)
            ? <span className="flex flex-col"><Badge label="Failing" tone="danger" /><span className="text-xs text-muted-foreground">{word(WHY, job.failureCode)}</span></span> : <Badge label="Working" tone="success" /> },
        ]} />
      </Card>
      <Card>
        <CardHeader title="Set up" description="Shown only here, to administrators; the public health check shows none of it." />
        <dl className="mt-3 grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-2 border-t border-border px-4 pb-4 pt-3 text-sm [overflow-wrap:anywhere] sm:px-5 sm:pb-5">
          <dt className="text-muted-foreground">File storage</dt><dd>{data.setup.storage === 'gcs' ? 'Google Cloud Storage' : data.setup.storage === 'local' ? 'This computer (development)' : 'Not set up'}</dd>
          <dt className="text-muted-foreground">Email</dt><dd>{data.setup.email ? 'Set up' : 'Not set up'}</dd>
          <dt className="text-muted-foreground">Telegram bot</dt><dd>{data.setup.telegram ? 'Set up' : 'Not set up'}</dd>
          <dt className="text-muted-foreground">Claude</dt><dd>{!data.setup.claude ? 'Not connected' : data.claude?.on ? `On · ${data.claude.asked} of ${data.claude.monthlyLimit} this month` : 'Connected, off'}</dd>
          {data.setup.google !== undefined && <><dt className="text-muted-foreground">Google Workspace</dt><dd>{!data.setup.google ? 'Not connected' : data.setup.googleChecks ? 'Read-only checks on' : 'Connected, checks off'}</dd></>}
          <dt className="text-muted-foreground">Database</dt><dd>PostgreSQL {data.database.version}</dd>
          <dt className="text-muted-foreground">Latest migration</dt><dd className="break-all">{data.database.migration ?? '—'}</dd>
        </dl>
      </Card>
    </div>
    {retry && <Dialog open size="sm" onClose={() => setRetry(null)} busy={pending} protectChanges={false} title="Try this message again?"
      description="It is sent again now through its usual sender, with its usual 5 tries. Whoever it is for is checked again first. This can be done once."
      actions={<Button disabled={pending} onClick={() => void confirm()}>{pending ? 'Saving…' : 'Try again'}</Button>}>
      <div className="space-y-2 text-sm"><p>{word(KIND, retry.kind)} · {TO[retry.to] ?? 'Recorded recipient'}</p><Notice message={error} error /></div>
    </Dialog>}
  </div>;
}
