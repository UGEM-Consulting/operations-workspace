'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Image as ImageIcon, Plus, RefreshCw, Settings } from 'lucide-react';
import { Alert, Notice } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/feedback';
import { Checkbox, Input, RadioGroup, Select, Textarea } from '@/components/ui/field';
import { LocalTime } from '@/components/ui/local-time';
import { PendingHint } from '@/components/ui/pending-hint';
import { Badge } from '@/components/ui/status-badge';
import { TabLinks } from '@/components/ui/tabs';
import { Table } from '@/components/ui/table';
import { useToast } from '@/components/ui/toast';
import { PageHeader } from '@/components/workspace-ui';
import { PhotoButton } from '@/features/documents/photo-modal';
import { ViewDocumentButton } from '@/features/documents/document-modal';
import { errorMessage, mutate } from '@/lib/client-api';
import { claimKinds, claimLabel, readable, withFallback, type ClaimKind, type ClaimRow } from './types';

export interface ClaimReport {
  id: string; number: number; numberLabel: string; how: 'COMMAND' | 'REPLY' | 'HASHTAG' | 'KEYWORD'; possible: boolean; status: 'WAITING' | 'CLAIMED' | 'ADDED' | 'NOT_A_CLAIM';
  claimId: string | null; claimNumber: number | null; reason: string | null; senderName: string | null; senderUsername: string | null; senderStaff: string | null; senderDispatcher?: string | null; senderMemberId?: string | null;
  driverName: string | null; truckNumber: string | null; groupTitle: string | null; groupPurpose: string | null; mc: string | null; createdAt: string; lastMessageAt: string; version: number;
  decidedBy: string | null; decidedAt: string | null;
  messages: { id: string; text: string | null; senderName: string | null; sentAt: string }[]; photos: string[]; pdfs?: { id: string; name: string | null }[];
  looksLike: { id: string; number: string; occurredOn: string | null; kind: ClaimKind } | null;
}
export interface ReportList { counts: { waiting: number; possible: number; done: number }; telegramEnabled: boolean; items: ClaimReport[] }
export interface ClaimGroups {
  chats: { id: string; title: string | null; enabled: boolean; purpose: 'DRIVER' | 'OTHER' | null; driverName: string | null; truckNumber: string | null; mcId: string | null; mc: string | null;
    autoEnabled: boolean; confirmedAt: string | null; addedAt: string; leftAt: string | null; version: number; reports: number }[];
  settings: { keywords: string[]; keywordsOn: boolean; autoDriverGroups: boolean; driverPattern: string; version: number };
  mcs: { id: string; name: string }[]; telegramEnabled: boolean; botUsername: string | null;
}
const HOW: Record<ClaimReport['how'], [string, 'info' | 'warning']> = withFallback({ COMMAND: ['/claim', 'info'], REPLY: ['Reply /claim', 'info'], HASHTAG: ['#claim', 'info'], KEYWORD: ['Keyword · possible claim', 'warning'] }, key => [readable(key), 'info']);
const DONE: Record<string, string> = withFallback({ CLAIMED: 'Started a claim', ADDED: 'Added to a claim', NOT_A_CLAIM: 'Not a claim' } as Record<string, string>, readable);

/** From Telegram (section 50: ClaimInboxScreen): each report becomes a claim, joins one, or is marked Not a claim. */
export function ReportsView({ data, tab, openClaims }: { data: ReportList; tab: 'WAITING' | 'POSSIBLE' | 'DONE'; openClaims: ClaimRow[] }) {
  const router = useRouter(), toast = useToast();
  const [adding, setAdding] = useState<ClaimReport | null>(null), [dismissing, setDismissing] = useState<ClaimReport | null>(null), [pending, setPending] = useState(false), [error, setError] = useState('');
  async function refresh() {
    if (pending) return;
    setPending(true); setError('');
    try { await mutate('claim-reports/refresh', 'POST', {}); toast({ title: 'Read new messages' }); router.refresh(); }
    catch (failure) { setError(errorMessage(failure, 'Telegram couldn’t be reached. Try again in a minute.')); }
    finally { setPending(false); }
  }
  return <div className="space-y-6">
    <PageHeader title="From Telegram" description="Reports from truck and team groups. The bot reads the groups turned on for claims; anything that isn’t a report is never kept."
      action={<div className="flex flex-wrap gap-2">{data.telegramEnabled && <Button variant="outline" onClick={() => void refresh()} disabled={pending}><RefreshCw aria-hidden="true" className="size-4" />Check now</Button>}
        <Button asChild variant="outline"><Link href="/insurance/claims/reports/groups"><Settings aria-hidden="true" className="size-4" />Groups and keywords</Link></Button></div>} />
    {!data.telegramEnabled && <Alert tone="warning" title="Telegram isn’t set up"><p>The bot isn’t connected in this workspace, so no reports come in.</p></Alert>}
    <Notice message={error} error />
    <TabLinks label="Reports" value={tab} items={[{ key: 'WAITING', label: 'Waiting', count: data.counts.waiting, href: '/insurance/claims/reports' },
      { key: 'POSSIBLE', label: 'Possible claims', count: data.counts.possible, href: '/insurance/claims/reports?tab=POSSIBLE' }, { key: 'DONE', label: 'Done', count: data.counts.done, href: '/insurance/claims/reports?tab=DONE' }]} />
    {data.items.length ? <div className="space-y-4">{data.items.map(report => <ReportCard key={report.id} report={report} onAdd={() => setAdding(report)} onDismiss={() => setDismissing(report)} />)}</div>
      : <EmptyState title={tab === 'DONE' ? 'Nothing handled yet' : tab === 'POSSIBLE' ? 'No possible claims' : 'No reports waiting'}
        description={tab === 'POSSIBLE' ? 'Messages with a word from the keyword list wait here, without a word from the bot.' : 'Drivers and dispatchers send /claim or #claim in their group, or reply /claim to a message.'} />}
    {adding && <AddDialog report={adding} claims={openClaims} onClose={() => setAdding(null)} />}
    {dismissing && <DismissDialog report={dismissing} onClose={() => setDismissing(null)} />}
  </div>;
}
function ReportCard({ report, onAdd, onDismiss }: { report: ClaimReport; onAdd: () => void; onDismiss: () => void }) {
  const [how, tone] = HOW[report.how], waiting = report.status === 'WAITING';
  const group = report.groupPurpose === 'DRIVER' && report.driverName ? `From ${report.driverName}’s group${report.truckNumber ? ` · Truck ${report.truckNumber}` : ''}` : report.groupTitle ?? 'A group';
  const senders = [...new Set(report.messages.map(message => message.senderName).filter(Boolean))];
  return <Card>
    <CardHeader title={<span className="flex flex-wrap items-center gap-2">{report.numberLabel}<span className="text-[13px] font-normal text-muted-foreground">{group}</span><Badge label={how} tone={tone} /></span>}
      description={<>Sent by {senders.join(' and ') || report.senderName || 'someone'}{report.senderStaff ? ` (${report.senderStaff} in the workspace)` : report.senderDispatcher ? ` (dispatcher ${report.senderDispatcher}, by their recorded Telegram)` : ''} · <LocalTime iso={report.lastMessageAt} /> · {report.messages.length} {report.messages.length === 1 ? 'message' : 'messages'}</>} />
    <CardBody className="space-y-3">
      <div className="space-y-1.5 border-l-2 border-border pl-3 text-sm">{report.messages.map(message => <p key={message.id} className="whitespace-pre-line">{message.text || <span className="text-muted-foreground">Photo or PDF</span>}</p>)}</div>
      {!!report.photos.length && <div className="flex flex-wrap gap-2">{report.photos.map((photo, index) => { const src = `/api/backend/claim-reports/${report.id}/photos/${photo}`;
        return <PhotoButton key={photo} failedNote="The photo is fetched from Telegram when you open it, which can take a few seconds or fail once. Try again in a moment." src={src} label={`Photo ${index + 1} of ${report.numberLabel}`} photos={report.photos.map((other, at) => ({ src: `/api/backend/claim-reports/${report.id}/photos/${other}`, title: `Photo ${at + 1}`, alt: `Photo ${at + 1} of ${report.numberLabel}` }))}
          className="inline-flex size-16 items-center justify-center rounded-md border border-border bg-muted"><ImageIcon aria-hidden="true" className="size-5 text-muted-foreground" /></PhotoButton>; })}</div>}
      {!!report.pdfs?.length && <div className="flex flex-wrap gap-2">{report.pdfs.map((pdf, index, all) => <ViewDocumentButton key={pdf.id} index={index} variant="outline" label={`View ${pdf.name ?? 'PDF'}`}
        documents={all.map((other, at) => ({ url: `/api/backend/claim-reports/${report.id}/photos/${other.id}`, title: other.name ?? `PDF ${at + 1} of ${report.numberLabel}`, fallbackName: 'report.pdf' }))}>{pdf.name ?? `PDF ${index + 1}`}</ViewDocumentButton>)}</div>}
      {waiting && report.looksLike && <Alert tone="info"><p>Looks like {report.looksLike.number} ({claimKinds[report.looksLike.kind]}). <Button size="sm" variant="link" className="h-auto p-0" onClick={onAdd}>Add it there?</Button></p></Alert>}
      {waiting ? <div className="flex flex-wrap gap-2"><Button asChild size="sm"><Link href={`/insurance/claims/new?report=${report.id}`}><Plus aria-hidden="true" className="size-4" />Start a claim</Link></Button>
        <Button size="sm" variant="outline" onClick={onAdd}>Add to a claim</Button><Button size="sm" variant="ghost" onClick={onDismiss}>Not a claim</Button></div>
        : <p className="text-[13px] text-muted-foreground">{DONE[report.status]}{report.claimId && report.claimNumber ? <> · <Link className="hover:underline" href={`/insurance/claims/${report.claimId}`}>{claimLabel(report.claimNumber)}</Link></> : null}
          {report.reason ? ` · ${report.reason}` : ''}{report.decidedBy ? ` · ${report.decidedBy}` : ''}</p>}
    </CardBody>
  </Card>;
}
function AddDialog({ report, claims, onClose }: { report: ClaimReport; claims: ClaimRow[]; onClose: () => void }) {
  const router = useRouter(), toast = useToast();
  const [claimId, setClaimId] = useState(report.looksLike?.id ?? ''), [pending, setPending] = useState(false), [error, setError] = useState('');
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (pending) return;
    setPending(true); setError('');
    try { await mutate(`claim-reports/${report.id}/add`, 'POST', { version: report.version, claimId }); toast({ title: `${report.numberLabel} added` }); onClose(); router.push(`/insurance/claims/${claimId}`); }
    catch (failure) { setError(errorMessage(failure, 'Unable to add the report.')); }
    finally { setPending(false); }
  }
  return <Dialog open onClose={onClose} busy={pending} title={`Add ${report.numberLabel} to a claim`} description="Its messages and photos go on the claim."
    actions={<Button type="submit" form="report-add" disabled={pending || !claimId}>{pending ? 'Adding…' : 'Add to claim'}</Button>}>
    <form id="report-add" onSubmit={submit} className="space-y-4">
      <Select label="Claim" required width="full" value={claimId} onChange={event => setClaimId(event.target.value)} placeholder="Choose an open claim"
        options={claims.map(claim => ({ value: claim.id, label: `${claimLabel(claim.number)} · ${claimKinds[claim.kind]} · ${[claim.driverName, claim.truckNumber].filter(Boolean).join(' ') || claim.description.slice(0, 40)}` }))} />
      <Notice message={error} error /><PendingHint pending={pending} />
    </form>
  </Dialog>;
}
function DismissDialog({ report, onClose }: { report: ClaimReport; onClose: () => void }) {
  const router = useRouter(), toast = useToast();
  const [pending, setPending] = useState(false), [error, setError] = useState('');
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setPending(true); setError('');
    try { await mutate(`claim-reports/${report.id}/not-a-claim`, 'POST', { version: report.version, reason: String(new FormData(event.currentTarget).get('reason') ?? '') }); toast({ title: 'Marked Not a claim' }); onClose(); router.refresh(); }
    catch (failure) { setError(errorMessage(failure, 'Unable to save.')); }
    finally { setPending(false); }
  }
  return <Dialog open onClose={onClose} busy={pending} title={`${report.numberLabel} isn’t a claim`} actions={<Button type="submit" form="report-dismiss" disabled={pending}>{pending ? 'Saving…' : 'Not a claim'}</Button>}>
    <form id="report-dismiss" onSubmit={submit} className="space-y-4">
      <Textarea name="reason" label="Why not" required maxLength={500} rows={2} hint={report.possible ? 'For example: “No damage” was about an old load.' : undefined} />
      <Notice message={error} error /><PendingHint pending={pending} />
    </form>
  </Dialog>;
}

/** Groups and keywords (ClaimTelegramSettingsScreen, ClaimGroupSetupScreen): whose group each is, new driver groups, the keyword list. */
export function GroupsView({ data }: { data: ClaimGroups }) {
  const router = useRouter(), toast = useToast();
  const [editing, setEditing] = useState<ClaimGroups['chats'][number] | null>(null);
  const [pending, setPending] = useState(false), [error, setError] = useState('');
  const waiting = data.chats.filter(chat => chat.enabled && chat.purpose === 'DRIVER' && !chat.confirmedAt && !chat.leftAt);
  async function saveSettings(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = new FormData(event.currentTarget);
    setPending(true); setError('');
    try {
      await mutate('claim-reports/settings', 'PATCH', { version: data.settings.version, keywords: String(form.get('keywords') ?? '').split('\n').map(line => line.trim()).filter(Boolean),
        keywordsOn: form.get('keywordsOn') === 'on', autoDriverGroups: form.get('autoDriverGroups') === 'on', driverPattern: String(form.get('driverPattern') ?? '') });
      toast({ title: 'Settings saved' }); router.refresh();
    } catch (failure) { setError(errorMessage(failure, 'Unable to save the settings.')); }
    finally { setPending(false); }
  }
  return <div className="space-y-6">
    <PageHeader title="Groups and keywords" description="Where the bot looks for claim reports, whose group each one is, and the words that make a message a possible claim." />
    {!data.telegramEnabled && <Alert tone="warning" title="Telegram isn’t set up"><p>The bot isn’t connected in this workspace.</p></Alert>}
    {!!waiting.length && <Alert tone="info" title={`${waiting.length} new driver ${waiting.length === 1 ? 'group' : 'groups'} to confirm`}><p>Turned on by themselves because their names look like driver groups. Check the driver and truck.</p></Alert>}
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px] xl:items-start">
      <Card>
        <CardHeader title="Groups the bot is in" description={`One group per driver. Reports from a driver’s group start with that driver and truck. A group shows here once someone adds ${data.botUsername ? `@${data.botUsername}` : 'the bot'}.`} />
        <Table caption="Telegram groups for claims" className="mt-3 border-t border-border" rows={data.chats} rowKey={chat => chat.id} columns={[
          { key: 'group', label: 'Group', primary: true, cell: chat => <>{chat.title ?? 'Untitled group'}<span className="block text-[13px] text-muted-foreground">{chat.leftAt ? 'The bot was removed' : `${chat.reports} ${chat.reports === 1 ? 'report' : 'reports'}`}</span></> },
          { key: 'who', label: 'Driver and truck', cell: chat => chat.purpose === 'DRIVER' ? <>{chat.driverName}<span className="block text-[13px] text-muted-foreground">{[chat.truckNumber ? `Truck ${chat.truckNumber}` : null, chat.mc, chat.confirmedAt ? null : 'from the group name, not confirmed'].filter(Boolean).join(' · ')}</span></>
            : chat.purpose === 'OTHER' ? <span className="text-muted-foreground">Not a driver’s group</span> : <span className="text-muted-foreground">—</span> },
          { key: 'on', label: 'Claim reports', cell: chat => chat.enabled ? <Badge label="On" tone="success" /> : <Badge label="Off" /> },
          { key: 'actions', label: 'Actions', srOnly: true, align: 'right', cell: chat => <Button size="sm" variant={chat.enabled && chat.purpose === 'DRIVER' && !chat.confirmedAt ? 'default' : 'outline'} onClick={() => setEditing(chat)}>
            {chat.enabled && chat.purpose === 'DRIVER' && !chat.confirmedAt ? 'Confirm' : 'Edit'}</Button> },
        ]} empty={<EmptyState compact title="No groups yet" description="Add the bot to a truck or team group; it shows here." />} />
      </Card>
      <Card>
        <CardHeader title="Settings" />
        <CardBody><form onSubmit={saveSettings} className="space-y-4">
          <Checkbox name="autoDriverGroups" label="Turn on new driver groups by themselves" defaultChecked={data.settings.autoDriverGroups} description="They wait for you to confirm the driver and truck. Other new groups stay off." />
          <Input name="driverPattern" label="A driver group’s name looks like" width="full" required defaultValue={data.settings.driverPattern} hint="Use <number> for the truck and <driver> for the driver." />
          <Textarea name="keywords" label="Keywords, one per line" rows={6} defaultValue={data.settings.keywords.join('\n')} hint="Whole words, any capitals. A message with one is kept as a possible claim, without a word from the bot." />
          <Checkbox name="keywordsOn" label="Look for keywords" defaultChecked={data.settings.keywordsOn} />
          <ul className="list-disc space-y-0.5 pl-5 text-[13px] text-muted-foreground"><li>Always on: /claim at the start of a message or photo caption</li><li>A reply of /claim, or /claim R-0031 to add to a report</li><li>#claim anywhere in a message, and #R-0031 to add to one</li></ul>
          <Notice message={error} error /><PendingHint pending={pending} />
          <Button type="submit" disabled={pending}>{pending ? 'Saving…' : 'Save settings'}</Button>
        </form></CardBody>
      </Card>
    </div>
    {editing && <GroupDialog chat={editing} mcs={data.mcs} onClose={() => setEditing(null)} />}
  </div>;
}
function GroupDialog({ chat, mcs, onClose }: { chat: ClaimGroups['chats'][number]; mcs: ClaimGroups['mcs']; onClose: () => void }) {
  const router = useRouter(), toast = useToast();
  const [purpose, setPurpose] = useState<'DRIVER' | 'OTHER'>(chat.purpose ?? 'DRIVER'), [enabled, setEnabled] = useState(chat.enabled || !chat.purpose);
  const [pending, setPending] = useState(false), [error, setError] = useState('');
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = new FormData(event.currentTarget);
    setPending(true); setError('');
    try {
      await mutate(`claim-reports/groups/${chat.id}`, 'PATCH', { version: chat.version, enabled, purpose, ...(purpose === 'DRIVER' ? { driverName: String(form.get('driverName') ?? ''), truckNumber: String(form.get('truckNumber') ?? '') } : {}),
        mcId: String(form.get('mcId') ?? '') || null });
      toast({ title: 'Group saved' }); onClose(); router.refresh();
    } catch (failure) { setError(errorMessage(failure, 'Unable to save the group.')); }
    finally { setPending(false); }
  }
  return <Dialog open onClose={onClose} busy={pending} title={chat.title ?? 'Group'} description="Reports from a driver’s group start with this driver and truck. Earlier reports and claims keep who it was then."
    actions={<Button type="submit" form="claim-group" disabled={pending}>{pending ? 'Saving…' : chat.confirmedAt ? 'Save' : 'Confirm'}</Button>}>
    <form id="claim-group" onSubmit={submit} className="space-y-4">
      <RadioGroup name="purpose" label="This group is for" value={purpose} onChange={value => setPurpose(value as 'DRIVER' | 'OTHER')} options={[{ value: 'DRIVER', label: 'One driver' },
        { value: 'OTHER', label: 'Something else', description: 'A team or office group: reports from it name no driver.' }]} />
      {purpose === 'DRIVER' && <div className="grid gap-4 sm:grid-cols-2"><Input name="driverName" label="Driver" required maxLength={120} width="full" defaultValue={chat.driverName ?? ''} hint="Typed until Safety adds drivers." />
        <Input name="truckNumber" label="Truck number" maxLength={40} width="full" defaultValue={chat.truckNumber ?? ''} /></div>}
      <Select name="mcId" label="MC" optional width="full" defaultValue={chat.mcId ?? ''} placeholder="Not set" options={mcs.map(mc => ({ value: mc.id, label: mc.name }))} />
      <Checkbox label="Take claim reports in this group" checked={enabled} onChange={event => setEnabled(event.target.checked)} />
      <Notice message={error} error /><PendingHint pending={pending} />
    </form>
  </Dialog>;
}
