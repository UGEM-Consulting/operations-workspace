'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Ellipsis, FileUp, Pencil, RotateCcw, Send, Truck, UserCheck, UserMinus, type LucideIcon } from 'lucide-react';
import { PageCrumb } from '@/components/shell-context';
import { Button } from '@/components/ui/button';
import { DropdownMenu } from '@/components/ui/dropdown-menu';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Alert, Notice } from '@/components/ui/alert';
import { DescriptionList } from '@/components/ui/description-list';
import { Input, Select, Textarea } from '@/components/ui/field';
import { useToday } from './driver-documents';
import { LocalTime } from '@/components/ui/local-time';
import { Tabs } from '@/components/ui/tabs';
import { inputClass } from '@/components/ui/field';
import { cn } from '@/lib/utils';
import { DriverActivity } from './driver-activity';
import { Badge, statusLabel } from '@/components/ui/status-badge';
import { useToast } from '@/components/ui/toast';
import { PageHeader } from '@/components/workspace-ui';
import { errorMessage, mutate } from '@/lib/client-api';
import { ApplicationCard } from './application-card';
import { ClearanceCard, ClearanceProgress } from './clearance-card';
import { LicenseRulesCard } from './license-items';
import { AnnualReviewCard } from './annual-review-card';
import { TestingCard } from './testing-card';
import { IncidentsCard } from './incidents-card';
import { DriverClaimsCard } from '@/features/insurance/driver-claims';
import { TrucksCard } from './trucks-card';
import { HistoryReview } from './history-review';
import { ConsentCard } from './consent-card';
import { DecisionCard } from './decision-card';
import { DriverDocuments } from './driver-documents';
import { cancelRenewalLink, CheckRenewalDialog, RenewDialog, renewalWords } from './renew-document';
import { DriverForm, driverBody } from './driver-form';
import { ScreeningCard } from './screening-card';
import { OneTimeLinkDialog } from './one-time-link-dialog';
import { RemindersCard } from './reminders-card';
import { CatchUpCard, CatchUpLinkDialog, PaperFileCard } from './paper-file';
import { GroupChangeAlert, readyMain, RoadReadyCard } from './road-ready';
import { driverEventActor, driverEventTitle } from './driver-events';
import { CLEARANCE_ITEMS, CLOSED, consentLabels, DECIDING, documentLabels, driverBadge, driverTypes, fieldLabels, license, OWNABLE, screeningChecks, testReasons, WITHDRAWABLE, type DocumentKind, type DriverEventRow, type DriverProfile, type DriverStatus,
  type AccidentToRecord, type RenewalKind, type RenewalScan, type SafetyPeople, type SafetyPerson } from './types';
import { phoneLabel, telHref } from '@/lib/phone';

// Where a Safety lead still matters: until the driver is sent for a decision.
const SCREENED: DriverStatus[] = ['LEAD', 'APPLYING', 'SCREENING'];
type Action = 'edit' | 'withdraw' | 'reopen' | 'owner' | 'left' | 'telegram' | 'catchup' | 'ready';
const eventTitle = driverEventTitle;
const employerActions: Record<string, string> = { 'from-application': 'added from the application', added: 'added', requested: 'asked', answered: 'answered', 'good-faith': 'good-faith effort recorded', updated: 'dates changed', removed: 'removed', archived: 'archived' };
const results: Record<string, string> = { PASS: 'passed', CONCERN: 'concern' };
const otherKinds: Record<string, string> = { DRUG: 'drug', ALCOHOL: 'alcohol', ACCIDENT: 'accident', VIOLATION: 'violation', INSPECTION: 'inspection', LEASE: 'lease', INSURANCE: 'insurance', REGISTRATION: 'registration' };
const outcomes: Record<string, string> = { QUALIFIED: 'qualified', NOT_QUALIFIED: 'not qualified' };
// A long email wraps before the @ (a narrow column broke it mid-word, "…ugemconsulting.c / om"), not inside a name.
const emailLabel = (email: string | null) => { const at = email?.lastIndexOf('@') ?? -1; return email && at > 0 ? <>{email.slice(0, at)}<wbr />{email.slice(at)}</> : email; };
const kindLabel = (kind: string) => documentLabels[kind as DocumentKind] ?? consentLabels[kind] ?? otherKinds[kind] ?? 'other';
const who = (person: SafetyPerson | null) => person ? `${person.name}${person.active ? '' : ' (inactive)'}` : null;
function eventMeta(row: DriverEventRow) {
  const fields = row.event === 'UPDATED' && row.metadata.fields?.length ? ` · ${row.metadata.fields.map(field => fieldLabels[field] ?? field).join(', ')}` : '';
  const actor = driverEventActor(row);
  const check = row.metadata.check ? ` · ${screeningChecks.find(item => item.key === row.metadata.check)?.label ?? row.metadata.check}: ${row.metadata.result ? results[row.metadata.result] ?? statusLabel(row.metadata.result) : 'cleared'}` : '';
  return <>{actor} · <LocalTime iso={row.createdAt} />{fields}{row.metadata.emailChanged ? ' · email changed' : ''}{row.metadata.reopened ? ' · application reopened' : ''}{row.metadata.kind && row.event !== 'NOTICE_LETTER_DOWNLOADED' ? ` · ${kindLabel(row.metadata.kind)}` : ''}{row.metadata.reason ? ` · ${testReasons[row.metadata.reason]?.toLowerCase() ?? 'other reason'}` : ''}
    {row.metadata.outcome ? ` · ${outcomes[row.metadata.outcome] ?? 'outcome recorded'}` : ''}{row.metadata.withMvr === false ? ' · no MVR attached' : ''}
    {check}{row.metadata.replaced ? ' · replaced the earlier one' : ''}{row.metadata.authorization === 'PAPER' ? ' · paper authorization on file' : ''}{row.metadata.conditional ? ' · with conditions' : ''}{row.metadata.concerns ? ` · ${row.metadata.concerns} ${row.metadata.concerns === 1 ? 'concern' : 'concerns'}` : ''}
    {row.metadata.item ? ` · ${CLEARANCE_ITEMS.find(item => item.key === row.metadata.item)?.label ?? row.metadata.item}${row.metadata.hidden ? '' : `: ${row.metadata.status ? statusLabel(row.metadata.status).toLowerCase() : 'not started'}`}` : ''}
    {row.metadata.action && row.event !== 'TRUCK_SAVED' ? ` · ${employerActions[row.metadata.action] ?? 'changed'}` : ''}</>;
}

/**
 * One driver for the Safety department: contact and license details, who screens them (Safety lead) and who owns them
 * after approval (safety staff, with history), screening and the decision, and what happened (field names only).
 * `screener` is a Safety lead, manager or administrator; `decider` the Safety manager or an administrator; `owns` is the
 * safety staff member who currently owns the driver.
 */
export function DriverProfileView({ driver, people, screener, decider, owns, lastOwner = false }: { driver: DriverProfile; people: SafetyPeople; screener: boolean; decider: boolean; owns: boolean; lastOwner?: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const today = useToday();
  const [action, setAction] = useState<Action | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const name = `${driver.firstName} ${driver.lastName}`.trim(), badge = driverBadge(driver.status), closed = CLOSED.includes(driver.status);
  const canEdit = !closed && (screener || owns), owner = driver.owners.find(row => row.endedAt === null) ?? null;
  // Clearance: the owner, the Safety manager and administrators, while the driver is approved (the API decides).
  const clearing = driver.status === 'APPROVED' || driver.status === 'CLEARED', canClear = driver.status === 'APPROVED' && (decider || owns);
  const conditions = clearing ? driver.screening?.reviews.find(row => row.action === 'APPROVED')?.conditions : null;
  const assignment = driver.assignments?.find(row => row.endedAt === null) ?? null;
  // Renewing a license or medical card once the driver is approved: Safety leads, the Safety manager, administrators and
  // the owner (the API decides). The hold counts only checked documents, so a scan waiting for its check lifts nothing.
  const [renewing, setRenewing] = useState<{ kind: RenewalKind; how?: 'upload' | 'link' } | null>(null);
  const [checking, setChecking] = useState<{ kind: RenewalKind; scan: RenewalScan } | null>(null);
  const renewalDriver = { id: driver.id, firstName: driver.firstName, email: driver.email, version: driver.version };
  const canRenew = clearing && (screener || owns) && !!driver.renewals;
  const expiredRenewals = today ? (driver.renewals ?? []).filter(row => row.checked?.expiresOn && row.checked.expiresOn < today) : [];
  const waitingRenewals = (driver.renewals ?? []).filter(row => row.scan && !row.scan.unreadable);
  // A driver added from a paper file gets the catch-up link first (it asks for the newer card too), so Renew isn't the main button until that's out.
  const catchUpFirst = !!driver.paperFile && !closed && (decider || owns) && !!driver.email && !driver.paperFile.catchUp.link && !driver.paperFile.catchUp.sentAt;
  const renewFirst = canRenew && !catchUpFirst ? expiredRenewals[0] : undefined;
  // The checked date may be a paper row a catch-up scan already replaced, so the renewal's own flag comes first.
  const fromPaper = (id: string | undefined) => !!(driver.renewals?.find(row => row.checked?.id === id)?.checked?.fromPaper ?? driver.documents?.find(document => document.id === id)?.fromPaper);
  // Why the documents hold them: each expired one, unless the driver sent a new one that waits for its check (its own
  // alert). Before the browser knows today's date, or from an older API, one general line.
  const heldDocuments = !driver.hold?.documents ? [] : today && driver.renewals
    ? expiredRenewals.filter(row => !waitingRenewals.includes(row)).map(row => ({ key: row.kind, text: <>Their {renewalWords[row.kind]} expired on <LocalTime iso={`${row.checked!.expiresOn}T12:00:00Z`} format="date" />{fromPaper(row.checked!.id) ? ' (typed from the paper file)' : ''}. {canRenew && !fromPaper(row.checked!.id) ? 'Renew it to lift this.' : 'A newer one, once checked, lifts this.'}</> }))
    : [{ key: 'documents', text: <>Their license or medical card has expired. A newer checked one lifts this.</> }];
  async function cancelLink(kind: RenewalKind) {
    try { await cancelRenewalLink(renewalDriver, kind); toast({ title: 'Link cancelled', description: 'It no longer works.' }); router.refresh(); }
    catch (error) { toast({ tone: 'danger', title: 'The link wasn’t cancelled', description: errorMessage(error, 'Reload and try again.') }); }
  }
  // Expiration reminders: while the driver isn't on Telegram, Safety can make a one-time link (7 days) to send them.
  const [telegramLink, setTelegramLink] = useState<{ url: string; expiresAt: string } | null>(null);
  const [linking, setLinking] = useState(false);
  const canLinkTelegram = canRenew && !!driver.reminders?.telegramAvailable && !driver.reminders.telegramConnected;
  async function createTelegramLink() {
    if (linking) return;
    setLinking(true);
    try { setTelegramLink(await mutate<{ url: string; expiresAt: string }>(`safety/drivers/${driver.id}/telegram-link`, 'POST', { version: driver.version })); }
    catch (error) { toast({ tone: 'danger', title: 'The link wasn’t created', description: errorMessage(error, 'Reload and try again.') }); }
    finally { setLinking(false); }
  }
  function start(next: Action) { if (next === 'telegram') { void createTelegramLink(); return; } if (next === 'ready') { openReady(readyNext?.target ?? null); return; } setAction(next); setError(''); }
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !action) return;
    const form = new FormData(event.currentTarget);
    setPending(true); setError('');
    try {
      if (action === 'edit') await mutate(`safety/drivers/${driver.id}`, 'PATCH', { version: driver.version, ...driverBody(form) });
      else if (action === 'withdraw') await mutate(`safety/drivers/${driver.id}/withdraw`, 'POST', { version: driver.version, reason: form.get('reason') });
      else if (action === 'left') await mutate(`safety/drivers/${driver.id}/left`, 'POST', { version: driver.version, leftOn: form.get('leftOn'), reason: form.get('reason') });
      else if (action === 'reopen') await mutate(`safety/drivers/${driver.id}/reopen`, 'POST', { version: driver.version });
      else await mutate(`safety/drivers/${driver.id}/owner`, 'POST', { version: driver.version, ownerId: form.get('ownerId'), ...(String(form.get('reason') ?? '').trim() ? { reason: form.get('reason') } : {}) });
      toast({ title: action === 'edit' ? 'Details saved' : action === 'withdraw' ? `${name} withdrawn` : action === 'left' ? `${name} marked as left` : action === 'reopen' ? `${name} reopened as a lead` : 'Safety Manager assigned' });
      setAction(null); router.refresh();
    } catch (error) { setError(errorMessage(error, 'Unable to save. Your entries have been kept.')); }
    finally { setPending(false); }
  }
  const titles: Record<Action, string> = { edit: `Edit ${name}`, withdraw: `Withdraw ${name}?`, reopen: `Reopen ${name} as a lead?`, owner: owner ? 'Change Safety Manager' : 'Assign Safety Manager', left: `Mark ${name} as left?`,
    telegram: 'Telegram link for reminders', catchup: 'Catch-up link', ready: 'Ready for the road' };
  // A driver added from a paper file (section 34): their record's next step is the catch-up link, until it is out or done.
  const paperFile = driver.paperFile ?? null, canPaper = !!paperFile && !closed && (decider || owns);
  const sendCatchUp = canPaper && !!driver.email && !paperFile!.catchUp.link && !paperFile!.catchUp.sentAt;
  // Ready for the road (section 39): leads, the Safety Director, administrators and the Safety Manager work it; its next step is the main button.
  const roadReady = driver.roadReady ?? null, canReady = !!roadReady && (screener || decider || owns || lastOwner), gettingReady = !!roadReady && driver.status === 'CLEARED' && !roadReady.ready;
  const [readyOpen, setReadyOpen] = useState<string | null>(null);
  const hasReady = !!roadReady && (driver.status === 'CLEARED' || roadReady.groupChanges.length > 0);
  const openGroupChanges = roadReady ? roadReady.groupChanges.filter(change => !change.doneAt).length : 0;
  // Section 56: accidents the claims team asked Safety to record; the alert above the tabs opens the form on Clearance.
  const toRecord = driver.incidents?.toRecord ?? [], canRecordIncident = (driver.status === 'CLEARED' || driver.status === 'LEFT') && (decider || owns || (driver.status === 'LEFT' && lastOwner));
  const [recordFrom, setRecordFrom] = useState<AccidentToRecord | null>(null);
  const tabs = [
    ...(hasReady ? [{ key: 'ready', label: roadReady!.ready && !openGroupChanges ? 'Ready for the road' : 'Getting ready', count: (roadReady!.total - roadReady!.done) + (openGroupChanges ? 1 : 0) || undefined }] : []),
    { key: 'clearance', label: 'Clearance', count: (driver.status === 'APPROVED' ? driver.clearance?.missing.length ?? 0 : 0) + (toRecord.length) || undefined },
    { key: 'docs', label: 'Application and documents', count: (driver.renewals ?? []).filter(row => row.scan && !row.scan.unreadable).length || undefined },
    { key: 'activity', label: 'Activity' }];
  // A cleared driver opens on Getting ready, an approved one on Clearance, everyone else on their application and screening.
  const [tab, setTab] = useState(hasReady && driver.status === 'CLEARED' ? 'ready' : driver.status === 'APPROVED' || (driver.status === 'CLEARED' && !hasReady) ? 'clearance' : 'docs');
  const openReady = (target: string | null) => { if (target && hasReady) setTab('ready'); setReadyOpen(target); };
  const readyNext = canReady && (driver.status === 'CLEARED' || roadReady!.groupChanges.some(change => !change.doneAt)) ? readyMain(roadReady!, driver.contracts ?? []) : null;
  const staff = people.staff.filter(person => person.id !== owner?.owner?.id);
  // One main button (the next thing the record needs, else Edit) and the rest under More actions, with what ends the record last.
  const actions: { action: Action; label: string; icon: LucideIcon; danger?: boolean }[] = [
    ...(readyNext ? [{ action: 'ready' as const, label: readyNext.label, icon: Truck }] : []),
    ...(sendCatchUp ? [{ action: 'catchup' as const, label: 'Send catch-up link', icon: Send }] : []),
    ...(screener && driver.status === 'WITHDRAWN' ? [{ action: 'reopen' as const, label: 'Reopen as lead', icon: RotateCcw }] : []),
    ...(canEdit ? [{ action: 'edit' as const, label: 'Edit details', icon: Pencil }] : []),
    ...(screener && WITHDRAWABLE.includes(driver.status) ? [{ action: 'withdraw' as const, label: 'Withdraw', icon: UserMinus, danger: true }] : []),
    ...(screener && OWNABLE.includes(driver.status) && staff.length > 0 ? [{ action: 'owner' as const, label: owner ? 'Change Safety Manager' : 'Assign Safety Manager', icon: UserCheck }] : []),
    ...(canLinkTelegram ? [{ action: 'telegram' as const, label: 'Telegram link for reminders', icon: Send }] : []),
    ...(clearing && (decider || owns) ? [{ action: 'left' as const, label: 'Mark as left', icon: UserMinus, danger: true }] : [])];
  // An expired license or medical card makes Renew the main button (RenewDriverPageScreen).
  const main = renewFirst || actions[0]?.danger ? null : actions[0] ?? null, more = actions.filter(item => item !== main);
  return <div className="space-y-6">
    <PageCrumb label={name} />
    <PageHeader title={name} badge={gettingReady ? <Badge label="Getting ready" tone="info" /> : <Badge label={badge.label} tone={badge.tone} />}
      meta={[driverTypes[driver.driverType], license(driver) || phoneLabel(driver.phone), owner?.owner ? `Safety Manager ${owner.owner.name}` : driver.safetyLead ? `Safety lead ${driver.safetyLead.name}` : <>Added <LocalTime iso={driver.createdAt} format="date" /></>,
        ...(paperFile ? ['From a paper file'] : [])]}
      action={<div className="flex flex-wrap gap-2">
        {renewFirst && <Button onClick={() => setRenewing({ kind: renewFirst.kind })}><FileUp aria-hidden="true" className="size-4" />Renew {renewalWords[renewFirst.kind]}</Button>}
        {main && <Button onClick={() => start(main.action)}><main.icon aria-hidden="true" className="size-4" />{main.label}</Button>}
        {more.length > 0 && <DropdownMenu label="More actions" triggerIcon={Ellipsis} align="end" items={more.map(item => ({ label: item.label, icon: item.icon, danger: item.danger, onSelect: () => start(item.action) }))} />}</div>} />
    {roadReady && <GroupChangeAlert driver={driver} ready={roadReady} onDone={canReady ? openReady : undefined} />}
    {gettingReady && driver.clearedAt && <Alert tone="info" title={<>Cleared <LocalTime iso={driver.clearedAt} format="date" /></>}><p>Dispatch can already assign {driver.firstName || name}, and sees Getting ready until these steps are done.</p></Alert>}
    {driver.status === 'WITHDRAWN' && <Alert tone="info" title="This driver was withdrawn">
      <p className="whitespace-pre-wrap">{driver.closedAt && <><LocalTime iso={driver.closedAt} format="date" />: </>}{driver.statusReason}</p>{screener && <p className="mt-1">Reopen them as a lead if they get back in touch.</p>}</Alert>}
    {driver.status === 'LEFT' && <Alert tone="info" title="This driver left">
      <p className="whitespace-pre-wrap">{driver.closedAt && <><LocalTime iso={driver.closedAt} format="date" />: </>}{driver.statusReason}</p></Alert>}
    {driver.status === 'REJECTED' && <Alert tone="info" title="This driver was rejected">
      <p>{driver.closedAt && <>Closed <LocalTime iso={driver.closedAt} format="date" /> after the final notice. </>}The record and the decisions are kept.</p></Alert>}
    {driver.status === 'APPLYING' && driver.application?.correctionNote && <Alert tone="warning" title="Back with the driver for corrections">
      <p className="whitespace-pre-wrap">{driver.application.correctionNote}</p>
      <p className="mt-1">They return to screening when they send the application again.</p></Alert>}
    {screener && driver.status === 'APPROVED' && !owner && people.staff.length > 0 && <Alert tone="info" title="Assign a Safety Manager"
      action={<Button size="sm" variant="outline" onClick={() => start('owner')}>Assign Safety Manager</Button>}>
      <p>Their Safety Manager looks after this driver from now on, starting with the clearance checklist.</p></Alert>}
    {driver.status === 'CLEARED' && driver.hold?.onHold && (heldDocuments.length > 0 || driver.hold.review || driver.hold.test) && <Alert tone="danger" title="On hold: Dispatch can’t assign this driver">
      <ul className="list-disc space-y-1 pl-5">
        {heldDocuments.map(item => <li key={item.key}>{item.text}</li>)}
        {driver.hold.review && <li>Their latest yearly review found them not qualified. A later Qualified review lifts this.</li>}
        {driver.hold.test && <li>Their latest drug or alcohol test wasn’t negative, or they refused it. A later negative test, such as return-to-duty, lifts this.</li>}      </ul>
      <p className="mt-2">Dispatch sees only that the driver is on hold.</p></Alert>}
    {/* A scan the driver sent counts only once someone checks it (RenewCheckScreen). */}
    {clearing && waitingRenewals.map(row => {
      const expired = expiredRenewals.includes(row), words = renewalWords[row.kind];
      return <Alert key={row.kind} tone="warning" title={`${driver.firstName || name} sent a new ${words}`}
        action={canRenew && row.scan ? <Button size="sm" variant="outline" onClick={() => setChecking({ kind: row.kind, scan: row.scan! })}>Check it</Button> : undefined}>
        <p>{expired ? `Check it to lift the hold. Until then the expired ${words} still counts.` : 'Check it so it counts.'}</p></Alert>;
    })}
    {toRecord.map(item => <Alert key={item.claimId} tone="warning" title="An accident to record" action={canRecordIncident ? <Button size="sm" onClick={() => { setTab('clearance'); setRecordFrom(item); }}>Record incident</Button> : undefined}>
      <p>Insurance has a claim for an accident{item.occurredOn ? <> on <LocalTime iso={`${item.occurredOn}T12:00:00Z`} format="date" /></> : ''}{item.location ? ` near ${item.location}` : ''}, and no incident here for it. Asked{item.askedBy ? ` by ${item.askedBy}` : ''} <LocalTime iso={item.askedAt} format="date" />.</p></Alert>)}
    {conditions && <Alert tone="info" title="Condition from the approval"><p className="whitespace-pre-wrap">{conditions}</p></Alert>}
    {/* Section 59 (SafetyDriverTabsScreen): four tabs beside a right column. Below xl the right column's first cards
        (licence rules, Dispatch, contact) come before the tabs, and the rest after them (SafetyDriverTabsPhoneScreen). */}
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px] xl:grid-rows-[auto_1fr] xl:items-start">
      <div className="order-2 min-w-0 xl:order-none xl:col-start-1 xl:row-span-2 xl:row-start-1">
        <label className="mb-4 grid gap-1.5 text-sm font-medium sm:hidden">Show
          <select value={tab} onChange={event => setTab(event.target.value)} className={cn(inputClass, 'mt-0 w-full')}>
            {tabs.map(item => <option key={item.key} value={item.key}>{item.label}{item.count ? ` (${item.count})` : ''}</option>)}</select></label>
        <Tabs label="Driver sections" keepMounted value={tab} onValueChange={setTab} items={tabs} className="max-sm:[&>[role=tablist]]:hidden" panels={{
          ready: <div className="space-y-6">
        {roadReady && (driver.status === 'CLEARED' || roadReady.groupChanges.length > 0) && <RoadReadyCard driver={driver} ready={roadReady} contracts={driver.contracts ?? []} canWork={canReady && driver.status === 'CLEARED'} opened={readyOpen} onOpen={openReady} />}
          </div>,
          clearance: <div className="space-y-6">
        {/* A driver added from a paper file was cleared on paper: their paper file takes clearance's place. */}
        {paperFile ? <PaperFileCard driver={driver} file={paperFile} canWork={canPaper} />
          : driver.clearance && (clearing || driver.clearance.items.length > 0 || driver.clearance.employers.length > 0) && <ClearanceCard driver={driver} canWork={canClear} />}
        {driver.annualReviews && (driver.status === 'CLEARED' || driver.annualReviews.items.length > 0) && <AnnualReviewCard driver={driver} canRecord={driver.status === 'CLEARED' && (decider || owns)} />}
        {driver.testing && (driver.status === 'CLEARED' || !!driver.testing.items?.length) && <TestingCard driver={driver} canRecord={driver.status === 'CLEARED' && (decider || owns)} canVoid={decider && !closed} />}
        {!!driver.claims?.length && <DriverClaimsCard claims={driver.claims} />}
        {driver.incidents && (driver.status === 'CLEARED' || (driver.status === 'LEFT' && !!driver.clearedAt && canRecordIncident) || driver.incidents.items.length > 0 || toRecord.length > 0) && <IncidentsCard driver={driver} canRecord={canRecordIncident} canVoid={decider && (!closed || driver.status === 'LEFT')}
          recordFrom={recordFrom} onRecordOpened={() => setRecordFrom(null)} />}
        {driver.trucks && driver.driverType === 'OWNER_OPERATOR' && (driver.status === 'APPROVED' || driver.status === 'CLEARED' || driver.trucks.items.length > 0) && <TrucksCard driver={driver} canChange={(driver.status === 'APPROVED' || driver.status === 'CLEARED') && (screener || owns)} />}
          </div>,
          docs: <div className="space-y-6">
        <Card>
          <CardHeader title="Details" />
          <CardBody><DescriptionList items={[
            { label: 'First name', value: driver.firstName }, { label: 'Last name', value: driver.lastName },
            { label: 'Phone', value: phoneLabel(driver.phone) }, { label: 'Email', value: emailLabel(driver.email) },
            { label: 'Driver type', value: driverTypes[driver.driverType] }, { label: 'License', value: license(driver), emptyLabel: 'Not known yet' },
            { label: 'Years driving', value: driver.experienceYears === null ? null : String(driver.experienceYears), emptyLabel: 'Not known yet' },
            { label: 'Where they came from', value: driver.source },
            { label: 'Notes', value: driver.notes ? <span className="whitespace-pre-wrap font-normal">{driver.notes}</span> : null, span: true, emptyLabel: 'No notes' }]} /></CardBody>
        </Card>
        {driver.screening && (DECIDING.includes(driver.status) || driver.screening.reviews.length > 0) && <DecisionCard driver={driver} decider={decider} />}
        {/* Kept while corrections are out too: the new link is shown once from this card after the driver leaves screening. */}
        {driver.screening && (driver.status === 'SCREENING' || driver.screening.checks.length > 0 || driver.screening.mvr || driver.application?.correctionNote) && <ScreeningCard driver={driver} screener={screener} />}
        {(driver.application !== undefined || driver.link !== undefined) && <ApplicationCard driver={driver} screener={screener} owns={owns} />}
        {driver.application?.status === 'SUBMITTED' && driver.application.history && <HistoryReview history={driver.application.history} sentOn={driver.application.submittedAt}
          currentAddress={[driver.application.fields.addressLine1, driver.application.fields.city, [driver.application.fields.state, driver.application.fields.zip].filter(Boolean).join(' ')].filter(Boolean).join(', ')} />}
        {driver.documents !== undefined && (driver.documents.length > 0 || driver.application) && <DriverDocuments driver={driver} canVerify={screener || owns}
          renewals={canRenew ? { renew: kind => setRenewing({ kind }), check: (kind, scan) => setChecking({ kind, scan }), cancelLink: kind => void cancelLink(kind) } : undefined} />}
        {driver.consents && (driver.consents.signatures.length > 0 || (driver.application && driver.consents.missing.length > 0)) && <ConsentCard driver={driver} />}
          </div>,
          activity: <DriverActivity activity={driver.activity} title={eventTitle} meta={eventMeta} />,
        }} />
      </div>
      <div className="order-1 min-w-0 space-y-6 xl:order-none xl:col-start-2 xl:row-start-1">
      {driver.clearance && clearing && !paperFile && <ClearanceProgress driver={driver} canWork={canClear} />}
      {driver.status === 'CLEARED' && driver.assignments && <Card>
        <CardHeader title="Dispatch" />
        <CardBody>{assignment ? <DescriptionList layout="rows" items={[{ label: 'MC', value: assignment.mc }, { label: 'Dispatcher', value: `${assignment.dispatcher}${assignment.team ? ` · ${assignment.team}` : ''}` },
          { label: 'Truck', value: assignment.truck, emptyLabel: 'No truck yet' },
          ...(assignment.trailer ? [{ label: 'Trailer', value: assignment.trailer }] : []), { label: 'Since', value: <LocalTime iso={assignment.startedAt} format="date" /> }]} />
          : <p className="text-sm text-muted-foreground">Waiting for Dispatch to assign an MC and a dispatcher.</p>}</CardBody>
      </Card>}
        <Card><CardHeader title="Contact" /><CardBody><DescriptionList layout="rows" items={[{ label: 'Phone', value: driver.phone ? <a className="underline-offset-4 hover:underline" href={telHref(driver.phone)}>{phoneLabel(driver.phone)}</a> : null, emptyLabel: 'Not recorded' },
          { label: 'Email', value: emailLabel(driver.email), emptyLabel: 'Not recorded' }]} /></CardBody></Card>
      </div>
      <div className="order-3 min-w-0 space-y-6 xl:order-none xl:col-start-2 xl:row-start-2">
      {(clearing || driver.status === 'SCREENING' || driver.status === 'AWAITING_DECISION') && <LicenseRulesCard driver={driver} />}
      {gettingReady && <Card><CardHeader title="Telegram group" description="One per truck. The workspace can’t create or change groups; it reminds whoever looks after the driver when someone joins or leaves." /></Card>}
      {paperFile && !closed && <CatchUpCard driver={driver} file={paperFile} canWork={canPaper} onSend={() => start('catchup')} />}
      {driver.reminders && clearing && <RemindersCard driver={driver} onLink={canLinkTelegram ? () => void createTelegramLink() : undefined} pending={linking} />}
      <Card>
        <CardHeader title="Safety people" />
        <CardBody className="space-y-5">
          <DescriptionList layout="rows" items={[{ label: 'Safety lead', value: who(driver.safetyLead), emptyLabel: 'Not set' },
            { label: 'Safety Manager', value: owner ? <>{who(owner.owner) ?? 'A former account'}<span className="block text-[13px] font-normal text-muted-foreground">Since <LocalTime iso={owner.startedAt} format="date" /></span></> : null,
              emptyLabel: OWNABLE.includes(driver.status) ? 'None yet' : 'Assigned after approval' }]} />
          {/* A lead added by someone who isn't a Safety lead (the GM, an administrator) starts with nobody screening them; it matters until screening ends. */}
          {screener && !driver.safetyLead && SCREENED.includes(driver.status) && <div className="space-y-2">
            <p className="text-[13px] text-muted-foreground">Nobody screens this driver yet. Choose a Safety lead.</p>
            <Button variant="outline" className="w-full" disabled={!people.leads.length} onClick={() => start('edit')}><UserCheck aria-hidden="true" className="size-4" />Choose Safety lead</Button>
          </div>}
          {screener && OWNABLE.includes(driver.status) && <Button variant="outline" className="w-full" disabled={!staff.length} onClick={() => start('owner')}>
            <UserCheck aria-hidden="true" className="size-4" />{owner ? 'Change Safety Manager' : 'Assign Safety Manager'}</Button>}
          {driver.owners.length > 1 && <div>
            <p className="text-[13px] font-medium text-muted-foreground">Earlier owners</p>
            <ul className="mt-2 space-y-2 text-sm">{driver.owners.filter(row => row.endedAt !== null).map(row => <li key={row.id}>
              <span className="font-medium">{who(row.owner) ?? 'A former account'}</span>
              <span className="block text-[13px] text-muted-foreground"><LocalTime iso={row.startedAt} format="date" /> – <LocalTime iso={row.endedAt!} format="date" /></span>
            </li>)}</ul>
          </div>}
        </CardBody>
      </Card>
      </div>
    </div>
    {telegramLink && <OneTimeLinkDialog link={telegramLink} email={driver.email} title={`Telegram link for ${driver.firstName || name}’s reminders`} onClose={() => { setTelegramLink(null); router.refresh(); }}
      description={`Send it to ${driver.firstName || name} yourself, by text. It opens our bot in Telegram; once they tap Start, reminders go there instead of email.`}
      footer={<>It works once, until <LocalTime iso={telegramLink.expiresAt} format="date" />. It only connects reminders: it doesn’t open their documents or application.</>} />}
    {renewing && <RenewDialog driver={renewalDriver} kind={renewing.kind} expired={expiredRenewals.some(row => row.kind === renewing.kind)}
      openLink={driver.renewals?.find(row => row.kind === renewing.kind)?.link ?? null} initialHow={renewing.how} onClose={() => setRenewing(null)} />}
    {checking && <CheckRenewalDialog driver={renewalDriver} kind={checking.kind} scan={checking.scan} onClose={() => setChecking(null)}
      onUnreadable={() => { setChecking(null); setRenewing({ kind: checking.kind, how: 'link' }); }} />}
    {action === 'catchup' && <CatchUpLinkDialog driver={driver} onClose={() => setAction(null)} />}
    {action && action !== 'catchup' && <Dialog open onClose={() => setAction(null)} busy={pending} title={titles[action]} tone={action === 'withdraw' || action === 'left' ? 'danger' : undefined}
      description={action === 'withdraw' ? 'The record is closed and kept. You can reopen it later.' : action === 'left' ? 'The record is closed and kept. Their owner and dispatch assignment end on the last day, and the dispatcher stops counting them.' : action === 'reopen' ? 'They start again as a lead.' : action === 'owner' ? 'The safety staff member who looks after this driver from now on.' : undefined}
      actions={<Button type="submit" form="driver-action" variant={action === 'withdraw' || action === 'left' ? 'destructive' : 'default'}>{pending ? 'Saving…' : action === 'withdraw' ? 'Withdraw' : action === 'left' ? 'Mark as left' : action === 'reopen' ? 'Reopen' : action === 'owner' ? 'Assign' : 'Save changes'}</Button>}>
      {action === 'edit' ? <DriverForm id="driver-action" driver={driver} leads={screener ? people.leads : undefined} onSubmit={submit} error={error} />
        : <form id="driver-action" onSubmit={submit} className="space-y-4">
          {action === 'withdraw' && <Textarea label="Why" name="reason" required maxLength={500} rows={3} hint="For example: no reply, took another job, didn’t meet requirements." />}
          {action === 'left' && <>
            <Input label="Last day they worked" name="leftOn" type="date" required width="sm" max={today ?? undefined} defaultValue={today ?? undefined} />
            <Textarea label="Why" name="reason" required maxLength={500} rows={3} hint="For example: resigned, contract ended. No health or other private details." />
          </>}
          {action === 'owner' && <>
            <Select label="Safety Manager" name="ownerId" required placeholder="Choose a person" width="full" options={staff.map(person => ({ value: person.id, label: person.name }))} />
            {owner && <Textarea label="Why the Safety Manager is changing" name="reason" required maxLength={500} rows={3} />}
          </>}
          <Notice message={error} error />
        </form>}
    </Dialog>}
  </div>;
}
