import { Fragment } from 'react';
import Link from 'next/link';
import { AlertTriangle, CalendarClock, KeyRound, Lock, Mail, Pause, PhoneOff, Send, ServerOff, Trash2 } from 'lucide-react';
import { followUpTitle } from '@/features/it/follow-up-words';
import { taskHref } from '@/features/it/task-href';
import { type Line, needsYouJobs } from '@/features/health/job-view';
import type { NeedsYou as NeedsYouData, NeedsYouJobs, StaffSecurity } from '@/lib/api-schemas';
import { Card, CardHeader } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { LocalTime } from '@/components/ui/local-time';
import { ShowMore } from '@/components/ui/show-more';
import { dayLabel } from '@/lib/navigation';

const OUTBOX: Record<string, string> = { STAFF: 'Staff alerts', APPLICANT: 'Applicant updates', GROUPS: 'Telegram groups', SAFETY: 'Safety reminders', ANNOUNCEMENTS: 'Announcements' };
const TASK: Record<string, string> = { HELP: 'Help request', SETUP: 'Setup', REMOVAL: 'Removal', SIGN_IN: 'Team lead sign-in', SUSPEND: 'Suspend for leave', RESTORE: 'Restore after leave', CLOSE_ACCOUNT: 'Close account', MOVE_ACCOUNTS: 'New accounts', SEAT: 'Load board seat' };
/** The row for background jobs (section 90): it leads the card's text while it is on top, and the morning plan never gets it. */
export const JOBS_ROW = 'jobs';
export type Row = { key: string; tone: 'danger' | 'warning' | 'info'; icon: typeof Lock; title: string; detail: string | Line[]; href: string; action: string };

/**
 * Section 67's Needs you rows: background jobs that need a look (section 90, administrators), overdue and due-today IT work, blocked tasks, messages that failed or are stuck (administrators),
 * and security problems (administrators). Most urgent first; each row opens what it names.
 */
export function needsYouRows(data: NeedsYouData, security: StaffSecurity | null, leftInRingCentral = 0, backgroundJobs: NeedsYouJobs['jobs'] = []): Row[] {
  const rows: Row[] = [], jobs = needsYouJobs(backgroundJobs);
  const jobsRow: Row[] = jobs ? [{ key: JOBS_ROW, tone: jobs.urgent ? 'danger' : 'warning', icon: ServerOff, title: jobs.title, detail: jobs.detail, href: '/system-health#background-jobs', action: 'Open System health' }] : [];
  // First: a stopped job can be why the rest of the list looks empty. Keeping records alone waits with the messages below.
  if (jobs?.urgent) rows.push(...jobsRow);
  for (const task of data.tasks.filter(task => task.overdue)) rows.push({ key: task.id, tone: 'danger', icon: AlertTriangle, title: `${TASK[task.kind] ?? 'IT task'} ${task.overdueDays ?? 1} day${task.overdueDays === 1 ? '' : 's'} overdue: ${task.name ?? 'someone'}`, detail: `Was due ${task.dueDay ? dayLabel(task.dueDay) : 'earlier'}`, href: taskHref(task), action: 'Open' });
  // Section 74: possible requests from group messages waiting for IT to decide; an urgent one past its hour is overdue.
  if (data.possible?.count) rows.push({ key: 'possible', tone: data.possible.overdue ? 'danger' : 'warning', icon: data.possible.overdue ? AlertTriangle : CalendarClock,
    title: `${data.possible.count} possible ${data.possible.count === 1 ? 'request' : 'requests'} from group messages to decide${data.possible.overdue ? `, ${data.possible.overdue} urgent overdue` : data.possible.urgent ? `, ${data.possible.urgent} urgent` : ''}`,
    detail: 'Create a request, add it to their open one, or mark it not IT’s', href: '/it/tasks?view=help', action: 'Open' });
  for (const person of security?.people.filter(person => person.lockedUntil) ?? []) rows.push({ key: `lock-${person.id}`, tone: 'danger', icon: Lock, title: `Locked out after wrong codes: ${person.firstName} ${person.lastName}`, detail: 'Unlock after checking with them', href: '/staff-security', action: 'Open Security' });
  // Section 85: leavers whose RingCentral user is still enabled (Compared with RingCentral, that list).
  if (leftInRingCentral) rows.push({ key: 'rc-left', tone: 'danger', icon: PhoneOff, title: `${leftInRingCentral} ${leftInRingCentral === 1 ? 'number' : 'numbers'} still enabled in RingCentral for people who left`, detail: 'They may still be able to call and text. Disable the user in the Admin Portal.', href: '/it/accounts-register/ringcentral?what=left', action: 'Open' });
  // Section 71 part B: follow-ups after removals, from their day (someone back first).
  for (const followUp of data.followUps ?? []) rows.push(followUp.kind === 'DELETE_NOW' ? { key: `fu-${followUp.id}`, tone: followUp.transferStatus === 'FAILED' ? 'danger' : 'warning', icon: followUp.transferStatus === 'FAILED' ? AlertTriangle : Trash2,
    title: followUp.transferStatus === 'FAILED' ? `The transfer for ${followUp.name ?? followUp.email} failed: nothing was deleted` : `Delete now: ${followUp.name ?? followUp.email}’s files were moved to ${followUp.transferToName ?? 'the manager'}`,
    detail: `${followUp.transferStatus === 'FAILED' ? 'Google stopped' : 'Transfer finished'}${followUp.transferDoneAt ? ` ${dayLabel(followUp.transferDoneAt.slice(0, 10), false)}` : ''} · ${followUp.transferStatus === 'FAILED' ? 'account still suspended with all its files' : 'account suspended in /Leavers'}`, href: `/it/tasks/removals/${followUp.removalId}`, action: 'Open removal' }
    : { key: `fu-${followUp.id}`, tone: 'warning', icon: Mail, title: `${followUpTitle(followUp)} for ${followUp.email}`,
    detail: followUp.returnedAt ? `${followUp.name ?? 'They'} came back · the rule still sends their mail to ${followUp.forwardToName ?? 'the manager'}` : `${followUp.name ?? 'Someone who left'} · due ${dayLabel(followUp.dueOn)}`, href: `/it/tasks/removals/${followUp.removalId}`, action: 'Open removal' });
  for (const task of data.tasks.filter(task => !task.overdue && task.dueDay && task.status !== 'BLOCKED')) rows.push({ key: task.id, tone: 'warning', icon: CalendarClock, title: `Due today: ${TASK[task.kind] ?? 'IT task'} for ${task.name ?? 'someone'}`, detail: 'Due by the end of today', href: taskHref(task), action: 'Open' });
  for (const task of data.tasks.filter(task => !task.overdue && task.status === 'BLOCKED')) rows.push({ key: task.id, tone: 'warning', icon: Pause, title: `Blocked: ${TASK[task.kind] ?? 'IT task'} for ${task.name ?? 'someone'}`, detail: task.dueDay ? `Due ${dayLabel(task.dueDay)}` : 'Waiting on someone else', href: taskHref(task), action: 'Open' });
  if (jobs && !jobs.urgent) rows.push(...jobsRow);
  for (const box of data.messages?.filter(box => box.failed || box.stuck) ?? []) rows.push({ key: `out-${box.outbox}`, tone: 'warning', icon: Send, title: `${OUTBOX[box.outbox] ?? box.outbox}: ${[box.failed ? `${box.failed} not delivered in the last 7 days` : '', box.stuck ? `${box.stuck} stuck sending now` : ''].filter(Boolean).join(', ')}`, detail: 'Messages the workspace sends by itself', href: '/system-health', action: 'Open System health' });
  // Section 75: an MC's Google key to replace: Google refused it, or its 90 days end within 14 days (administrators).
  for (const key of data.googleKeys ?? []) rows.push({ key: `gkey-${key.id}`, tone: key.keyRefusedAt ? 'danger' : 'warning', icon: key.keyRefusedAt ? AlertTriangle : KeyRound,
    title: `Replace the Google key for ${key.mcName}`, detail: key.keyRefusedAt ? `Google refused it, so ${key.domain} is checked by hand until a new key passes the test` : `Its 90 days end ${dayLabel(key.replaceBy.slice(0, 10), false)} · ${key.domain}`,
    href: `/settings/google/${key.id}`, action: 'Open connection' });
  const missing = security?.people.filter(person => person.status === 'ACTIVE' && person.required && !person.method) ?? [];
  if (missing.length) rows.push({ key: 'mfa', tone: 'info', icon: KeyRound, title: `${missing.length} ${missing.length === 1 ? 'person is' : 'people are'} required to use two-step verification and hasn’t set it up`, detail: missing.map(person => `${person.firstName} ${person.lastName}`).join(', '), href: '/staff-security', action: 'Open Security' });
  return rows;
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

/** The card's text, in the order its rows come. */
function cardText(rows: Row[]) {
  if (!rows.length) return 'Nothing overdue, due today or blocked.';
  if (rows.length === 1 && rows[0].key === JOBS_ROW) return 'Nothing overdue, due today or blocked, but a background job needs a look.';
  return `${rows[0].key === JOBS_ROW ? 'Background jobs first, then overdue' : 'Overdue first, then due today'}, ${rows[0].key === JOBS_ROW ? 'due today, ' : ''}blocked, messages that didn’t go and security.`;
}

/**
 * The Needs you card (AdminItHomeScreen): the most urgent rows first and, past `cap`, the rest behind "Show N more", so a long
 * backlog never pushes the rest of the home page out of sight (UX review of staging, item 2).
 */
export function NeedsYouCard({ rows, cap = 8 }: { rows: Row[]; cap?: number }) {
  const first = rows.slice(0, cap), rest = rows.slice(cap);
  return <Card>
    <CardHeader title="Needs you" description={cardText(rows)} />
    {rows.length > 0 ? <ul className="mt-3 divide-y divide-border border-t border-border">{first.map(row => <NeedsYouRow key={row.key} row={row} />)}</ul> : <div className="pb-4 sm:pb-5" />}
    {rest.length > 0 && <ShowMore more={`Show ${rest.length} more`}>
      <ul className="divide-y divide-border border-t border-border">{rest.map(row => <NeedsYouRow key={row.key} row={row} />)}</ul>
    </ShowMore>}
  </Card>;
}
