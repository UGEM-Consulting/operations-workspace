'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Banknote, Calendar, Check, CircleDashed, Ellipsis, FileText, Film, Image as ImageIcon, Link2, Lock, Mail, PenLine, Play, Plus, Trash2, Upload } from 'lucide-react';
import { ConfirmDialog, CorrespondenceCard, dayText, CorrespondenceDialog, FootageDialog, HoldAlert, HoldDialog, IncidentDialog, IncidentSection, KeyDatesCard, KeyDatesDialog, ReserveDialog, reserveRow } from './claim-workflow';
import { videoLength } from './types';
import { Alert, Notice } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { DescriptionList } from '@/components/ui/description-list';
import { DropdownMenu } from '@/components/ui/dropdown-menu';
import { Dialog } from '@/components/ui/dialog';
import { Checkbox, Field, Input, inputClass, RadioGroup, Select, Textarea } from '@/components/ui/field';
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
import { cn } from '@/lib/utils';
import { ClaimForm, driverAndTruck, StatusChip, type EditState } from './claims';
import { CLAIMS_DETAILS_EVENT, type DetailsPrefill } from '@/features/co-driver/claims-fill';
import { UploadingRow, useVideoUpload, VideoDialog } from './claim-video';
import { sizeLabel } from './video-files';
import { chargeBases, chargeDecisions, claimKinds, claimStatuses, dollars, evidenceNames, OPEN_CLAIM_STATUSES, payers, policyName, readable, readAmount, toldHow, withFallback, type ChargeDecision, type ClaimDetail, type ClaimStatus } from './types';

/** A file's day as text for the viewer's line (US Eastern, the same on the server and in the browser). */
const fileDay = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'America/New_York' });
const day = (value: string) => <LocalTime iso={`${value}T12:00:00Z`} format="date" />;
const STATE_WORDS: Record<string, [string, 'success' | 'info' | 'neutral' | 'warning']> = withFallback({ HAVE: ['On file', 'success'], TELEGRAM: ['From Telegram', 'info'], NOT_NEEDED: ['Not needed', 'neutral'], NEEDED: ['Still needed', 'warning'] }, key => [readable(key), 'neutral']);
const EVENT_WORDS: Record<string, string> = { CREATED: 'Claim started', UPDATED: 'Details changed', STATUS: 'Status changed', NOTE: 'Note', PAYMENT_ADDED: 'Payment recorded',
  PAYMENT_REMOVED: 'Payment removed', CHARGE: 'Driver charge decided', EVIDENCE: 'What it needs changed', FILE_ADDED: 'File added', VIDEO_ADDED: 'Video added', FILE_REMOVED: 'File removed', LINKED: 'Linked to Safety', IMPORTED: 'Added from the spreadsheet',
  REPORT_ADDED: 'Report from Telegram added',
  // Section 56.
  DATES: 'Key dates changed', RESPOND_DONE: 'Respond-by date done', RESERVE: 'Insurer’s reserve', CORRESPONDENCE: 'Correspondence added', CORRESPONDENCE_REMOVED: 'Correspondence removed',
  HOLD_ON: 'Litigation hold on', HOLD_OFF: 'Litigation hold ended', INCIDENT_LINKED: 'Safety incident linked', INCIDENT_ASKED: 'Safety asked to record the accident' };
const CO_DRIVER_FIELDS: Record<string, string> = { kind: 'kind', location: 'where', description: 'what happened', loadNumber: 'load number', brokerContact: 'broker’s contact' };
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
  // Section 72: what an added file or video shows (Rate confirmation included).
  if ((event.event === 'FILE_ADDED' || event.event === 'VIDEO_ADDED') && typeof m.item === 'string') return `${EVENT_WORDS[event.event]} · ${evidenceNames[m.item]}`;
  // Section 56.
  if (event.event === 'FOOTAGE') return m.saved ? 'Dashcam and ELD footage marked saved' : 'Footage no longer marked saved';
  if (event.event === 'RESERVE') return m.amount === null ? 'Insurer’s reserve cleared' : `Insurer’s reserve: ${dollars(m.amount as number)}${typeof m.from === 'number' ? ` (was ${dollars(m.from)})` : ''}`;
  if (event.event === 'INCIDENT_LINKED') return m.linked ? `Safety incident linked${m.bySafety ? ' by Safety' : ''}` : (m.why === 'driver' ? 'Safety incident link taken off: the driver changed' : m.why === 'kind' ? 'Safety incident link taken off: the claim is no longer an accident or our truck' : 'Safety incident link taken off');
  // Section 80: the fields Co-driver filled that were saved as they were, and who checked them; a field the manager changed counts as theirs.
  if (event.event === 'CREATED' && m.coDriver && typeof m.coDriver === 'object' && Array.isArray((m.coDriver as { fields?: unknown }).fields)) {
    const made = m.coDriver as { fields: string[]; checkedBy?: string };
    return `Claim started · filled by Co-driver, checked by ${made.checkedBy || event.by || 'the manager'}: ${made.fields.map(field => CO_DRIVER_FIELDS[field] ?? field).join(', ')}`;
  }
  if (event.event === 'UPDATED' && m.coDriver && typeof m.coDriver === 'object' && Array.isArray((m.coDriver as { fields?: unknown }).fields)) {
    const made = m.coDriver as { fields: string[]; checkedBy?: string };
    return `Details changed · filled by Co-driver, checked by ${made.checkedBy || event.by || 'the manager'}: ${made.fields.map(field => CO_DRIVER_FIELDS[field] ?? field).join(', ')}`;
  }
  // A note saved from a Co-driver answer (slice 2): the note itself shows under it.
  if (event.event === 'NOTE' && m.coDriver && typeof m.coDriver === 'object') return `Note · from Co-driver, checked by ${(m.coDriver as { checkedBy?: string }).checkedBy || event.by || 'the manager'}`;
  if (event.event === 'UPDATED' && Array.isArray(m.fields)) return `Details changed: ${(m.fields as string[]).length} ${(m.fields as string[]).length === 1 ? 'field' : 'fields'}`;
  return EVENT_WORDS[event.event] ?? event.event;
}

/** A claim (section 50: ClaimScreen): what happened, what it still needs, its files, who paid, the driver charge and its timeline. */
export function ClaimPage({ data }: { data: ClaimDetail }) {
  const router = useRouter(), toast = useToast(), { claim } = data;
  const [editing, setEditing] = useState(false), [error, setError] = useState('');
  const [dialog, setDialog] = useState<'status' | 'payment' | 'charge' | 'file' | 'video' | 'note' | 'dates' | 'respondDone' | 'footage' | 'reserve' | 'correspondence' | 'hold' | 'incident' | null>(null);
  const [removingEntry, setRemovingEntry] = useState<{ id: string; what: string } | null>(null);
  // Section 56: older APIs send none of these; the new cards and actions then stay away.
  const workflow = claim.receivedOn !== undefined, held = !!claim.holdAt;
  // One quick action at a time, so a double click never sends twice.
  const [acting, setActing] = useState(false), [removing, setRemoving] = useState<Removing | null>(null);
  // While Edit details is open every other action waits (ClaimEditModeScreen): each would change the claim's version under the edit.
  const [edit, setEdit] = useState<EditState>({ changes: 0, pending: false }), busy = acting || editing;
  // Section 72: the upload belongs to the page, so closing its dialog keeps it going as a row in Photos and files.
  const video = useVideoUpload(data, () => setDialog(current => current === 'video' ? null : current)), canAddVideo = data.storageEnabled && !!data.videoUpload;
  const startEditing = () => { setEdit({ changes: 0, pending: false }); setPrefill(null); setEditing(true); };
  // Section 80 slice 2: Co-driver's Open Edit details opens Edit details here, filled in and marked; while it's open, or another action
  // is busy, the chat's button waits for the claim as it is.
  const [prefill, setPrefill] = useState<DetailsPrefill | null>(null);
  useEffect(() => {
    function open(event: Event) {
      const detail = (event as CustomEvent<DetailsPrefill>).detail;
      if (!detail || detail.claimId !== claim.id) return;
      if (editing || acting) { toast({ title: 'Finish or cancel what you are changing first, then open Edit details again.' }); return; }
      setEdit({ changes: 0, pending: false }); setPrefill(detail); setEditing(true);
    }
    window.addEventListener(CLAIMS_DETAILS_EVENT, open);
    return () => window.removeEventListener(CLAIMS_DETAILS_EVENT, open);
  }, [claim.id, editing, acting, toast]);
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
  // Play opens the viewer on that video with arrows between all the claim's videos, each saying who added it (ClaimVideoAddedViewerScreen).
  const claimVideos = data.files.filter(file => file.contentType.startsWith('video/')).map(file => {
    const url = `/api/backend/claims/${claim.id}/files/${file.id}`;
    const meta = [file.source === 'TELEGRAM' ? 'From Telegram' : `Added by ${file.by ?? 'someone'}`, fileDay(file.createdAt), file.durationSeconds != null ? videoLength(file.durationSeconds) : '',
      file.source === 'UPLOAD' && file.byteSize ? sizeLabel(file.byteSize) : '', file.item ? evidenceNames[file.item] : ''].filter(Boolean).join(' · ');
    return { src: `${url}/link`, title: file.name ?? 'Video', meta, alt: file.name ?? 'Claim video', video: { download: `${url}/download-link`, name: file.contentType === 'video/quicktime' ? 'video.mov' : 'video.mp4' } };
  });
  return <div className="space-y-6">
    <PageCrumb label={claim.numberLabel} />
    <PageHeader title={`${claim.numberLabel} · ${claimKinds[claim.kind]}`} badge={<StatusChip claim={claim} />}
      meta={[claim.mc ?? 'No MC', claim.occurredOn ? <>Happened {day(claim.occurredOn)}</> : 'Date not recorded', driverAndTruck(claim)]}
      // Off while the details are edited in place: Save or Cancel there first.
      action={<div className="flex flex-wrap gap-2"><Button disabled={editing} onClick={() => setDialog('status')}>Change status</Button>
        <Button variant="outline" disabled={editing} onClick={startEditing}><PenLine aria-hidden="true" className="size-4" />Edit details</Button>
        {workflow && <DropdownMenu label="More actions" triggerIcon={Ellipsis} align="end" items={[
          { label: 'Key dates', icon: Calendar, onSelect: () => setDialog('dates'), disabled: editing },
          { label: 'Insurer’s reserve', icon: Banknote, onSelect: () => setDialog('reserve'), disabled: editing },
          { label: 'Add correspondence', icon: Mail, onSelect: () => setDialog('correspondence'), disabled: editing },
          ...(claim.driverId && ['AUTO_LIABILITY', 'OWN_EQUIPMENT'].includes(claim.kind) && data.incident !== undefined ? [{ label: 'Safety incident', icon: Link2, onSelect: () => setDialog('incident'), disabled: editing }] : []),
          { separator: true as const }, { label: held ? 'End litigation hold' : 'Litigation hold', icon: Lock, onSelect: () => setDialog('hold'), disabled: editing }]} />}</div>} />
    <Notice message={error} error />
    <HoldAlert data={data} onEnd={() => setDialog('hold')} busy={busy} />
    {editing && <Alert tone="info" title="Editing details"><p>The rest of the claim waits until you save or cancel, so nothing changes it meanwhile.</p></Alert>}
    {claim.stale && <Alert tone="warning" title="No change in 30 days"><p>Add a note, a file or a payment when something happens, or close it if it’s done.</p></Alert>}
    {/* One column below xl, where the side cards (Who pays, Charging the driver, Driver and truck) come right after Details and the
        Timeline comes last (ClaimPhoneOrderScreen): the two column wrappers are display: contents there, so CSS order places the cards. */}
    <div className="flex flex-col gap-6 xl:grid xl:grid-cols-[minmax(0,1fr)_380px] xl:items-start">
      <div className="contents xl:block xl:space-y-6">
        <Card className="order-1">
          <CardHeader title="Details" />
          <CardBody>{editing ? <ClaimForm key={prefill?.useId ?? 'edit'} claim={claim} options={options} onDone={() => { setEditing(false); setPrefill(null); }} onEditState={setEdit} prefill={prefill ?? undefined} /> : <>
            <p className="mb-4 whitespace-pre-line text-sm">{claim.description}</p>
            <DescriptionList layout="rows" items={[
              { label: 'Where', value: claim.location }, { label: 'Load number', value: claim.loadNumber }, { label: 'Dispatcher', value: claim.dispatcherName },
              { label: 'Broker', value: [claim.broker, claim.brokerContact].filter(Boolean).join(' · ') || null }, { label: 'Amount claimed', value: claim.amountClaimed === null ? null : dollars(claim.amountClaimed) },
              { label: 'Policy', value: policy ? <>{`${policyName(policy)} · ${policy.insurer} · ${policy.policyNumber}`}{data.policyInForce != null && claim.occurredOn ? <span className={cn('block text-[13px]', data.policyInForce ? 'text-muted-foreground' : 'text-danger')}>{data.policyInForce ? 'In force' : 'Not in force'} on {day(claim.occurredOn)}</span> : null}</> : null },
              { label: 'Insurer’s claim number', value: claim.insurerClaimNumber }, { label: 'Adjuster', value: claim.adjuster },
            ].map(item => ({ ...item, emptyLabel: 'Not recorded' }))} /></>}</CardBody>
        </Card>
        {workflow && <KeyDatesCard className="order-0" data={data} busy={busy} onEdit={() => setDialog('dates')} onDone={() => setDialog('respondDone')} />}
        <Card className="order-5">
          <CardHeader title="What it needs" description={needed.length ? `Before filing with the insurer: ${needed.length} still needed.` : 'Everything this kind of claim needs is on file or not needed.'} />
          <CardBody><ul className="divide-y divide-border">{data.evidence.map(item => { const [label, tone] = STATE_WORDS[item.state]; return <li key={item.item} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
            <span className="flex items-center gap-2">{item.state === 'NEEDED' ? <CircleDashed aria-hidden="true" className="size-4 text-muted-foreground" /> : <Check aria-hidden="true" className="size-4 text-success" />}<span>{evidenceNames[item.item]}
              {item.item === 'FOOTAGE' && claim.footageNote ? <span className="block text-[13px] text-muted-foreground">Saved{claim.footageSavedBy ? ` by ${claim.footageSavedBy}` : ''}: {claim.footageNote}</span> : null}</span></span>
            <span className="flex items-center gap-2"><Badge label={item.files > 1 ? `${item.files} files` : label} tone={tone} />
              {item.item === 'FOOTAGE' && item.state === 'NEEDED' && OPEN_CLAIM_STATUSES.includes(claim.status) && <Button size="sm" variant="outline" disabled={busy} onClick={() => setDialog('footage')}>Mark saved</Button>}
              {item.item === 'FOOTAGE' && claim.footageSavedAt && OPEN_CLAIM_STATUSES.includes(claim.status) && <Button size="sm" variant="ghost" disabled={busy} onClick={() => setDialog('footage')}>Edit<span className="sr-only"> saved footage</span></Button>}
              {item.state === 'NEEDED' && <Button size="sm" variant="ghost" disabled={busy} onClick={() => void act('evidence', { item: item.item, notNeeded: true }, 'Marked not needed')}>Not needed</Button>}
              {item.state === 'NOT_NEEDED' && <Button size="sm" variant="link" disabled={busy} onClick={() => void act('evidence', { item: item.item, notNeeded: false }, 'Marked as needed')}>Mark as needed</Button>}</span>
          </li>; })}</ul></CardBody>
        </Card>
        <Card className="order-6">
          <CardHeader title="Photos and files" actions={data.storageEnabled ? <>
            {/* From 640px Add and Add video side by side; on a phone one Add menu holds both (ClaimVideoAddPhoneScreen). */}
            <div className={cn('gap-2', canAddVideo ? 'hidden sm:flex' : 'flex')}><Button size="sm" variant="outline" disabled={editing} onClick={() => setDialog('file')}><Upload aria-hidden="true" className="size-4" />Add</Button>
              {canAddVideo && <Button size="sm" variant="outline" disabled={editing || !!video.active} onClick={() => setDialog('video')}><Play aria-hidden="true" className="size-4" />Add video</Button>}</div>
            {canAddVideo && <div className="sm:hidden"><DropdownMenu triggerLabel="Add" triggerIcon={Plus} align="end" items={[
              { label: 'Photos or PDFs', icon: ImageIcon, onSelect: () => setDialog('file'), disabled: editing },
              { label: 'Video', icon: Play, onSelect: () => setDialog('video'), disabled: editing || !!video.active }]} /></div>}</> : undefined} />
          <CardBody>{data.files.length || video.active ? <ul className="divide-y divide-border">{dialog !== 'video' && <UploadingRow video={video} onOpen={() => setDialog('video')} />}{data.files.map(file => { const url = `/api/backend/claims/${claim.id}/files/${file.id}`, photo = file.contentType === 'image/jpeg', video = file.contentType.startsWith('video/');
            const fileName = file.name ?? (file.item ? evidenceNames[file.item] : photo ? 'Photo' : video ? 'Video' : 'File');
            return <li key={file.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
              <span className="flex min-w-0 items-center gap-2">{photo ? <ImageIcon aria-hidden="true" className="size-4 shrink-0" /> : video ? <Film aria-hidden="true" className="size-4 shrink-0" /> : <FileText aria-hidden="true" className="size-4 shrink-0" />}
                <span className="min-w-0">{fileName}<span className="block text-[13px] text-muted-foreground">
                  {file.name && file.item ? `${evidenceNames[file.item]} · ` : ''}{file.source === 'TELEGRAM' ? 'From Telegram' : `Added by ${file.by ?? 'someone'}`} · <LocalTime iso={file.createdAt} format="date" />{video && file.durationSeconds != null ? ` · ${videoLength(file.durationSeconds)}` : ''}{video && file.source === 'UPLOAD' && file.byteSize ? ` · ${sizeLabel(file.byteSize)}` : ''}</span></span></span>
              <span className="flex gap-1">{video ? <PhotoButton photos={claimVideos} videoNote="Getting the video…" src={`${url}/link`} label={`Play ${file.name ?? 'video'}`} className="inline-flex h-8 items-center rounded-sm px-2 text-sm font-medium hover:bg-accent">Play</PhotoButton>
                : photo ? <PhotoButton photos={[{ src: url, title: file.name ?? 'Photo', alt: file.name ?? 'Claim photo' }]} src={url} label={`View ${file.name ?? 'photo'}`} className="inline-flex h-8 items-center rounded-sm px-2 text-sm font-medium hover:bg-accent">View</PhotoButton> : <ViewDocumentButton documents={[{ url, title: file.name ?? 'Claim file' }]}>View</ViewDocumentButton>}
                <Button size="sm" variant="ghost" aria-label={`Remove ${fileName}`} disabled={busy || held} title={held ? 'On litigation hold' : undefined} onClick={() => setRemoving({ path: `files/${file.id}/remove`, what: fileName, file: true })}><Trash2 aria-hidden="true" className="size-4" /></Button></span>
            </li>; })}</ul> : <p className="text-sm text-muted-foreground">No photos or files yet.</p>}{held && <p className="mt-3 text-[13px] text-muted-foreground">On litigation hold: files can be added, not removed.</p>}</CardBody>
        </Card>
        {data.correspondence && <CorrespondenceCard className="order-7" data={data} busy={busy} onAdd={() => setDialog('correspondence')} onRemove={(id, what) => setRemovingEntry({ id, what })} />}
        <Card className="order-8">
          <CardHeader title="Timeline" description="Every change and note, with who made it." actions={<Button size="sm" variant="outline" disabled={editing} onClick={() => setDialog('note')}><Plus aria-hidden="true" className="size-4" />Add note</Button>} />
          <CardBody><Timeline items={data.events.map(event => ({ id: event.id, title: eventTitle(event), body: event.note ?? undefined, meta: <>{event.by ?? 'The workspace'} · <LocalTime iso={event.createdAt} /></> }))} /></CardBody>
        </Card>
      </div>
      <div className="contents xl:block xl:space-y-6">
        <Card className="order-2">
          <CardHeader title="Who pays" description="Recorded here; the workspace moves no money." actions={<Button size="sm" variant="outline" disabled={editing} onClick={() => setDialog('payment')}><Plus aria-hidden="true" className="size-4" />Record a payment</Button>} />
          <CardBody className="space-y-3">
            {/* One row per payer; the company's row is the cost to the company, so it isn't repeated as a total. */}
            <DescriptionList layout="rows" items={[...(claim.amountClaimed != null ? [{ label: 'Claimed', value: dollars(claim.amountClaimed) }] : []),
              ...[reserveRow(data, () => setDialog('reserve'), busy)].filter(row => row !== null),
              ...['INSURANCE', 'DRIVER', 'BROKER', 'COMPANY'].map(payer => payer === 'COMPANY'
              ? { label: 'Cost to the company', value: dollars(claim.companyCost) }
              : { label: payers[payer], value: paid(payer) ? dollars(paid(payer)) : null, emptyLabel: '—' })]} />
            {/* Each payment, with its date and note, folded away: its amount is already in the rows above. */}
            {!!data.payments.length && <details className="text-[13px]"><summary className="cursor-pointer text-muted-foreground">{data.payments.length === 1 ? '1 payment recorded' : `${data.payments.length} payments recorded`}</summary>
              <ul className="mt-2 space-y-1 text-muted-foreground">{data.payments.map(payment => <li key={payment.id} className="flex items-center justify-between gap-2">
                <span>{payers[payment.payer]} {dollars(payment.amount)}{payment.paidOn ? <> · {day(payment.paidOn)}</> : null}{payment.note ? ` · ${payment.note}` : ''}</span>
                <Button size="sm" variant="ghost" aria-label={`Remove ${payers[payment.payer]} ${dollars(payment.amount)}`} disabled={busy || held}
                  onClick={() => setRemoving({ path: `payments/${payment.id}/remove`, what: `${payers[payment.payer]} ${dollars(payment.amount)}`, file: false })}><Trash2 aria-hidden="true" className="size-4" /></Button></li>)}</ul></details>}
          </CardBody>
        </Card>
        <Card className="order-3">
          <CardHeader title="Charging the driver" actions={<Button size="sm" variant="outline" disabled={editing} onClick={() => setDialog('charge')}>{claim.chargeDecision === 'UNDECIDED' ? 'Decide' : 'Change'}</Button>} />
          <CardBody className="space-y-3 text-sm">{claim.chargeDecision === 'CHARGE' ? <p>Charged {dollars(claim.chargeAmount)}{policy?.deductible ? ` · deductible on the policy ${dollars(policy.deductible)}` : ''}</p>
            : <p>{chargeDecisions[claim.chargeDecision]}{claim.chargeReason ? ` · ${claim.chargeReason}` : ''}</p>}
            {/* Section 56: why, when the driver was told, and a dispute. */}
            {claim.chargeDecision === 'CHARGE' && claim.chargeBasis !== undefined && <DescriptionList layout="rows" items={[
              { label: 'Why', value: claim.chargeBasis ? <>{chargeBases[claim.chargeBasis]}{claim.chargeBasisDetail ? <span className="block text-[13px] text-muted-foreground">{claim.chargeBasisDetail}</span> : null}</> : null, emptyLabel: 'Not recorded' },
              { label: 'Driver told', value: claim.driverToldOn ? <>{day(claim.driverToldOn)}{claim.driverToldHow ? ` · ${toldHow[claim.driverToldHow].toLowerCase()}` : ''}</> : null, emptyLabel: 'Not told yet' },
              { label: 'Dispute', value: claim.disputed ? <Badge label="Disputes it" tone="warning" /> : null, emptyLabel: 'None' }]} />}
            {claim.disputed && claim.disputeNote && <p className="text-[13px] text-muted-foreground">{claim.disputeNote}</p>}</CardBody>
        </Card>
        <LinkCard data={data} act={act} acting={busy} className="order-4" onIncident={() => setDialog('incident')} />
      </div>
    </div>
    {/* The save bar stays at the bottom of the screen while Edit details is open, so Save and Cancel are never below the fold. */}
    {editing && <div className="sticky bottom-24 z-20 flex flex-wrap items-center justify-between gap-3 rounded-md border border-border bg-card px-4 py-3 shadow-md sm:px-5">
      <span className="text-sm" role="status">Editing {claim.numberLabel} · {edit.changes === 0 ? 'no changes yet' : edit.changes === 1 ? '1 change' : `${edit.changes} changes`}</span>
      <div className="flex flex-wrap gap-2"><Button type="button" variant="ghost" disabled={edit.pending} onClick={() => setEditing(false)}>Cancel</Button>
        <Button type="submit" form="claim-form" disabled={edit.pending}>{edit.pending ? 'Saving…' : 'Save changes'}</Button></div>
    </div>}
    {dialog === 'status' && <StatusDialog data={data} onClose={() => setDialog(null)} />}
    {dialog === 'payment' && <PaymentDialog data={data} onClose={() => setDialog(null)} />}
    {dialog === 'charge' && <ChargeDialog data={data} deductible={policy?.deductible ?? null} onClose={() => setDialog(null)} />}
    {dialog === 'file' && <FileDialog data={data} onClose={() => setDialog(null)} />}
    {dialog === 'video' && canAddVideo && <VideoDialog data={data} video={video} onClose={() => setDialog(null)} />}
    {dialog === 'note' && <NoteDialog data={data} onClose={() => setDialog(null)} />}
    {removing && <RemoveDialog data={data} removing={removing} onClose={() => setRemoving(null)} />}
    {dialog === 'dates' && <KeyDatesDialog data={data} onClose={() => setDialog(null)} />}
    {dialog === 'respondDone' && claim.respondBy && <ConfirmDialog data={data} title="Mark the respond-by date done?" path="respond-done" body={{}} done="Marked done" label="Mark done" onClose={() => setDialog(null)}
      description={claim.nextRespondBy ? `${claim.respondWhat ?? 'It'} is done. The next date, ${dayText(claim.nextRespondBy)}, takes its place.` : `${claim.respondWhat ?? 'It'} is done. No other date is written.`} />}
    {dialog === 'footage' && <FootageDialog data={data} onClose={() => setDialog(null)} />}
    {dialog === 'reserve' && <ReserveDialog data={data} onClose={() => setDialog(null)} />}
    {dialog === 'correspondence' && <CorrespondenceDialog data={data} onClose={() => setDialog(null)} />}
    {dialog === 'hold' && <HoldDialog data={data} onClose={() => setDialog(null)} />}
    {dialog === 'incident' && <IncidentDialog data={data} onClose={() => setDialog(null)} />}
    {removingEntry && <ConfirmDialog data={data} tone="danger" title="Remove this entry?" description={`${removingEntry.what} comes off ${claim.numberLabel}. The timeline keeps that it was there.`}
      path={`correspondence/${removingEntry.id}/remove`} body={{}} done="Entry removed" label="Remove" onClose={() => setRemovingEntry(null)} />}
  </div>;
}

/** The typed driver and truck, and the records Safety added that match them, offered for linking (ClaimLinkScreen). */
function LinkCard({ data, act, acting, className, onIncident }: { data: ClaimDetail; act: (path: string, body: Record<string, unknown>, done: string) => Promise<void>; acting: boolean; className?: string; onIncident: () => void }) {
  const { claim, suggestions } = data, same = suggestions.sameName;
  // Their other claims and Telegram groups typed with the same name, linked in the same step.
  const others = same ? [same.claims ? `${same.claims} other ${same.claims === 1 ? 'claim' : 'claims'}` : '', same.groups ? `their Telegram ${same.groups === 1 ? 'group' : 'groups'}` : ''].filter(Boolean).join(' and ') : '';
  return <Card className={className}>
    <CardHeader title="Driver and truck" description="Typed on the claim; linked once Safety adds them. What was typed stays." />
    <CardBody className="space-y-3 text-sm">
      <DescriptionList layout="rows" items={[{ label: 'Driver', value: claim.linkedDriver ? `${claim.linkedDriver} (linked)` : claim.driverName, emptyLabel: 'Not recorded' },
        { label: 'Truck', value: claim.linkedUnit ? `${claim.linkedUnit} (linked)` : claim.truckNumber, emptyLabel: 'Not recorded' }]} />
      {/* One line instead of "(typed)" after each value, only while neither typed value is linked. */}
      {!claim.linkedDriver && !claim.linkedUnit && (claim.driverName || claim.truckNumber) && <p className="text-[13px] text-muted-foreground">Not linked to Safety yet.</p>}
      {!claim.driverId && suggestions.drivers.map(driver => <div key={driver.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border p-2.5">
        <span>Safety has {driver.name}{others ? <span className="block text-[13px] text-muted-foreground">Also links {others}</span> : null}</span>
        <Button size="sm" variant="outline" disabled={acting} onClick={() => void act('link', { driverId: driver.id, ...(others ? { everywhere: true } : {}) }, 'Driver linked')}><Link2 aria-hidden="true" className="size-4" />Link</Button></div>)}
      {!claim.unitId && suggestions.units.map(unit => <div key={unit.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border p-2.5">
        <span>Safety has unit {unit.number}</span><Button size="sm" variant="outline" disabled={acting} onClick={() => void act('link', { unitId: unit.id }, 'Truck linked')}><Link2 aria-hidden="true" className="size-4" />Link</Button></div>)}
      <IncidentSection data={data} onOpen={onIncident} busy={acting} />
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

/** One line under each status in Change status. */
const STATUS_HINTS: Partial<Record<ClaimStatus, string>> = { OPEN: 'Still being worked on.', FILED: 'Sent to the insurer, with their claim number and adjuster.',
  SETTLED: 'The amount owed was agreed and paid.', CLOSED: 'Done, with nothing more to do.', DISMISSED: 'Nothing was owed.',
  // Section 56.
  DENIED: 'The insurer or the claimant said no. Say why.', IN_SUIT: 'Someone sued. Put it on litigation hold from More actions.', RECOVERING: 'We, or our insurer, are getting money back from someone else.',
  REOPENED: 'A settled, closed, denied or dismissed claim comes back. Say why.' };
const NEEDS_REASON: ClaimStatus[] = ['DENIED', 'REOPENED'];
function StatusDialog({ data, onClose }: { data: ClaimDetail; onClose: () => void }) {
  const { claim } = data, { pending, error, run } = useClaimAction(data, onClose);
  // Nothing chosen at first: Save waits for a choice.
  const [status, setStatus] = useState<ClaimStatus | ''>('');
  const needed = data.evidence.filter(item => item.state === 'NEEDED');
  // Filing, and going straight to In suit or Recovering from a claim not filed, need the insurer's number, the adjuster and the evidence (section 56).
  const FILED: ClaimStatus[] = ['FILED', 'IN_SUIT', 'RECOVERING'], filing = !!status && FILED.includes(status) && !FILED.includes(claim.status);
  return <Dialog open onClose={onClose} busy={pending} title="Change status" description={`${claim.numberLabel} is ${claimStatuses[claim.status][0].toLowerCase()}.`}
    actions={<Button type="submit" form="claim-status" disabled={pending || !status}>{pending ? 'Saving…' : 'Save'}</Button>}>
    <form id="claim-status" className="space-y-4" onSubmit={event => { event.preventDefault(); if (!status) return; const form = new FormData(event.currentTarget);
      void run('status', { status, note: String(form.get('note') ?? ''), ...(filing ? { insurerClaimNumber: String(form.get('insurerClaimNumber') ?? ''), adjuster: String(form.get('adjuster') ?? '') } : {}) }, 'Status changed'); }}>
      {/* Reopened only for a claim that ended; the new outcomes only from an API that knows them (section 56). */}
      <RadioGroup name="status" label="Status" value={status} onChange={value => setStatus(value as ClaimStatus)} options={(Object.keys(claimStatuses) as ClaimStatus[]).filter(value => value !== claim.status)
        .filter(value => claim.receivedOn !== undefined || !['DENIED', 'IN_SUIT', 'RECOVERING', 'REOPENED'].includes(value))
        .filter(value => value !== 'REOPENED' || !OPEN_CLAIM_STATUSES.includes(claim.status))
        .map(value => ({ value, label: claimStatuses[value][0], description: STATUS_HINTS[value] }))} />
      {filing && <>
        {!!needed.length && <Alert tone="warning" title={status === 'FILED' ? 'Still needed before filing' : 'Still needed, as for filing'}><ul className="list-disc pl-4">{needed.map(item => <li key={item.item}>{evidenceNames[item.item]}</li>)}</ul></Alert>}
        <div className="grid gap-4 sm:grid-cols-2"><Input name="insurerClaimNumber" label="Insurer’s claim number" required maxLength={60} width="full" defaultValue={claim.insurerClaimNumber ?? ''} />
          <Input name="adjuster" label="Adjuster" required maxLength={160} width="full" defaultValue={claim.adjuster ?? ''} /></div></>}
      <Textarea name="note" label={status === 'DENIED' ? 'Why it was denied' : status === 'REOPENED' ? 'Why it is reopened' : 'Note'} optional={!NEEDS_REASON.includes(status as ClaimStatus)} required={NEEDS_REASON.includes(status as ClaimStatus)} maxLength={2000} rows={3} />
      <Notice message={error} error /><PendingHint pending={pending} />
    </form>
  </Dialog>;
}

function PaymentDialog({ data, onClose }: { data: ClaimDetail; onClose: () => void }) {
  const { pending, error, run } = useClaimAction(data, onClose);
  const [amountError, setAmountError] = useState('');
  return <Dialog open onClose={onClose} busy={pending} title="Record a payment" description="Who paid, how much and when. Recorded only."
    actions={<Button type="submit" form="claim-payment" disabled={pending}>{pending ? 'Saving…' : 'Record a payment'}</Button>}>
    <form id="claim-payment" className="space-y-4" onSubmit={event => { event.preventDefault(); const form = new FormData(event.currentTarget);
      // An amount that isn't a number ("12k") is named on its field instead of being sent.
      const amount = readAmount(String(form.get('amount') ?? ''));
      if (amount === null || Number.isNaN(amount)) { setAmountError('Enter an amount in dollars, like 500 or 1,200.50.'); return; }
      setAmountError('');
      void run('payments', { payer: String(form.get('payer')), amount, paidOn: String(form.get('paidOn') ?? '') || undefined, note: String(form.get('note') ?? '') || undefined }, 'Payment recorded'); }}>
      <Select name="payer" label="Paid by" required width="full" options={Object.entries(payers).map(([value, label]) => ({ value, label }))} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="claim-payment-amount" label="Amount" error={amountError}><div className="relative">
          <span aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground">$</span>
          <input id="claim-payment-amount" name="amount" required inputMode="decimal" aria-invalid={amountError ? true : undefined} aria-describedby={amountError ? 'claim-payment-amount-error' : undefined}
            onChange={() => setAmountError('')} className={cn(inputClass, 'mt-0 pl-6')} /></div></Field>
        <Input name="paidOn" label="Date" type="date" optional width="full" /></div>
      <Input name="note" label="Note" optional maxLength={300} width="full" hint="For example: taken off the rate confirmation." />
      <Notice message={error} error /><PendingHint pending={pending} />
    </form>
  </Dialog>;
}

/** Charging the driver (ClaimChargeScreen): the policy's deductible by default, not charged with why, can't (they left), or later. */
function ChargeDialog({ data, deductible, onClose }: { data: ClaimDetail; deductible: number | null; onClose: () => void }) {
  const { claim } = data, { pending, error, run } = useClaimAction(data, onClose);
  const [decision, setDecision] = useState<ChargeDecision>(claim.chargeDecision === 'UNDECIDED' ? 'CHARGE' : claim.chargeDecision);
  // Section 56: why the driver is charged, when and how they were told, and a dispute (only when the API sends them).
  const basisKnown = claim.chargeBasis !== undefined;
  const [basis, setBasis] = useState(claim.chargeBasis ?? (data.incident?.preventable === 'YES' ? 'PREVENTABLE' : '')), [disputed, setDisputed] = useState(!!claim.disputed);
  return <Dialog open onClose={onClose} busy={pending} title="Charging the driver" description={`${driverAndTruck(claim)} · ${claim.numberLabel}`}
    actions={<Button type="submit" form="claim-charge" disabled={pending}>{pending ? 'Saving…' : 'Save'}</Button>}>
    <form id="claim-charge" className="space-y-4" onSubmit={event => { event.preventDefault(); const form = new FormData(event.currentTarget);
      void run('charge', { decision, ...(decision === 'CHARGE' ? { amount: Number(String(form.get('amount')).replace(/[$,\s]/g, '')) } : {}),
        ...(decision === 'CHARGE' && basisKnown ? { basis: basis || null, basisDetail: String(form.get('basisDetail') ?? ''), toldOn: String(form.get('toldOn') ?? ''), toldHow: String(form.get('toldOn') ?? '') ? String(form.get('toldHow')) : null,
          disputed, disputeNote: disputed ? String(form.get('disputeNote') ?? '') : '' } : {}),
        ...(decision === 'NO_CHARGE' || decision === 'CANT_CHARGE' ? { reason: String(form.get('reason') ?? '') || undefined } : {}) }, 'Decision saved'); }}>
      <RadioGroup name="decision" label="Decision" value={decision} onChange={value => setDecision(value as ChargeDecision)} options={[
        { value: 'CHARGE', label: 'Charge the driver', description: deductible ? `The policy’s deductible is ${dollars(deductible)}.` : undefined },
        { value: 'NO_CHARGE', label: 'Don’t charge', description: 'Say why.' }, { value: 'CANT_CHARGE', label: 'Can’t charge', description: 'The driver left.' },
        { value: 'UNDECIDED', label: 'Decide later' }]} />
      {decision === 'CHARGE' && <Input name="amount" label="Amount" required inputMode="decimal" width="sm" defaultValue={claim.chargeAmount ?? deductible ?? ''} />}
      {decision === 'CHARGE' && basisKnown && <>
        <RadioGroup name="basis" label="Why the driver is charged" value={basis} onChange={setBasis} options={[
          { value: 'PREVENTABLE', label: chargeBases.PREVENTABLE, description: data.incident?.preventable === 'YES' ? 'Safety decided the linked accident was preventable.' : undefined },
          { value: 'LEASE', label: chargeBases.LEASE, description: 'Name the clause; the contract stays where it is kept.' }, { value: 'PAPER', label: chargeBases.PAPER }, { value: 'OTHER', label: chargeBases.OTHER, description: 'Say why below.' }]} />
        {(basis === 'LEASE' || basis === 'OTHER' || basis === 'PAPER') && <Input name="basisDetail" label={basis === 'LEASE' ? 'Which clause' : 'Detail'} optional maxLength={200} width="full" defaultValue={claim.chargeBasisDetail ?? ''} />}
        <div className="grid gap-4 sm:grid-cols-2"><Input name="toldOn" label="Driver told on" type="date" optional width="full" defaultValue={claim.driverToldOn ?? ''} />
          <Select name="toldHow" label="How" width="full" defaultValue={claim.driverToldHow ?? 'IN_PERSON'} options={Object.entries(toldHow).map(([value, label]) => ({ value, label }))} /></div>
        <Checkbox label="The driver disputes it" checked={disputed} onChange={event => setDisputed(event.target.checked)} />
        {disputed && <Textarea name="disputeNote" label="Dispute note" optional maxLength={1000} rows={2} defaultValue={claim.disputeNote ?? ''} hint="Staff only. No medical details or test results." />}
        <p className="text-[13px] text-muted-foreground">The workspace records the charge. Taking it from the driver’s pay is done outside it, as today.</p></>}
      {decision === 'NO_CHARGE' && <Textarea name="reason" label="Why not" required maxLength={500} rows={2} defaultValue={claim.chargeReason ?? ''} />}
      {decision === 'CANT_CHARGE' && <Input name="reason" label="Note" optional maxLength={500} width="full" defaultValue="The driver left." />}
      <Notice message={error} error /><PendingHint pending={pending} />
    </form>
  </Dialog>;
}

function FileDialog({ data, onClose }: { data: ClaimDetail; onClose: () => void }) {
  const router = useRouter(), toast = useToast();
  const [pending, setPending] = useState(false), [error, setError] = useState(''), [fileError, setFileError] = useState('');
  // Starts at the first item still needed, the likeliest reason for adding a file.
  const firstNeeded = data.evidence.find(item => item.state === 'NEEDED')?.item ?? '';
  // After a partial upload, Add again goes on with the same choice from the first file not added, with the version the last one returned.
  const progress = useRef<{ key: string; done: number; version: number } | null>(null);
  /** Several files go one request each, in order, each with the version the last one returned. */
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = new FormData(event.currentTarget), files = (form.getAll('file') as File[]).filter(file => file.size > 0);
    const item = String(form.get('item') ?? '') || undefined, name = files.length === 1 ? String(form.get('name') ?? '') || undefined : undefined;
    setFileError(''); setError('');
    if (!files.length) { setFileError('Choose a photo or a PDF.'); return; }
    if (files.length > 10) { setFileError('Choose at most 10 files at a time.'); return; }
    const big = files.find(file => file.type === 'application/pdf' && file.size > MAX_PDF_BYTES);
    if (big) { setFileError(`${big.name} is larger than 3 MB.`); return; }
    setPending(true);
    const key = files.map(file => `${file.name}:${file.size}:${file.lastModified}`).join('|');
    const resume = progress.current?.key === key ? progress.current : null;
    const before = resume?.done ?? 0;
    let version = resume?.version ?? data.claim.version, added = before;
    try {
      for (const file of files.slice(before)) {
        const body = file.type === 'application/pdf' ? { file: await fileToBase64(file) } : { photo: await imageForUpload(file, { maxSide: 2000, maxBytes: 1_500_000 }) };
        version = (await mutate<{ version: number }>(`claims/${data.claim.id}/files`, 'POST', { version, ...body, item, name })).version;
        added++;
      }
      toast({ title: added === 1 ? 'File added' : `${added} files added` }); onClose(); router.refresh();
    } catch (failure) {
      const why = failure instanceof PhotoError ? failure.message : errorMessage(failure, 'This file couldn’t be prepared. Try another photo or a PDF.');
      // What was added stays added; the page shows it once the dialog closes.
      if (added) { progress.current = { key, done: added, version }; setError(`${added} of ${files.length} added. The next one wasn’t: ${why} Add goes on from there.`); router.refresh(); }
      else if (failure instanceof PhotoError) setFileError(why); else setError(why);
    } finally { setPending(false); }
  }
  return <Dialog open onClose={onClose} busy={pending} title="Add photos or files" actions={<Button type="submit" form="claim-file" disabled={pending}>{pending ? 'Uploading…' : 'Add'}</Button>}>
    <form id="claim-file" className="space-y-4" onSubmit={event => void submit(event)}>
      {/* Rate confirmation (section 72) after the kind's items: never needed before filing; the API decides it's accepted (an older one refuses it). */}
      <Select name="item" label="What it shows" optional width="full" placeholder="Something else" defaultValue={firstNeeded}
        options={[...data.evidence.map(item => ({ value: item.item, label: evidenceNames[item.item] })), ...(data.videoUpload ? [{ value: 'RATE_CONFIRMATION', label: evidenceNames.RATE_CONFIRMATION }] : [])]} />
      <Input name="name" label="Name" optional maxLength={160} width="full" hint="For example: Receiver’s notes on the BOL. Used when you add one file." />
      <Field id="claim-file-input" label="Photos or PDFs" hint="Up to 10 at a time. Each PDF up to 3 MB." error={fileError}>
        <input id="claim-file-input" name="file" type="file" accept="application/pdf,image/jpeg,image/png,image/heic" multiple required onChange={() => setFileError('')}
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
