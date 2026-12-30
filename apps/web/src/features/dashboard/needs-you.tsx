import { Fragment } from 'react';
import Link from 'next/link';
import { AlertTriangle, CalendarClock, KeyRound, Lock, Mail, Pause, PhoneOff, Send, ServerOff, Trash2 } from 'lucide-react';
import { followUpTitle } from '@/features/it/follow-up-words';
import { taskHref } from '@/features/it/task-href';
import { lockRows } from '@/features/users/lock-words';
import { missingTwoStep, NEEDS_ATTENTION_HREF } from '@/features/users/people-list';
import { JOBS_ROW, type Line, needsYouJobs, needsYouText, placeJobsRow, undeliveredRows } from '@/features/health/job-view';
import type { NeedsYou as NeedsYouData, NeedsYouJobs, StaffSecurity } from '@/lib/api-schemas';
import { accountRows } from './account-rows';
import { Card, CardHeader } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { LocalTime } from '@/components/ui/local-time';
import { ShowMore } from '@/components/ui/show-more';
import { dayLabel } from '@/lib/navigation';

const OUTBOX: Record<string, string> = { STAFF: 'Staff alerts', APPLICANT: 'Applicant updates', GROUPS: 'Telegram groups', SAFETY: 'Safety reminders', ANNOUNCEMENTS: 'Announcements' };
const TASK: Record<string, string> = { HELP: 'Help request', SETUP: 'Setup', REMOVAL: 'Removal', SIGN_IN: 'Team lead sign-in', SUSPEND: 'Suspend for leave', RESTORE: 'Restore after leave', CLOSE_ACCOUNT: 'Close account', MOVE_ACCOUNTS: 'New accounts', SEAT: 'Load board seat' };
export type Row = { key: string; tone: 'danger' | 'warning' | 'info'; icon: typeof Lock; title: string; detail: string | Line[]; href: string; action: string };

/**
 * Section 67's Needs you rows: background jobs that need a look (section 90, administrators), overdue and due-today IT work, accounts of people who left (section 99), blocked tasks, messages that failed or are stuck (administrators),
 * and security problems (administrators). Most urgent first; each row opens what it names. Without data (IT's list couldn't be
 * read) only the jobs' own row is left.
 */
export function needsYouRows(data: NeedsYouData | null, security: StaffSecurity | null, left: Parameters<typeof accountRows>[0] | null, backgroundJobs: NeedsYouJobs['jobs'] = [], waits: NeedsYouJobs['waiting'] = []): Row[] {
  const rows: Row[] = [], jobs = needsYouJobs(backgroundJobs), accounts = accountRows(left ?? { google: 0, ringcentral: 0, byHand: 0 });
  const jobsRow: Row | null = jobs && { key: JOBS_ROW, tone: jobs.urgent ? 'danger' : 'warning', icon: ServerOff, title: jobs.title, detail: jobs.detail, href: '/system-health#background-jobs', action: 'Open System health' };
  if (!data) return jobsRow ? [jobsRow] : [];
  for (const task of data.tasks.filter(task => task.overdue)) rows.push({ key: task.id, tone: 'danger', icon: AlertTriangle, title: `${TASK[task.kind] ?? 'IT task'} ${task.overdueDays ?? 1} day${task.overdueDays === 1 ? '' : 's'} overdue: ${task.name ?? 'someone'}`, detail: `Was due ${task.dueDay ? dayLabel(task.dueDay) : 'earlier'}`, href: taskHref(task), action: 'Open' });
  // Section 74: possible requests from group messages waiting for IT to decide; an urgent one past its hour is overdue.
  if (data.possible?.count) rows.push({ key: 'possible', tone: data.possible.overdue ? 'danger' : 'warning', icon: data.possible.overdue ? AlertTriangle : CalendarClock,
    title: `${data.possible.count} possible ${data.possible.count === 1 ? 'request' : 'requests'} from group messages to decide${data.possible.overdue ? `, ${data.possible.overdue} urgent overdue` : data.possible.urgent ? `, ${data.possible.urgent} urgent` : ''}`,
    detail: 'Create a request, add it to their open one, or mark it not IT’s', href: '/it/tasks?view=help', action: 'Open' });
  // Section 92 slice 3: after wrong codes first, then after 20 wrong passwords.
  for (const row of lockRows(security?.people ?? [])) rows.push({ ...row, tone: 'danger', icon: Lock, href: '/staff-security', action: 'Open Security' });
  // Accounts still on for people who left (section 99; RingCentral since section 85).
  for (const row of accounts.on) rows.push({ ...row, tone: 'danger', icon: row.key === 'rc-left' ? PhoneOff : Mail });
  // Section 71 part B: follow-ups after removals, from their day (someone back first).
  for (const followUp of data.followUps ?? []) rows.push(followUp.kind === 'DELETE_NOW' ? { key: `fu-${followUp.id}`, tone: followUp.transferStatus === 'FAILED' ? 'danger' : 'warning', icon: followUp.transferStatus === 'FAILED' ? AlertTriangle : Trash2,
    title: followUp.transferStatus === 'FAILED' ? `The transfer for ${followUp.name ?? followUp.email} failed: nothing was deleted` : `Delete now: ${followUp.name ?? followUp.email}’s files were moved to ${followUp.transferToName ?? 'the manager'}`,
    detail: `${followUp.transferStatus === 'FAILED' ? 'Google stopped' : 'Transfer finished'}${followUp.transferDoneAt ? ` ${dayLabel(followUp.transferDoneAt.slice(0, 10), false)}` : ''} · ${followUp.transferStatus === 'FAILED' ? 'account still suspended with all its files' : 'account suspended in /Leavers'}`, href: `/it/tasks/removals/${followUp.removalId}`, action: 'Open removal' }
    : { key: `fu-${followUp.id}`, tone: 'warning', icon: Mail, title: `${followUpTitle(followUp)} for ${followUp.email}`,
    detail: followUp.returnedAt ? `${followUp.name ?? 'They'} came back · the rule still sends their mail to ${followUp.forwardToName ?? 'the manager'}` : `${followUp.name ?? 'Someone who left'} · due ${dayLabel(followUp.dueOn)}`, href: `/it/tasks/removals/${followUp.removalId}`, action: 'Open removal' });
  for (const task of data.tasks.filter(task => !task.overdue && task.dueDay && task.status !== 'BLOCKED')) rows.push({ key: task.id, tone: 'warning', icon: CalendarClock, title: `Due today: ${TASK[task.kind] ?? 'IT task'} for ${task.name ?? 'someone'}`, detail: 'Due by the end of today', href: taskHref(task), action: 'Open' });
  for (const task of data.tasks.filter(task => !task.overdue && task.status === 'BLOCKED')) rows.push({ key: task.id, tone: 'warning', icon: Pause, title: `Blocked: ${TASK[task.kind] ?? 'IT task'} for ${task.name ?? 'someone'}`, detail: task.dueDay ? `Due ${dayLabel(task.dueDay)}` : 'Waiting on someone else', href: taskHref(task), action: 'Open' });
  for (const row of accounts.byHand) rows.push({ ...row, tone: 'warning', icon: KeyRound });
  const work = rows.length;
  for (const { key, outbox, parts } of undeliveredRows(data.messages ?? [], waits)) rows.push({ key, tone: 'warning', icon: Send, title: `${OUTBOX[outbox] ?? outbox}: ${parts.join(', ')}`, detail: 'Messages the workspace sends by itself', href: '/system-health', action: 'Open System health' });
  // Section 75: an MC's Google key to replace: Google refused it, or its 90 days end within 14 days (administrators).
  for (const key of data.googleKeys ?? []) rows.push({ key: `gkey-${key.id}`, tone: key.keyRefusedAt ? 'danger' : 'warning', icon: key.keyRefusedAt ? AlertTriangle : KeyRound,
    title: `Replace the Google key for ${key.mcName}`, detail: key.keyRefusedAt ? `Google refused it, so ${key.domain} is checked by hand until a new key passes the test` : `Its 90 days end ${dayLabel(key.replaceBy.slice(0, 10), false)} · ${key.domain}`,
    href: `/settings/google/${key.id}`, action: 'Open connection' });
  const missing = security?.people.filter(missingTwoStep) ?? [];
  if (missing.length) rows.push({ key: 'mfa', tone: 'info', icon: KeyRound, title: `${missing.length} ${missing.length === 1 ? 'person is' : 'people are'} required to use two-step verification and ${missing.length === 1 ? 'hasn’t' : 'haven’t'} set it up`, detail: missing.map(person => `${person.firstName} ${person.lastName}`).join(', '), href: NEEDS_ATTENTION_HREF, action: 'Open Security' });
  return placeJobsRow(rows, jobsRow, !!jobs?.urgent, work);
}

const tone = { danger: 'text-danger', warning: 'text-warning', info: 'text-info' };
function NeedsYouRow({ row }: { row: Row }) {
  // On a phone the button goes under the text, so neither is squeezed (section 90).
  return <li className="flex gap-3 px-4 py-3 sm:items-center sm:px-5">
    <row.icon aria-hidden="true" className={`size-5 shrink-0 ${tone[row.tone]}`} />
    <div className="min-w-0 flex-1 sm:flex sm:items-center sm:gap-3">
      <div className="min-w-0 flex-1"><p className="text-sm font-medium">{row.title}</p><p className="text-[13px] leading-5 text-muted-foreground">{typeof row.detail === 'string' ? row.detail
        : row.detail.map((line, index) => <Fragment key={line.text}>{index > 0 && ' · '}{line.text}{line.iso && <> <LocalTime iso={line.iso} format="when" /></>}</Fragment>)}</p></div>
      <Button asChild size="sm" variant="outline" className="max-sm:mt-2 max-sm:h-11"><Link href={row.href}>{row.action}<span className="sr-only">: {row.title}</span></Link></Button>
    </div>
  </li>;
}

/**
 * The Needs you card (AdminItHomeScreen): the most urgent rows first and, past `cap`, the rest behind "Show N more", so a long
 * backlog never pushes the rest of the home page out of sight (UX review of staging, item 2).
 */
export function NeedsYouCard({ rows, jobs, loaded = true, cap = 8 }: { rows: Row[]; jobs?: number; loaded?: boolean; cap?: number }) {
  const first = rows.slice(0, cap), rest = rows.slice(cap);
  return <Card>
    <CardHeader title="Needs you" description={needsYouText(rows, jobs, loaded)} />
    {rows.length > 0 ? <ul className="mt-3 divide-y divide-border border-t border-border">{first.map(row => <NeedsYouRow key={row.key} row={row} />)}</ul> : <div className="pb-4 sm:pb-5" />}
    {rest.length > 0 && <ShowMore more={`Show ${rest.length} more`}>
      <ul className="divide-y divide-border border-t border-border">{rest.map(row => <NeedsYouRow key={row.key} row={row} />)}</ul>
    </ShowMore>}
  </Card>;
}
