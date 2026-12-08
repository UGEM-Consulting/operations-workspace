'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { Calendar, Link2, Pencil, RefreshCw, TriangleAlert } from 'lucide-react';
import { Alert, Notice } from '@/components/ui/alert';
import { Person } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { CopyButton } from '@/components/ui/copy-button';
import { DescriptionList } from '@/components/ui/description-list';
import { Dialog } from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/feedback';
import { Input } from '@/components/ui/field';
import { LocalTime } from '@/components/ui/local-time';
import { PendingHint } from '@/components/ui/pending-hint';
import { Badge } from '@/components/ui/status-badge';
import { Table } from '@/components/ui/table';
import { useToast } from '@/components/ui/toast';
import { errorMessage, mutate } from '@/lib/client-api';
import { EmailAfterFields } from '@/features/it/email-choice';
import type { EmailChoice } from '@/features/it/email-words';
import { useLeaveGuard } from '@/components/shell-context';
import { middayIso } from '@/lib/navigation';
import { PaperScanActions } from './paper-scan';
import { SignIn } from './sign-in';
import { OwnValue, PreviousOwnerWarning, SharedValue, ShareQuestion, useAccountOwners, usedOf, usersOf } from './shared-accounts';
import { signInItems } from './sign-in-status';
import { AccountLines, type AccountsCardData } from './accounts-card';
import { assists, supportName, underMc, type MemberProfile, type PaperworkList, type PaperworkRow } from './types';

type LinkResult = { memberId: string; name: string; email?: string; url?: string; problem?: string };
const name = (row: { firstName: string; lastName: string }) => `${row.firstName} ${row.lastName}`;

function DocBadge({ doc }: { doc: PaperworkRow['nda'] }) {
  return doc.state === 'PAPER' ? <Badge label="Paper on file" tone="neutral" /> : doc.state === 'SIGNED' ? <Badge label="Signed" tone="success" /> : <Badge label="To sign" tone="warning" />;
}
/** Links are shown once, for the manager to send: copying them is the only way to get them. */
function LinksDialog({ results, onClose }: { results: LinkResult[]; onClose: () => void }) {
  const made = results.filter(item => item.url), refused = results.filter(item => item.problem);
  useLeaveGuard(made.length ? () => window.confirm('Leave without sending these links? They can’t be shown again.') : null);
  useEffect(() => {
    if (!made.length) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [made.length]);
  return <Dialog open onClose={onClose} size="lg" protectChanges={false} closeLabel={made.length ? 'I’ve sent them' : 'Close'} title={made.length ? 'Send these links now' : 'No links created'}
    description={made.length ? 'Each link is shown once and lasts 14 days. Send each one only to that person: it works only with the personal email on their record.' : undefined}>
    <div className="space-y-4">
      {made.length > 0 && <Alert tone="warning" title="These disappear when you close this"><p>If one gets lost, create a new one on that person’s page. The old one stops working.</p></Alert>}
      {made.map(item => <div key={item.memberId} className="space-y-1">
        <p className="text-sm font-medium">{item.name} <span className="font-normal text-muted-foreground">· {item.email}</span></p>
        <div className="flex items-center gap-2"><p className="min-w-0 flex-1 truncate rounded-md border border-border bg-muted px-3 py-2 font-mono text-[13px]" title="Copy this link">{item.url}</p>
          <CopyButton text={item.url!} label={`Copy link for ${item.name}`} size="sm" /></div></div>)}
      {refused.map(item => <Alert key={item.memberId} tone="info" title={item.name}><p>{item.problem}</p></Alert>)}
    </div>
  </Dialog>;
}
function useLinks() {
  const [results, setResults] = useState<LinkResult[] | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState('');
  async function create(memberIds: string[]) {
    setBusy(true); setError('');
    try { setResults((await mutate<{ items: LinkResult[] }>('dispatch/paperwork/links', 'POST', { memberIds })).items); }
    catch (failure) { setError(errorMessage(failure, 'Unable to create the links. Please try again.')); }
    finally { setBusy(false); }
  }
  return { results, setResults, busy, error, create };
}

/** The Paperwork tab of Dispatch › Dispatchers: everyone added by hand with something outstanding. */
export function PaperworkTable({ list, search }: { list: PaperworkList; search: string }) {
  const router = useRouter(), links = useLinks();
  const [picked, setPicked] = useState<string[]>([]);
  const term = search.toLowerCase();
  const rows = list.items.filter(row => row.state !== 'FINISHED' && `${name(row)} ${row.mc ?? ''} ${row.team ?? ''}`.toLowerCase().includes(term));
  const creatable = rows.filter(row => row.state === 'TO_CREATE');
  const state = (row: PaperworkRow) => {
    if (row.state === 'WAITING') return <Badge label={row.canReview ? 'To review' : 'With their manager'} tone={row.canReview ? 'warning' : 'info'} />;
    if (row.state === 'NO_EMAIL') return <Badge label="No personal email" tone="warning" />;
    if (row.state === 'TIME_ENDED') return <Badge label="Time ended" tone="warning" />;
    if (row.state === 'TO_CREATE') return <Badge label="Link to create" tone="neutral" />;
    if (row.state === 'CHANGES_REQUESTED') return <Badge label="Changes asked" tone="warning" />;
    return row.state === 'IN_PROGRESS' ? <Badge label="In progress" tone="info" /> : <Badge label="Link sent" tone="neutral" />;
  };
  const action = (row: PaperworkRow) => {
    if (row.state === 'WAITING') return row.canReview ? <Button asChild size="sm"><Link href={`/dispatch/dispatchers/${row.id}/paperwork`}>Review</Link></Button> : null;
    if (row.state === 'NO_EMAIL') return <Button asChild size="sm" variant="outline"><Link href={`/dispatch/dispatchers/${row.id}`}>Add email</Link></Button>;
    if (row.state === 'TIME_ENDED') return row.canReview ? <MoreTimeButton memberId={row.id} firstName={row.firstName} timeEndedAt={row.timeEndedAt} returnEmail={row.returnEmail} /> : null;
    // Another manager's link that still works is theirs to replace (CatchUpNotYoursScreen), so it offers nothing here.
    if (row.state === 'TO_CREATE' || ((row.state === 'SENT' || row.state === 'OPENED') && row.canReplace !== false)) return <RowLinkAction row={row} />;
    return null;
  };
  return <>
    <div className="grid grid-cols-2 gap-4 p-4 sm:p-5 lg:grid-cols-4">{[['Link to create', list.counts.toCreate], ['Link sent', list.counts.sent], ['Waiting for you', list.counts.waiting], ['Paperwork finished', list.counts.finished]].map(([label, value]) => <div key={label} className="rounded-lg border bg-card p-4 shadow-xs"><p className="text-xs font-medium text-muted-foreground">{label}</p><p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p></div>)}</div>
    <Table caption="Dispatchers with outstanding paperwork" className="border-t border-border" rows={rows} rowKey={row => row.id} columns={[
      { key: 'pick', label: 'Select', srOnly: true, cell: row => row.state === 'TO_CREATE' ? <input type="checkbox" className="size-4 accent-primary" aria-label={`Select ${name(row)}`} checked={picked.includes(row.id)} onChange={event => setPicked(current => event.target.checked ? [...current, row.id] : current.filter(id => id !== row.id))} /> : null },
      { key: 'name', label: 'Dispatcher', primary: true, cell: row => <Link href={`/dispatch/dispatchers/${row.id}`} className="block rounded-sm hover:underline focus-visible:outline-2"><Person name={name(row)} secondary={row.position === 'SUPPORT' ? `${supportName(row)} for ${assists(row)}` : (underMc(row.mc) ? `${row.mc} · ${row.team ?? 'Independent'}` : 'No MC yet')} /></Link> },
      { key: 'nda', label: 'NDA', cell: row => <DocBadge doc={row.nda} /> }, { key: 'sop', label: 'SOP', cell: row => <DocBadge doc={row.sop} /> },
      { key: 'link', label: 'Link', hideBelow: 'lg', cell: row => <LinkCell row={row} /> }, { key: 'status', label: 'Status', cell: state },
      { key: 'action', label: 'Actions', srOnly: true, align: 'right', action: true, cell: action }]}
      empty={<EmptyState compact title={term ? 'Nothing matches this search' : 'Nothing outstanding'} description={term ? 'Try another search.' : 'Everyone added by hand has finished their paperwork, or nobody has been added yet.'} />}
      footer={creatable.length > 0 && <div className="flex flex-wrap items-center justify-between gap-3"><p className="text-[13px] text-muted-foreground">{picked.length} selected</p>
        <span className="flex flex-wrap gap-2"><Button size="sm" variant="ghost" onClick={() => setPicked(picked.length === creatable.length ? [] : creatable.map(row => row.id))}>{picked.length === creatable.length ? 'Clear' : `Select all ${creatable.length}`}</Button>
          <Button size="sm" disabled={!picked.length || links.busy || picked.length > 100} onClick={() => void links.create(picked)}><Link2 aria-hidden="true" className="size-4" />{links.busy ? 'Creating…' : `Create ${picked.length} ${picked.length === 1 ? 'link' : 'links'}`}</Button></span></div>} />
    {picked.length > 100 && <p className="px-5 pb-3 text-[13px] text-warning">Create up to 100 links at a time.</p>}
    <div className="px-5"><Notice message={links.error} error /></div>
    {links.results && <LinksDialog results={links.results} onClose={() => { links.setResults(null); setPicked([]); router.refresh(); }} />}
  </>;
}
/** The Link column says in a line where the link stands, and the reference to copy once they've started (CatchUpPaperworkTabScreen). */
function LinkCell({ row }: { row: PaperworkRow }) {
  const date = (iso?: string | null) => <LocalTime iso={iso} format="date" />;
  const by = row.sentBy ? <> by {row.sentBy}</> : null;
  const [main, sub]: [React.ReactNode, React.ReactNode] = row.state === 'NO_EMAIL' ? ['Not created', 'Add their personal email first']
    : row.state === 'TO_CREATE' ? (row.linkExpired ? [<>Expired {date(row.linkExpiresAt)}</>, row.sentBy ? <>Sent by {row.sentBy}</> : 'Create a new one to send'] : ['Not created', row.personalEmail ? `Works with ${row.personalEmail}` : null])
    : row.state === 'SENT' || row.state === 'OPENED' ? [row.sentAt ? <>Sent {date(row.sentAt)}{by}</> : 'Sent', <>{row.state === 'OPENED' ? 'Opened, not started' : 'Not opened yet'} · works until {date(row.linkExpiresAt)}</>]
    : row.state === 'WAITING' ? [row.submittedAt ? <>Sent back {date(row.submittedAt)}</> : 'Sent back', row.canReview ? 'Waiting for your review' : 'Waiting for their manager']
    : row.state === 'TIME_ENDED' ? [row.startedAt ? <>Started {date(row.startedAt)}</> : 'Started', <>Time ended {date(row.timeEndedAt)}</>]
    : [row.startedAt ? <>Started {date(row.startedAt)}</> : 'Started', row.accessUntil ? <>{row.state === 'CHANGES_REQUESTED' ? 'Changes asked · ' : ''}Time to finish until {date(row.accessUntil)}</> : null];
  const reference = row.startedAt && row.applicationId && row.state !== 'WAITING' ? row.applicationId : null;
  return <div className="grid gap-0.5 text-[13px] leading-5"><span>{main}</span>{sub && <span className="text-muted-foreground">{sub}</span>}
    {reference && <span className="inline-flex flex-wrap items-center gap-1.5"><span className="font-mono text-xs" title={reference}>{reference.slice(0, 8)}…{reference.slice(-4)}</span><CopyButton text={reference} label="Copy reference" size="sm" variant="ghost" /></span>}</div>;
}
function RowLinkAction({ row }: { row: PaperworkRow }) {
  const live = row.state === 'SENT' || row.state === 'OPENED' ? { sentAt: row.sentAt, sentBy: row.sentBy, expiresAt: row.linkExpiresAt!, withEmail: row.personalEmail, canReplace: row.canReplace } : null;
  const link = useLinkAction(row.id, row, live);
  return <span className="inline-flex flex-col items-end gap-1"><Button size="sm" variant={live ? 'outline' : 'default'} disabled={link.busy} onClick={link.start}>{live ? <RefreshCw aria-hidden="true" className="size-4" /> : <Link2 aria-hidden="true" className="size-4" />}{link.busy ? 'Creating…' : live ? 'Create a new link' : 'Create link'}</Button>{link.dialog}</span>;
}
/** A link that was sent and still works, unused: who sent it, when, with which email and until when. */
type LiveLink = { sentAt?: string | null; sentBy?: string | null; expiresAt: string; withEmail?: string | null; canReplace?: boolean };
/**
 * Creates someone's link, asking first when a link they haven't used still works (CatchUpNewLinkScreen): it stops working.
 * Another manager's link that still works is theirs to replace, so the dialog says whose it is instead (CatchUpNotYoursScreen).
 */
function useLinkAction(memberId: string, person: { firstName: string; lastName: string }, live: LiveLink | null) {
  const router = useRouter(), links = useLinks(), [asking, setAsking] = useState(false);
  const start = () => { if (live) setAsking(true); else void links.create([memberId]); };
  const dialog = <>{links.error && <span role="alert" className="text-[13px] text-danger">{links.error}</span>}
    {asking && live && <ReplaceLinkDialog person={person} link={live} onClose={() => setAsking(false)} onConfirm={() => { setAsking(false); void links.create([memberId]); }} />}
    {links.results && <LinksDialog results={links.results} onClose={() => { links.setResults(null); router.refresh(); }} />}</>;
  return { busy: links.busy, start, dialog };
}
function ReplaceLinkDialog({ person, link, onClose, onConfirm }: { person: { firstName: string; lastName: string }; link: LiveLink; onClose: () => void; onConfirm: () => void }) {
  const [until] = useState(() => new Date(Date.now() + 14 * 86400_000).toISOString());
  const full = name(person), sender = link.sentBy ?? 'Another manager', short = (iso?: string | null) => iso ? new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '';
  if (link.canReplace === false) return <Dialog open onClose={onClose} closeLabel="Close" protectChanges={false} title={`Create a new link for ${full}`}>
    <Alert tone="warning" title={`${sender} sent ${person.firstName}’s link`}><p>It works until {short(link.expiresAt)}. Until then only {link.sentBy ? link.sentBy.split(' ')[0] : 'that manager'} or an administrator can replace it, because whoever sends the link looks after {person.firstName}’s paperwork and sees their ID photo.</p></Alert>
  </Dialog>;
  return <Dialog open onClose={onClose} protectChanges={false} title={`Create a new link for ${full}?`}
    description={`The link ${link.sentBy ? `${link.sentBy} sent` : 'sent'}${link.sentAt ? ` on ${short(link.sentAt)}` : ' earlier'} stops working as soon as the new one is made.`}
    actions={<Button onClick={onConfirm}><Link2 aria-hidden="true" className="size-4" />Create a new link</Button>}>
    <div className="space-y-4">
      <DescriptionList layout="rows" items={[...(link.withEmail ? [{ label: 'Works with', value: link.withEmail }] : []), { label: 'Lasts', value: <>14 days, until <LocalTime iso={until} format="date" /></> }]} />
      <Alert tone="info" title="Shown once"><p>Copy it and send it to {person.firstName} yourself. The workspace doesn’t message them.</p></Alert>
    </div>
  </Dialog>;
}
type CatchUp = NonNullable<NonNullable<MemberProfile['existing']>['catchUp']>;
const expired = (catchUp: CatchUp) => new Date(catchUp.expiresAt).getTime() < Date.now();
/** A link they haven't used that still works; one that ran out is simply replaced. */
export const liveLink = (catchUp: CatchUp | null | undefined): LiveLink | null => catchUp && !catchUp.started && !expired(catchUp)
  ? { sentAt: catchUp.sentAt, sentBy: catchUp.sentBy, expiresAt: catchUp.expiresAt, withEmail: catchUp.withEmail, canReplace: catchUp.canReplace } : null;
/** Creates someone's catch-up link from a button or a menu item: what to call it, how to start it, and the result to show. */
export function useCatchUpLink(member: MemberProfile) {
  const catchUp = member.existing?.catchUp, link = useLinkAction(member.id, member, liveLink(catchUp));
  return { label: link.busy ? 'Creating…' : catchUp && !catchUp.started ? 'Create a new link' : 'Create catch-up link', busy: link.busy, create: link.start, result: link.dialog };
}
const subscribe = () => () => {};
/** Where someone returns with their reference: this workspace's own address, known only in the browser. */
function useResumeLink() { return useSyncExternalStore(subscribe, () => `${window.location.host}/apply/resume`, () => '/apply/resume'); }
/**
 * The link's state at the top of the Paperwork card (CatchUpSentProfileScreen, CatchUpStartedProfileScreen). The link itself
 * is shown only when it's made; once they've started, their manager or an administrator copies their reference to send.
 */
function CatchUpBox({ member, catchUp }: { member: MemberProfile; catchUp: CatchUp }) {
  const resume = useResumeLink(), live = liveLink(catchUp), link = useLinkAction(member.id, member, live);
  const date = (iso?: string | null) => <b className="font-medium text-foreground"><LocalTime iso={iso} format="date" /></b>;
  const sentBy = catchUp.sentBy ? <span>Sent by <b className="font-medium text-foreground">{catchUp.sentBy}</b>{catchUp.sentAt && <> on <LocalTime iso={catchUp.sentAt} format="date" /></>}</span> : null;
  const sentBack = ['SUBMITTED', 'RESUBMITTED'].includes(catchUp.status);
  const badge = !catchUp.started ? (live ? <Badge label={catchUp.opened ? 'Opened, not started' : 'Not opened yet'} tone={catchUp.opened ? 'info' : 'neutral'} /> : <Badge label="Expired" tone="warning" />)
    : catchUp.timeEndedAt ? <Badge label="Time ended" tone="warning" /> : sentBack ? <Badge label="Sent back" tone="warning" /> : catchUp.status === 'CHANGES_REQUESTED' ? <Badge label="Changes asked" tone="warning" /> : <Badge label="In progress" tone="info" />;
  return <div className="mt-3 grid gap-3 border-t border-border bg-muted/60 p-4">
    <div className="flex flex-wrap items-center justify-between gap-2 max-sm:flex-col max-sm:items-start">
      <h3 className="flex flex-wrap items-center gap-2 text-sm font-semibold"><Link2 aria-hidden="true" className="size-4" />{catchUp.started ? 'Catch-up paperwork' : live ? 'Catch-up link sent' : 'Catch-up link expired'}{badge}</h3>
      {live && <span className="inline-flex flex-col items-end gap-1"><Button size="sm" variant="outline" disabled={link.busy} onClick={link.start}><RefreshCw aria-hidden="true" className="size-4" />{link.busy ? 'Creating…' : 'Create a new link'}</Button>{link.dialog}</span>}
    </div>
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-[13px] leading-5 text-muted-foreground">
      {sentBy}
      {!catchUp.started && (live ? <span>Works until {date(catchUp.expiresAt)}</span> : <span>Expired {date(catchUp.expiresAt)}</span>)}
      {!catchUp.started && live && catchUp.withEmail && <span>Only with {catchUp.withEmail}</span>}
      {catchUp.startedAt && <span>Started {date(catchUp.startedAt)}</span>}
      {sentBack && catchUp.submittedAt && <span>Sent back {date(catchUp.submittedAt)}</span>}
      {catchUp.started && !sentBack && !catchUp.timeEndedAt && catchUp.accessUntil && <span>Time to finish until {date(catchUp.accessUntil)}</span>}
    </div>
    {!catchUp.started && <p className="text-[13px] leading-5 text-muted-foreground">{live ? `The link is shown only when it’s made. If ${member.firstName} lost it, create a new one: this one stops working.` : `Create a new link to send ${member.firstName}.`}</p>}
    {catchUp.timeEndedAt && <div className="flex flex-wrap items-center justify-between gap-2"><p className="flex items-center gap-1.5 text-[13px] text-warning"><TriangleAlert aria-hidden="true" className="size-3.5" />Their time to finish ended <LocalTime iso={catchUp.timeEndedAt} format="date" />.</p>
      {catchUp.canReview && <MoreTimeButton memberId={member.id} firstName={member.firstName} timeEndedAt={catchUp.timeEndedAt} returnEmail={catchUp.returnEmail} />}</div>}
    {catchUp.reference && !sentBack && <div className="grid gap-1.5">
      <p className="text-[13px] font-medium">Their reference</p>
      <div className="flex items-center gap-2"><p className="min-w-0 flex-1 break-all rounded-md border border-border bg-card px-3 py-2 font-mono text-[13px]">{catchUp.reference}</p><CopyButton text={catchUp.reference} label="Copy" size="sm" /></div>
      <p className="text-[13px] leading-5 text-muted-foreground">If they lost their place, send them this. They return at {resume} with it and a code sent to {catchUp.returnEmail ?? 'their personal email'}.</p></div>}
    {catchUp.started && !catchUp.reference && !sentBack && <p className="text-[13px] leading-5 text-muted-foreground">Only their manager or an administrator sees their reference.</p>}
  </div>;
}

/** Someone who started and ran out of time. The workspace doesn't message them, so the manager tells them. */
function MoreTimeButton({ memberId, firstName, timeEndedAt, returnEmail }: { memberId: string; firstName: string; timeEndedAt?: string | null; returnEmail?: string | null }) {
  const router = useRouter(), toast = useToast();
  const [open, setOpen] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState(''), [newEnd, setNewEnd] = useState('');
  async function give() {
    if (busy) return;
    setBusy(true); setError('');
    try { await mutate(`dispatch/members/${memberId}/more-time`, 'POST', {}); setOpen(false); toast({ title: `${firstName} has 14 more days`, description: 'Tell them they can return with their reference and a new code.' }); router.refresh(); }
    catch (failure) { setError(errorMessage(failure, 'Unable to give more time. Please try again.')); }
    finally { setBusy(false); }
  }
  return <><Button size="sm" variant="outline" onClick={() => { setNewEnd(new Date(Date.now() + 14 * 86400_000).toISOString()); setError(''); setOpen(true); }}>Give more time</Button>
    {open && <Dialog open onClose={() => setOpen(false)} busy={busy} title={`Give ${firstName} 14 more days?`} description={`${firstName} started their paperwork, but their time to finish it ended${timeEndedAt ? ` ${new Date(timeEndedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}` : ''}.`}
      actions={<Button disabled={busy} onClick={() => void give()}><Calendar aria-hidden="true" className="size-4" />{busy ? 'Saving…' : 'Give 14 more days'}</Button>}>
      <div className="space-y-4">
        <DescriptionList layout="rows" items={[{ label: 'Kept', value: 'Their answers, photos and signatures' }, { label: 'New end date', value: <LocalTime iso={newEnd} format="date" /> }, { label: 'How they return', value: returnEmail ? `Their reference and a new code sent to ${returnEmail}` : 'Their reference and a new code' }]} />
        <Alert tone="info" title={`Tell ${firstName} yourself`}><p>The workspace doesn’t message them. Send them their reference, which is on their page.</p></Alert>
        <Notice message={error} error /><PendingHint pending={busy} />
      </div>
    </Dialog>}</>;
}

/** What a manager recorded for someone added by hand, and what is still outstanding. */
export function ExistingPaperworkCard({ member }: { member: MemberProfile }) {
  const existing = member.existing!, catchUp = existing.catchUp, signed = (kind: string) => catchUp?.signed.find(item => item.kind === kind);
  const paper = (kind: string) => existing.paper.find(item => item.kind === kind);
  const finished = !!existing.acceptedAt;
  const doc = (label: string, kind: string) => {
    const onPaper = paper(kind), done = signed(kind);
    // With storage, a paper copy shows its scan or Add scan (PaperScanAddScreen, PaperScanProfileScreen).
    const scans = onPaper && existing.paperScans;
    return { label, action: scans ? <PaperScanActions member={member} paper={onPaper} /> : null, detail: onPaper ? <><div>Signed on paper <LocalTime iso={middayIso(onPaper.signedOn)} format="date" />. Recorded by {onPaper.recordedBy}.{scans && !onPaper.scan ? ' No scan yet.' : ''}</div>
      {onPaper.scan && <div className="text-[13px] leading-5 text-muted-foreground">Scan added by {onPaper.scan.uploadedBy} on <LocalTime iso={onPaper.scan.createdAt} format="date" /> · {onPaper.scan.pageCount} {onPaper.scan.pageCount === 1 ? 'page' : 'pages'}</div>}</> : done ? <>{kind === 'CONTACT_LIST' ? 'Acknowledged' : 'Signed'} in the workspace <LocalTime iso={done.signedAt} format="date" />.</> : kind === 'CONTACT_LIST' ? 'They read and acknowledge it in the workspace.' : 'They sign the current version in the workspace.',
      status: onPaper ? <Badge label="Paper on file" tone="neutral" /> : done ? <Badge label={kind === 'CONTACT_LIST' ? 'Acknowledged' : 'Signed'} tone="success" /> : <Badge label={kind === 'CONTACT_LIST' ? 'To acknowledge' : 'To sign'} tone="warning" /> };
  };
  // Only documents that exist to sign, or that are on file on paper.
  const docs = ([['NDA', 'NDA'], ['SOP', 'SOP'], ['Contact list', 'CONTACT_LIST']] as const).filter(([, kind]) => existing.published.includes(kind) || paper(kind) || signed(kind)).map(([label, kind]) => doc(label, kind));
  const rows = [...docs,
    { label: 'Photos', action: null, detail: 'Selfie and selfie with ID.', status: finished ? <Badge label="Added" tone="success" /> : <Badge label="To add" tone="warning" /> },
    { label: 'Personal details', action: null, detail: 'Legal name, American name and Telegram.', status: finished ? <Badge label="Confirmed" tone="success" /> : <Badge label="To confirm" tone="warning" /> }];
  return <Card><CardHeader title="Paperwork" description={finished ? <>Finished <LocalTime iso={existing.acceptedAt!} format="date" />.</> : `${member.firstName} started before the workspace, so there’s no application.`}
    actions={catchUp?.status && ['SUBMITTED', 'RESUBMITTED'].includes(catchUp.status) && catchUp.canReview ? <Button asChild size="sm"><Link href={`/dispatch/dispatchers/${member.id}/paperwork`}>Review</Link></Button> : undefined} />
    {catchUp && !finished && <CatchUpBox member={member} catchUp={catchUp} />}
    <Table className={catchUp && !finished ? 'border-t border-border' : 'mt-3 border-t border-border'} caption={`${member.firstName} ${member.lastName}’s paperwork`} rows={rows} rowKey={row => row.label} columns={[{ key: 'item', label: 'Item', primary: true, cell: row => row.label }, { key: 'detail', label: 'Detail', cell: row => row.detail }, { key: 'status', label: 'Status', cell: row => row.status },
      ...(existing.paperScans ? [{ key: 'action', label: 'Actions', srOnly: true, align: 'right' as const, action: true, cell: (row: typeof rows[number]) => row.action }] : [])]}
      footer={<div className="space-y-2 text-[13px] text-muted-foreground">
        {!finished && !existing.personalEmail && <p className="flex items-center gap-1.5 text-warning"><TriangleAlert aria-hidden="true" className="size-3.5" />Add their personal email to create a catch-up link.</p>}
        <p>Added by {existing.addedBy} <LocalTime iso={existing.createdAt} format="date" />{existing.sourceName ? ` from ${existing.sourceName}` : ''}.</p></div>} />
  </Card>;
}

/** Accounts recorded by a manager, shown in the rail, with the way to correct everything they recorded. Once their application has a Telegram answer, that's the one shown, so it isn't offered here. */
export function ExistingAccountsCard({ member, open, editing: shown, onEditing, lines }: { member: MemberProfile; open: boolean; admin?: boolean; /** Section 47: the one Accounts card's lines, when the API sends them. */ lines?: AccountsCardData;
  /** Opened from More actions on the page of someone who left (LeftRecordMenuScreen). */ editing?: boolean; onEditing?: (open: boolean) => void }) {
  const router = useRouter(), toast = useToast(), existing = member.existing!;
  const [own, setOwn] = useState(false), editing = shown ?? own, setEditing = onEditing ?? setOwn, [busy, setBusy] = useState(false), [error, setError] = useState('');
  // Someone who left (LeftEditRecordedScreen): accounts and contact only. IT isn't asked by this, and their paperwork is closed.
  const gone = member.status === 'LEFT';
  // Their name changes with Change name in More actions (section 45), for everyone; this form keeps to what a manager recorded.
  // Someone else's email or number (section 35): the one they share now shows in the field; typing another person's asks first.
  const sharedEmail = usedOf(member, 'EMAIL'), sharedNumber = usedOf(member, 'RINGCENTRAL');
  const [typed, setTyped] = useState({ companyEmail: existing.companyEmail ?? sharedEmail?.value ?? '', ringCentralNumber: existing.ringCentralNumber ?? sharedNumber?.value ?? '' });
  const owners = useAccountOwners(member.id, typed), [shareAnswer, setShareAnswer] = useState<'yes' | 'no' | ''>('');
  const unchanged = (value: string, use: typeof sharedEmail) => !!use && value.trim().toLowerCase() === use.value.toLowerCase();
  const emailOwner = !unchanged(typed.companyEmail, sharedEmail) ? owners.companyEmail[0] ?? null : null, numberOwner = !unchanged(typed.ringCentralNumber, sharedNumber) ? owners.ringCentralNumber[0] ?? null : null;
  // Their first company email while IT is removing their access, or during their notice (section 40): what happens to it, as Mark as leaving asks.
  const removing = member.removal ? !member.removal.completedAt : !!member.notice;
  const firstEmail = removing && !existing.companyEmail && !member.accounts?.companyEmail && !!typed.companyEmail.trim() && !emailOwner;
  const [emailChoice, setEmailChoice] = useState<EmailChoice>({ action: 'ARCHIVE', forward: false });
  // Section 44: a new email or number that was someone's who left needs IT's confirmation (their own value sent back isn't asked about).
  // Nor one they use or were handed already (the API keeps it as it is). Numbers compare by their digits.
  const keyOf = (number: boolean, value: string | null | undefined) => number ? (value ?? '').replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '') : (value ?? '').trim().toLowerCase();
  const changedFrom = (number: boolean, value: string, ...kept: (string | null | undefined)[]) => !!value.trim() && !kept.some(item => !!item && keyOf(number, item) === keyOf(number, value));
  const emailFormer = changedFrom(false, typed.companyEmail, existing.companyEmail, sharedEmail?.value) ? owners.former.companyEmail[0] ?? null : null;
  const numberFormer = changedFrom(true, typed.ringCentralNumber, existing.ringCentralNumber, sharedNumber?.value) ? owners.former.ringCentralNumber[0] ?? null : null;
  // The tick belongs to the values it was given for: changing either one asks again.
  const formerKey = `${emailFormer ? typed.companyEmail.trim().toLowerCase() : ''}|${numberFormer ? typed.ringCentralNumber.trim() : ''}`;
  const [confirmedFor, setConfirmedFor] = useState<string | null>(null), formerConfirmed = confirmedFor === formerKey;
  const setFormerConfirmed = (value: boolean) => setConfirmedFor(value ? formerKey : null);
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (busy) return;
    const data = Object.fromEntries([...new FormData(event.currentTarget).entries()].filter(([field]) => !['shareAnswer', 'emailAction', 'forward'].includes(field))) as Record<string, string>;
    if ((emailOwner || numberOwner) && shareAnswer !== 'yes') { setError(shareAnswer === 'no' ? 'Change the email or number that’s someone else’s.' : `Say whether ${member.firstName} uses it too.`); return; }
    if ((emailFormer || numberFormer) && !formerConfirmed) { setError(`Check with IT, then tick that it’s ${member.firstName}’s now, or change it.`); return; }
    setBusy(true); setError('');
    try {
      await mutate(`dispatch/members/${member.id}/existing`, 'PATCH', { version: member.version, ...data, ...(emailOwner ? { shareCompanyEmail: true } : {}), ...(numberOwner ? { shareRingCentral: true } : {}), ...((emailFormer || numberFormer) && formerConfirmed ? { previousOwnerConfirmed: true } : {}), ...(firstEmail ? { emailAction: emailChoice.action, emailAfter: emailChoice.forward ? 'FORWARD' : 'SUSPEND' } : {}) });
      setEditing(false); toast({ title: 'Details saved' }); router.refresh(); }
    catch (failure) { setError(errorMessage(failure, 'Unable to save. Your entries have been kept.')); }
    finally { setBusy(false); }
  }
  const paperOn = (kind: string) => existing.paper.find(item => item.kind === kind)?.signedOn ?? '';
  // Someone added as Left (LeftRecordScreen): the accounts they had, as recorded.
  const addedLeft = member.status === 'LEFT' && !!existing.addedAsLeft;
  return <Card><CardHeader title={addedLeft ? 'Accounts they had' : 'Accounts'} description={addedLeft && !lines ? (existing.sourceName ? 'Recorded from the file.' : 'Recorded by a manager.') : undefined} actions={open && <Button size="sm" variant="ghost" onClick={() => { setEditing(true); setError(''); }}><Pencil aria-hidden="true" className="size-3.5" />Edit</Button>} />
    {lines ? <AccountLines member={member} data={lines} /> : <CardBody className="space-y-3">
      <DescriptionList layout="rows" stacked items={[
        { label: 'Company email', value: existing.companyEmail ? <OwnValue value={existing.companyEmail} users={usersOf(member, 'EMAIL', existing.companyEmail)} /> : sharedEmail && <SharedValue use={sharedEmail} />, emptyLabel: member.position === 'SUPPORT' ? 'None of their own' : 'Not recorded' },
        { label: 'RingCentral number', value: existing.ringCentralNumber ? <OwnValue value={existing.ringCentralNumber} users={usersOf(member, 'RINGCENTRAL', existing.ringCentralNumber)} mono /> : sharedNumber && <SharedValue use={sharedNumber} mono />, emptyLabel: 'Not recorded' },
        ...(existing.ringCentralExtension ? [{ label: 'Extension', value: existing.ringCentralExtension, mono: true }] : []),
        // Load board sign-ins show in the Load boards card once the API has seats (section 33).
        ...(member.loadBoardSeats ? [] : [{ label: 'DAT sign-in', value: existing.datEmail && <SignIn email={existing.datEmail} others={member.sharedSignIns?.dat} />, emptyLabel: 'Not recorded' }, { label: 'Truckstop sign-in', value: existing.truckstopEmail && <SignIn email={existing.truckstopEmail} others={member.sharedSignIns?.truckstop} />, emptyLabel: 'Not recorded' }]), ...signInItems(member)]} />
      {!addedLeft && <p className="text-[13px] leading-5 text-muted-foreground">Recorded by a manager, not from IT setup. IT sees these when {member.firstName} leaves.</p>}
    </CardBody>}
    {editing && <Dialog open onClose={() => setEditing(false)} busy={busy} size="lg" title={`Edit ${member.firstName} ${member.lastName}’s recorded details`} description={gone ? `${member.firstName} has left. What you record is kept for the future; nobody is messaged.` : 'What you know now. Nobody is messaged.'} actions={<Button form="edit-existing" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save details'}</Button>}>
      <form id="edit-existing" onSubmit={submit} className="space-y-4"><fieldset disabled={busy} className="min-w-0 space-y-4">
        <Card><CardHeader title={gone ? 'Accounts they had' : 'Accounts'} description={gone ? undefined : 'IT uses these when they leave, so add them if you can.'} /><CardBody className="grid gap-4 sm:grid-cols-2">
          <Input name="companyEmail" label="Company email" optional type="email" maxLength={254} width="full" value={typed.companyEmail} onChange={event => { setTyped(current => ({ ...current, companyEmail: event.target.value })); setShareAnswer(''); }} />
          <Input name="ringCentralNumber" label="RingCentral number" optional type="tel" maxLength={40} width="full" value={typed.ringCentralNumber} onChange={event => { setTyped(current => ({ ...current, ringCentralNumber: event.target.value })); setShareAnswer(''); }} />
          {!gone && <ShareQuestion firstName={member.firstName} email={emailOwner} number={numberOwner} value={shareAnswer} onChange={setShareAnswer} />}
          <PreviousOwnerWarning firstName={member.firstName} items={[...(emailFormer ? [{ kind: 'EMAIL' as const, former: emailFormer }] : []), ...(numberFormer ? [{ kind: 'RINGCENTRAL' as const, former: numberFormer }] : [])]} confirmed={formerConfirmed} onChange={setFormerConfirmed} />
          {firstEmail && <div className="sm:col-span-2"><EmailAfterFields email={typed.companyEmail.trim()} label={gone ? 'IT is closing their accounts: this email afterwards' : 'IT removes their access when they leave: this email afterwards'} value={emailChoice} onChange={setEmailChoice} /></div>}
          {!gone && <><Input name="ringCentralExtension" label="Extension" optional inputMode="numeric" pattern="[0-9]{1,6}" maxLength={6} width="full" defaultValue={existing.ringCentralExtension ?? ''} hint="Digits only." /><span className="max-sm:hidden" /></>}
          {!member.loadBoardSeats && <><Input name="datEmail" label="DAT sign-in email" optional type="email" maxLength={254} width="full" defaultValue={existing.datEmail ?? ''} hint="The email only. Never a password." />
          <Input name="truckstopEmail" label="Truckstop sign-in email" optional type="email" maxLength={254} width="full" defaultValue={existing.truckstopEmail ?? ''} hint="The email only. Never a password." /></>}
        </CardBody></Card>
        <Card><CardHeader title="Contact" description={gone ? undefined : 'The catch-up link is checked against the personal email.'} /><CardBody className="grid gap-4 sm:grid-cols-2">
          <Input name="personalEmail" label="Personal email" optional type="email" maxLength={254} width="full" defaultValue={existing.personalEmail ?? ''} />
          <Input name="personalPhone" label="Personal phone" optional type="tel" maxLength={40} width="full" defaultValue={existing.personalPhone ?? ''} />
          {!member.details?.telegram && !gone && <Input name="telegram" label="Telegram" optional maxLength={100} width="full" autoComplete="off" defaultValue={existing.telegram ? `@${existing.telegram}` : ''} />}
        </CardBody></Card>
        {gone ? <Alert tone="info" title="IT isn’t asked by this"><p>If their accounts might still be open, use Ask IT to close their accounts. While IT is working on it, a new account here is added to IT’s checklist; once IT has finished, tell IT directly.</p></Alert>
          : <Card><CardHeader title="Signed on paper" description="A signed copy is on file with the company." /><CardBody className="grid gap-4 sm:grid-cols-2">
          <Input name="ndaSignedOn" label="NDA signed on paper" optional type="date" width="full" defaultValue={paperOn('NDA')} />
          <Input name="sopSignedOn" label="SOP signed on paper" optional type="date" width="full" defaultValue={paperOn('SOP')} />
        </CardBody></Card>}
      </fieldset><Notice message={error} error /><PendingHint pending={busy} /></form>
    </Dialog>}
  </Card>;
}
