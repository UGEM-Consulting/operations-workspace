'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Check, CircleDashed, FileText, Film, Image as ImageIcon, Link2, PenLine, Plus, Trash2, Upload } from 'lucide-react';
import { videoLength } from './types';
import { Alert, Notice } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { DescriptionList } from '@/components/ui/description-list';
import { Dialog } from '@/components/ui/dialog';
import { Field, Input, RadioGroup, Select, Textarea } from '@/components/ui/field';
import { LocalTime } from '@/components/ui/local-time';
import { PendingHint } from '@/components/ui/pending-hint';
import { Badge } from '@/components/ui/status-badge';
import { Timeline } from '@/components/ui/timeline';
import { useToast } from '@/components/ui/toast';
import { PageCrumb } from '@/components/shell-context';
import { PageHeader } from '@/components/workspace-ui';
import { ViewDocumentButton } from '@/features/documents/document-modal';
import { PhotoButton } from '@/features/documents/photo-modal';
import { imageForUpload, PhotoError } from '@/features/onboarding/photo';
import { errorMessage, mutate } from '@/lib/client-api';
import { fileToBase64, MAX_PDF_BYTES } from '@/lib/files';
import { ClaimForm, driverAndTruck, StatusChip } from './claims';
import { chargeDecisions, claimKinds, claimStatuses, dollars, evidenceNames, payers, policyName, readable, withFallback, type ChargeDecision, type ClaimDetail, type ClaimStatus } from './types';

const day = (value: string) => <LocalTime iso={`${value}T12:00:00Z`} format="date" />;
const STATE_WORDS: Record<string, [string, 'success' | 'info' | 'neutral' | 'warning']> = withFallback({ HAVE: ['On file', 'success'], TELEGRAM: ['From Telegram', 'info'], NOT_NEEDED: ['Not needed', 'neutral'], NEEDED: ['Still needed', 'warning'] }, key => [readable(key), 'neutral']);
const EVENT_WORDS: Record<string, string> = { CREATED: 'Claim started', UPDATED: 'Details changed', STATUS: 'Status changed', NOTE: 'Note', PAYMENT_ADDED: 'Payment recorded',
  PAYMENT_REMOVED: 'Payment removed', CHARGE: 'Driver charge decided', EVIDENCE: 'What it needs changed', FILE_ADDED: 'File added', FILE_REMOVED: 'File removed', LINKED: 'Linked to Safety', IMPORTED: 'Added from the spreadsheet',
  REPORT_ADDED: 'Report from Telegram added' };
function eventTitle(event: ClaimDetail['events'][number]) {
  const m = event.metadata;
  if (event.event === 'STATUS') return `${claimStatuses[m.to as ClaimStatus]?.[0] ?? 'Status changed'}`;
  if (event.event === 'PAYMENT_ADDED' || event.event === 'PAYMENT_REMOVED') return `${EVENT_WORDS[event.event]}: ${payers[m.payer as string] ?? ''} ${dollars(m.amount as number)}`;
  if (event.event === 'CHARGE') return m.decision === 'CHARGE' ? `Driver charged ${dollars(m.amount as number)}` : `Driver: ${chargeDecisions[m.decision as ChargeDecision]}`;
  if (event.event === 'EVIDENCE') return `${evidenceNames[m.item as string] ?? 'Item'} ${m.notNeeded ? 'marked not needed' : 'needed again'}`;
  if (event.event === 'REPORT_ADDED') return `${m.report ?? 'Report'} from Telegram added${typeof m.videos === 'number' && m.videos > 0 ? ` with ${m.videos} ${m.videos === 1 ? 'video' : 'videos'}` : ''}${typeof m.notKept === 'number' && m.notKept > 0 ? ` (${m.notKept} ${m.notKept === 1 ? 'file' : 'files'} couldn’t be kept)` : ''}${typeof m.later === 'number' && m.later > 0 ? `; ${m.later} ${m.later === 1 ? 'video is' : 'videos are'} still coming from Telegram` : ''}`;
  // Section 54: a video fetched after the claim was saved.
  if (event.event === 'REPORT_VIDEO') return m.kept ? `Video from ${m.report ?? 'the report'} added` : `Video from ${m.report ?? 'the report'} couldn’t be kept${m.tooLarge || m.reason === 'TOO_LARGE' ? ': too large for the bot (over 20 MB)'
    : m.reason === 'NOT_VIDEO' ? ': it isn’t a video the workspace can play' : m.reason === 'STORAGE' ? ': file storage failed (it can still be played on the report)' : ': Telegram didn’t send it'}`;
  if (event.event === 'UPDATED' && Array.isArray(m.fields)) return `Details changed: ${(m.fields as string[]).length} ${(m.fields as string[]).length === 1 ? 'field' : 'fields'}`;
  return EVENT_WORDS[event.event] ?? event.event;
}

/** A claim (section 50: ClaimScreen): what happened, what it still needs, its files, who paid, the driver charge and its timeline. */
export function ClaimPage({ data }: { data: ClaimDetail }) {
  const router = useRouter(), toast = useToast(), { claim } = data;
  const [editing, setEditing] = useState(false), [dialog, setDialog] = useState<'status' | 'payment' | 'charge' | 'file' | 'note' | null>(null), [error, setError] = useState('');
  // One quick action at a time, so a double click never sends twice.
  const [acting, setActing] = useState(false), [removing, setRemoving] = useState<Removing | null>(null);
  async function act(path: string, body: Record<string, unknown>, done: string) {
    if (acting) return;
    setActing(true); setError('');
    try { await mutate(`claims/${claim.id}/${path}`, 'POST', { version: claim.version, ...body }); toast({ title: done }); router.refresh(); }
    catch (failure) { setError(errorMessage(failure, 'Unable to save. Reload the page and try again.')); }
    finally { setActing(false); }
  }
  const policy = data.policies.find(item => item.id === claim.policyId);
  const options = { mcs: data.mcs, policies: data.policies };
  const paid = (payer: string) => data.payments.filter(payment => payment.payer === payer).reduce((sum, payment) => sum + payment.amount, 0);
  const needed = data.evidence.filter(item => item.state === 'NEEDED');
  return <div className="space-y-6">
    <PageCrumb label={claim.numberLabel} />
    <PageHeader title={`${claim.numberLabel} · ${claimKinds[claim.kind]}`} badge={<StatusChip claim={claim} />}
      meta={[claim.mc ?? 'No MC', claim.occurredOn ? <>Happened {day(claim.occurredOn)}</> : 'Date not recorded', driverAndTruck(claim)]}
      action={<div className="flex flex-wrap gap-2"><Button onClick={() => setDialog('status')}>Change status</Button>
        <Button variant="outline" onClick={() => setEditing(true)}><PenLine aria-hidden="true" className="size-4" />Edit details</Button></div>} />
    <Notice message={error} error />
    {claim.stale && <Alert tone="warning" title="No change in 30 days"><p>Add a note, a file or a payment when something happens, or close it if it’s done.</p></Alert>}
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px] xl:items-start">
      <div className="space-y-6">
        <Card>
          <CardHeader title="Details" />
          <CardBody>{editing ? <ClaimForm claim={claim} options={options} onDone={() => setEditing(false)} /> : <>
            <p className="mb-4 whitespace-pre-line text-sm">{claim.description}</p>
            <DescriptionList layout="rows" items={[
              { label: 'Where', value: claim.location }, { label: 'Load number', value: claim.loadNumber }, { label: 'Dispatcher', value: claim.dispatcherName },
              { label: 'Broker', value: [claim.broker, claim.brokerContact].filter(Boolean).join(' · ') || null }, { label: 'Amount claimed', value: claim.amountClaimed === null ? null : dollars(claim.amountClaimed) },
              { label: 'Policy', value: policy ? `${policyName(policy)} · ${policy.insurer} · ${policy.policyNumber}` : null },
              { label: 'Insurer’s claim number', value: claim.insurerClaimNumber }, { label: 'Adjuster', value: claim.adjuster },
            ].map(item => ({ ...item, emptyLabel: 'Not recorded' }))} /></>}</CardBody>
        </Card>
        <Card>
          <CardHeader title="What it needs" description={needed.length ? `Before filing with the insurer: ${needed.length} still needed.` : 'Everything this kind of claim needs is on file or not needed.'} />
          <CardBody><ul className="divide-y divide-border">{data.evidence.map(item => { const [label, tone] = STATE_WORDS[item.state]; return <li key={item.item} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
            <span className="flex items-center gap-2">{item.state === 'NEEDED' ? <CircleDashed aria-hidden="true" className="size-4 text-muted-foreground" /> : <Check aria-hidden="true" className="size-4 text-success" />}{evidenceNames[item.item]}</span>
            <span className="flex items-center gap-2"><Badge label={item.files > 1 ? `${item.files} files` : label} tone={tone} />
              {item.state === 'NEEDED' && <Button size="sm" variant="ghost" disabled={acting} onClick={() => void act('evidence', { item: item.item, notNeeded: true }, 'Marked not needed')}>Not needed</Button>}
              {item.state === 'NOT_NEEDED' && <Button size="sm" variant="ghost" disabled={acting} onClick={() => void act('evidence', { item: item.item, notNeeded: false }, 'Needed again')}>Needed after all</Button>}</span>
          </li>; })}</ul></CardBody>
        </Card>
        <Card>
          <CardHeader title="Photos and files" actions={data.storageEnabled ? <Button size="sm" variant="outline" onClick={() => setDialog('file')}><Upload aria-hidden="true" className="size-4" />Add</Button> : undefined} />
          <CardBody>{data.files.length ? <ul className="divide-y divide-border">{data.files.map(file => { const url = `/api/backend/claims/${claim.id}/files/${file.id}`, photo = file.contentType === 'image/jpeg', video = file.contentType.startsWith('video/');
            const fileName = file.name ?? (file.item ? evidenceNames[file.item] : photo ? 'Photo' : video ? 'Video' : 'File');
            return <li key={file.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
              <span className="flex min-w-0 items-center gap-2">{photo ? <ImageIcon aria-hidden="true" className="size-4 shrink-0" /> : video ? <Film aria-hidden="true" className="size-4 shrink-0" /> : <FileText aria-hidden="true" className="size-4 shrink-0" />}
                <span className="min-w-0">{fileName}<span className="block text-[13px] text-muted-foreground">
                  {file.source === 'TELEGRAM' ? 'From Telegram' : `Added by ${file.by ?? 'someone'}`} · <LocalTime iso={file.createdAt} format="date" />{video && file.durationSeconds != null ? ` · ${videoLength(file.durationSeconds)}` : ''}</span></span></span>
              <span className="flex gap-1">{video ? <PhotoButton photos={[{ src: `${url}/link`, title: file.name ?? 'Video', meta: file.durationSeconds != null ? videoLength(file.durationSeconds) : undefined, alt: file.name ?? 'Claim video',
                video: { download: `${url}/download-link`, name: file.contentType === 'video/quicktime' ? 'video.mov' : 'video.mp4' } }]} src={`${url}/link`} label={`Play ${file.name ?? 'video'}`} className="inline-flex h-8 items-center rounded-sm px-2 text-sm font-medium hover:bg-accent">Play</PhotoButton>
                : photo ? <PhotoButton photos={[{ src: url, title: file.name ?? 'Photo', alt: file.name ?? 'Claim photo' }]} src={url} label={`View ${file.name ?? 'photo'}`} className="inline-flex h-8 items-center rounded-sm px-2 text-sm font-medium hover:bg-accent">View</PhotoButton> : <ViewDocumentButton documents={[{ url, title: file.name ?? 'Claim file' }]}>View</ViewDocumentButton>}
                <Button size="sm" variant="ghost" aria-label={`Remove ${fileName}`} disabled={acting} onClick={() => setRemoving({ path: `files/${file.id}/remove`, what: fileName, file: true })}><Trash2 aria-hidden="true" className="size-4" /></Button></span>
            </li>; })}</ul> : <p className="text-sm text-muted-foreground">No photos or files yet.</p>}</CardBody>
        </Card>
        <Card>
          <CardHeader title="Timeline" description="Every change and note, with who made it." actions={<Button size="sm" variant="outline" onClick={() => setDialog('note')}><Plus aria-hidden="true" className="size-4" />Add note</Button>} />
          <CardBody><Timeline items={data.events.map(event => ({ id: event.id, title: eventTitle(event), body: event.note ?? undefined, meta: <>{event.by ?? 'The workspace'} · <LocalTime iso={event.createdAt} /></> }))} /></CardBody>
        </Card>
      </div>
      <div className="space-y-6">
        <Card>
          <CardHeader title="Who pays" description="Recorded here; the workspace moves no money." actions={<Button size="sm" variant="outline" onClick={() => setDialog('payment')}><Plus aria-hidden="true" className="size-4" />Add</Button>} />
          <CardBody className="space-y-3">
            <DescriptionList layout="rows" items={['INSURANCE', 'DRIVER', 'BROKER', 'COMPANY'].map(payer => ({ label: payers[payer], value: paid(payer) ? dollars(paid(payer)) : null, emptyLabel: '—' }))} />
            <p className="text-sm font-medium">Cost to the company: {dollars(claim.companyCost)}</p>
            {!!data.payments.length && <ul className="space-y-1 text-[13px] text-muted-foreground">{data.payments.map(payment => <li key={payment.id} className="flex items-center justify-between gap-2">
              <span>{payers[payment.payer]} {dollars(payment.amount)}{payment.paidOn ? <> · {day(payment.paidOn)}</> : null}{payment.note ? ` · ${payment.note}` : ''}</span>
              <Button size="sm" variant="ghost" aria-label={`Remove ${payers[payment.payer]} ${dollars(payment.amount)}`} disabled={acting}
                onClick={() => setRemoving({ path: `payments/${payment.id}/remove`, what: `${payers[payment.payer]} ${dollars(payment.amount)}`, file: false })}><Trash2 aria-hidden="true" className="size-4" /></Button></li>)}</ul>}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Charging the driver" actions={<Button size="sm" variant="outline" onClick={() => setDialog('charge')}>{claim.chargeDecision === 'UNDECIDED' ? 'Decide' : 'Change'}</Button>} />
          <CardBody className="text-sm">{claim.chargeDecision === 'CHARGE' ? <p>Charge {dollars(claim.chargeAmount)}{policy?.deductible ? ` (deductible ${dollars(policy.deductible)})` : ''}</p>
            : <p>{chargeDecisions[claim.chargeDecision]}{claim.chargeReason ? ` · ${claim.chargeReason}` : ''}</p>}</CardBody>
        </Card>
        <LinkCard data={data} act={act} acting={acting} />
      </div>
    </div>
    {dialog === 'status' && <StatusDialog data={data} onClose={() => setDialog(null)} />}
    {dialog === 'payment' && <PaymentDialog data={data} onClose={() => setDialog(null)} />}
    {dialog === 'charge' && <ChargeDialog data={data} deductible={policy?.deductible ?? null} onClose={() => setDialog(null)} />}
    {dialog === 'file' && <FileDialog data={data} onClose={() => setDialog(null)} />}
    {dialog === 'note' && <NoteDialog data={data} onClose={() => setDialog(null)} />}
    {removing && <RemoveDialog data={data} removing={removing} onClose={() => setRemoving(null)} />}
  </div>;
}

/** The typed driver and truck, and the records Safety added that match them, offered for linking (ClaimLinkScreen). */
function LinkCard({ data, act, acting }: { data: ClaimDetail; act: (path: string, body: Record<string, unknown>, done: string) => Promise<void>; acting: boolean }) {
  const { claim, suggestions } = data, same = suggestions.sameName;
  // Their other claims and Telegram groups typed with the same name, linked in the same step.
  const others = same ? [same.claims ? `${same.claims} other ${same.claims === 1 ? 'claim' : 'claims'}` : '', same.groups ? `their Telegram ${same.groups === 1 ? 'group' : 'groups'}` : ''].filter(Boolean).join(' and ') : '';
  return <Card>
    <CardHeader title="Driver and truck" description="Typed on the claim; linked once Safety adds them. What was typed stays." />
    <CardBody className="space-y-3 text-sm">
      <DescriptionList layout="rows" items={[{ label: 'Driver', value: claim.linkedDriver ? `${claim.linkedDriver} (linked)` : claim.driverName ? `${claim.driverName} (typed)` : null, emptyLabel: 'Not recorded' },
        { label: 'Truck', value: claim.linkedUnit ? `${claim.linkedUnit} (linked)` : claim.truckNumber ? `${claim.truckNumber} (typed)` : null, emptyLabel: 'Not recorded' }]} />
      {!claim.driverId && suggestions.drivers.map(driver => <div key={driver.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border p-2.5">
        <span>Safety has {driver.name}{others ? <span className="block text-[13px] text-muted-foreground">Also links {others}</span> : null}</span>
        <Button size="sm" variant="outline" disabled={acting} onClick={() => void act('link', { driverId: driver.id, ...(others ? { everywhere: true } : {}) }, 'Driver linked')}><Link2 aria-hidden="true" className="size-4" />Link</Button></div>)}
      {!claim.unitId && suggestions.units.map(unit => <div key={unit.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border p-2.5">
        <span>Safety has unit {unit.number}</span><Button size="sm" variant="outline" disabled={acting} onClick={() => void act('link', { unitId: unit.id }, 'Truck linked')}><Link2 aria-hidden="true" className="size-4" />Link</Button></div>)}
    </CardBody>
  </Card>;
}

function useClaimAction(data: ClaimDetail, onClose: () => void) {
  const router = useRouter(), toast = useToast();
  const [pending, setPending] = useState(false), [error, setError] = useState('');
  async function run(path: string, body: Record<string, unknown>, done: string) {
    if (pending) return;
    setPending(true); setError('');
    try { await mutate(`claims/${data.claim.id}/${path}`, 'POST', { version: data.claim.version, ...body }); toast({ title: done }); onClose(); router.refresh(); }
    catch (failure) { setError(errorMessage(failure, 'Unable to save. Your entries have been kept.')); }
    finally { setPending(false); }
  }
  return { pending, error, setError, run };
}

interface Removing { path: string; what: string; file: boolean }
/** Asks before a file or a payment comes off the claim; the timeline keeps that it was there. */
function RemoveDialog({ data, removing, onClose }: { data: ClaimDetail; removing: Removing; onClose: () => void }) {
  const { pending, error, run } = useClaimAction(data, onClose);
  return <Dialog open onClose={onClose} busy={pending} tone="danger" size="sm" title={removing.file ? 'Remove this file?' : 'Remove this payment?'}
    description={removing.file ? `${removing.what} comes off ${data.claim.numberLabel} and no longer opens. The timeline keeps that it was there.`
      : `${removing.what} comes off ${data.claim.numberLabel}. The timeline keeps that it was recorded.`}
    actions={<Button variant="destructive" disabled={pending} onClick={() => void run(removing.path, {}, removing.file ? 'File removed' : 'Payment removed')}>{pending ? 'Removing…' : 'Remove'}</Button>}>
    <Notice message={error} error /><PendingHint pending={pending} />
  </Dialog>;
}

function StatusDialog({ data, onClose }: { data: ClaimDetail; onClose: () => void }) {
  const { claim } = data, { pending, error, run } = useClaimAction(data, onClose);
  const [status, setStatus] = useState<ClaimStatus>(claim.status === 'OPEN' ? 'FILED' : claim.status === 'FILED' ? 'SETTLED' : 'OPEN');
  const needed = data.evidence.filter(item => item.state === 'NEEDED');
  return <Dialog open onClose={onClose} busy={pending} title="Change status" description={`${claim.numberLabel} is ${claimStatuses[claim.status][0].toLowerCase()}.`}
    actions={<Button type="submit" form="claim-status" disabled={pending}>{pending ? 'Saving…' : 'Save'}</Button>}>
    <form id="claim-status" className="space-y-4" onSubmit={event => { event.preventDefault(); const form = new FormData(event.currentTarget);
      void run('status', { status, note: String(form.get('note') ?? ''), ...(status === 'FILED' ? { insurerClaimNumber: String(form.get('insurerClaimNumber') ?? ''), adjuster: String(form.get('adjuster') ?? '') } : {}) }, 'Status changed'); }}>
      <RadioGroup name="status" label="Status" value={status} onChange={value => setStatus(value as ClaimStatus)} options={(Object.keys(claimStatuses) as ClaimStatus[]).filter(value => value !== claim.status)
        .map(value => ({ value, label: claimStatuses[value][0], description: value === 'DISMISSED' ? 'Nothing was owed.' : undefined }))} />
      {status === 'FILED' && <>
        {!!needed.length && <Alert tone="warning" title="Still needed before filing"><ul className="list-disc pl-4">{needed.map(item => <li key={item.item}>{evidenceNames[item.item]}</li>)}</ul></Alert>}
        <div className="grid gap-4 sm:grid-cols-2"><Input name="insurerClaimNumber" label="Insurer’s claim number" required maxLength={60} width="full" defaultValue={claim.insurerClaimNumber ?? ''} />
          <Input name="adjuster" label="Adjuster" required maxLength={160} width="full" defaultValue={claim.adjuster ?? ''} /></div></>}
      <Textarea name="note" label="Note" optional maxLength={2000} rows={3} />
      <Notice message={error} error /><PendingHint pending={pending} />
    </form>
  </Dialog>;
}

function PaymentDialog({ data, onClose }: { data: ClaimDetail; onClose: () => void }) {
  const { pending, error, run } = useClaimAction(data, onClose);
  return <Dialog open onClose={onClose} busy={pending} title="Record a payment" description="Who paid, how much and when. Recorded only."
    actions={<Button type="submit" form="claim-payment" disabled={pending}>{pending ? 'Saving…' : 'Record'}</Button>}>
    <form id="claim-payment" className="space-y-4" onSubmit={event => { event.preventDefault(); const form = new FormData(event.currentTarget);
      void run('payments', { payer: String(form.get('payer')), amount: Number(String(form.get('amount')).replace(/[$,\s]/g, '')), paidOn: String(form.get('paidOn') ?? '') || undefined, note: String(form.get('note') ?? '') || undefined }, 'Payment recorded'); }}>
      <Select name="payer" label="Paid by" required width="full" options={Object.entries(payers).map(([value, label]) => ({ value, label }))} />
      <div className="grid gap-4 sm:grid-cols-2"><Input name="amount" label="Amount" required inputMode="decimal" width="full" /><Input name="paidOn" label="Date" type="date" optional width="full" /></div>
      <Input name="note" label="Note" optional maxLength={300} width="full" hint="For example: taken off the rate confirmation." />
      <Notice message={error} error /><PendingHint pending={pending} />
    </form>
  </Dialog>;
}

/** Charging the driver (ClaimChargeScreen): the policy's deductible by default, not charged with why, can't (they left), or later. */
function ChargeDialog({ data, deductible, onClose }: { data: ClaimDetail; deductible: number | null; onClose: () => void }) {
  const { claim } = data, { pending, error, run } = useClaimAction(data, onClose);
  const [decision, setDecision] = useState<ChargeDecision>(claim.chargeDecision === 'UNDECIDED' ? 'CHARGE' : claim.chargeDecision);
  return <Dialog open onClose={onClose} busy={pending} title="Charging the driver" description={`${driverAndTruck(claim)} · ${claim.numberLabel}`}
    actions={<Button type="submit" form="claim-charge" disabled={pending}>{pending ? 'Saving…' : 'Save'}</Button>}>
    <form id="claim-charge" className="space-y-4" onSubmit={event => { event.preventDefault(); const form = new FormData(event.currentTarget);
      void run('charge', { decision, ...(decision === 'CHARGE' ? { amount: Number(String(form.get('amount')).replace(/[$,\s]/g, '')) } : {}),
        ...(decision === 'NO_CHARGE' || decision === 'CANT_CHARGE' ? { reason: String(form.get('reason') ?? '') || undefined } : {}) }, 'Decision saved'); }}>
      <RadioGroup name="decision" label="Decision" value={decision} onChange={value => setDecision(value as ChargeDecision)} options={[
        { value: 'CHARGE', label: 'Charge the driver', description: deductible ? `The policy’s deductible is ${dollars(deductible)}.` : undefined },
        { value: 'NO_CHARGE', label: 'Don’t charge', description: 'Say why.' }, { value: 'CANT_CHARGE', label: 'Can’t charge', description: 'The driver left.' },
        { value: 'UNDECIDED', label: 'Decide later' }]} />
      {decision === 'CHARGE' && <Input name="amount" label="Amount" required inputMode="decimal" width="sm" defaultValue={claim.chargeAmount ?? deductible ?? ''} />}
      {decision === 'NO_CHARGE' && <Textarea name="reason" label="Why not" required maxLength={500} rows={2} defaultValue={claim.chargeReason ?? ''} />}
      {decision === 'CANT_CHARGE' && <Input name="reason" label="Note" optional maxLength={500} width="full" defaultValue="The driver left." />}
      <Notice message={error} error /><PendingHint pending={pending} />
    </form>
  </Dialog>;
}

function FileDialog({ data, onClose }: { data: ClaimDetail; onClose: () => void }) {
  const { pending, error, setError, run } = useClaimAction(data, onClose);
  const [fileError, setFileError] = useState('');
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget), file = form.get('file') as File | null;
    setFileError(''); setError('');
    try {
      if (!file || !file.size) throw new PhotoError('Choose a photo or a PDF.');
      const pdf = file.type === 'application/pdf';
      if (pdf && file.size > MAX_PDF_BYTES) throw new PhotoError('The PDF is larger than 3 MB.');
      const body = pdf ? { file: await fileToBase64(file) } : { photo: await imageForUpload(file, { maxSide: 2000, maxBytes: 1_500_000 }) };
      await run('files', { ...body, item: String(form.get('item') ?? '') || undefined, name: String(form.get('name') ?? '') || undefined }, 'File added');
    } catch (failure) { if (failure instanceof PhotoError) setFileError(failure.message); else setError(errorMessage(failure, 'This file couldn’t be prepared. Try another photo or a PDF.')); }
  }
  return <Dialog open onClose={onClose} busy={pending} title="Add a photo or file" actions={<Button type="submit" form="claim-file" disabled={pending}>{pending ? 'Uploading…' : 'Add'}</Button>}>
    <form id="claim-file" className="space-y-4" onSubmit={event => void submit(event)}>
      <Select name="item" label="What it shows" optional width="full" placeholder="Something else" options={data.evidence.map(item => ({ value: item.item, label: evidenceNames[item.item] }))} />
      <Input name="name" label="Name" optional maxLength={160} width="full" hint="For example: Receiver’s notes on the BOL." />
      <Field id="claim-file-input" label="Photo or PDF" hint="A photo, or one PDF up to 3 MB." error={fileError}>
        <input id="claim-file-input" name="file" type="file" accept="application/pdf,image/jpeg,image/png,image/heic" required onChange={() => setFileError('')}
          className="block w-full text-sm file:mr-3 file:min-h-9 file:cursor-pointer file:rounded-sm file:border file:border-input file:bg-card file:px-3 file:text-sm file:font-medium file:shadow-xs hover:file:bg-accent" /></Field>
      <Notice message={error} error /><PendingHint pending={pending} />
    </form>
  </Dialog>;
}

function NoteDialog({ data, onClose }: { data: ClaimDetail; onClose: () => void }) {
  const { pending, error, run } = useClaimAction(data, onClose);
  return <Dialog open onClose={onClose} busy={pending} title="Add a note" actions={<Button type="submit" form="claim-note" disabled={pending}>{pending ? 'Saving…' : 'Add note'}</Button>}>
    <form id="claim-note" className="space-y-4" onSubmit={event => { event.preventDefault(); void run('notes', { note: String(new FormData(event.currentTarget).get('note') ?? '') }, 'Note added'); }}>
      <Textarea name="note" label="Note" required maxLength={2000} rows={4} hint="Never an SSN, medical details or bank details." />
      <Notice message={error} error /><PendingHint pending={pending} />
    </form>
  </Dialog>;
}
