'use client';
import { useRouter } from 'next/navigation';
import { phoneLabel } from '@/lib/phone';
import { focusAfterReload } from './reload-focus';
import { DialogRefusal } from './dialog-refusal';
import { useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { PageCrumb } from '@/components/shell-context';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Checklist, type ChecklistItem } from '@/components/ui/checklist';
import { Input, RadioGroup, Select, Textarea } from '@/components/ui/field';
import { Progress } from '@/components/ui/feedback';
import { DescriptionList } from '@/components/ui/description-list';
import { Timeline } from '@/components/ui/timeline';
import { Dialog } from '@/components/ui/dialog';
import { Alert } from '@/components/ui/alert';
import { LocalTime } from '@/components/ui/local-time';
import { useToast } from '@/components/ui/toast';
import { Badge, StatusBadge, statusLabel } from '@/components/ui/status-badge';
import { TaskHeader, useKeepWindowOpen } from '@/components/task-window';
import { ApiError, errorMessage, mutate } from '@/lib/client-api';
import { GoogleActionButtons } from '@/features/google/actions';
import { googleActionTitle } from '@/features/google/action-words';
import { GoogleCheckAlerts, googleLine } from '@/features/google/checks';
import type { GoogleCheck } from '@/features/google/types';
import { useCheckNow } from '@/features/ringcentral/checks';
import { readApi } from '@/features/onboarding/types';
import { OffBefore, OffParts, OffTicks } from './ringcentral-off';
import { allOff, offWords, TICK_FIRST, type RingCentralOff } from './ringcentral-words';
import { actionWord, emailDoneOptions, startDone, emailStepText, type EmailAction, type EmailDone } from './email-words';

// IT requests about company accounts (Design System section 33: ItCloseAccountTaskScreen, and a move's new accounts).
export interface AccountRequestDetail {
  request: { id: string; memberId: string; kind: 'CLOSE' | 'MOVE'; version: number; status: string; note: string | null; emailAfter: 'FORWARD' | 'SUSPEND'; forwardToName: string | null; /** The name they had before a new one given with this move (section 45); an older API sends none. */ formerName?: string | null; managerName: string | null;
    /** Section 40; an older API sends neither. */
    emailAction?: EmailAction; emailDone?: EmailDone | null;
    /** Section 95: what IT turned off for the number to close; an older API sends none, and the page asks for none. */
    ringCentralOff?: RingCentralOff[];
    newCompanyEmail: string | null; newRingCentralNumber: string | null; newRingCentralExtension: string | null; createdAt: string; completedAt: string | null; cancelledAt: string | null;
    profile: { displayName: string; fromMc: string | null; toMc: string | null; close: { label: string; value: string }[]; keep: { value: string; reason: string }[]; create: string[] } };
  tasks: { id: string; key: string; label: string; description: string; status: string; notes: string; updatedAt: string }[];
  activity: { id: string; event: string; createdAt: string; metadata: Record<string, unknown> }[];
}
const OUTCOMES = ['PENDING', 'IN_PROGRESS', 'BLOCKED', 'COMPLETED'] as const;

/**
 * One account request: what to close, keep and create, the checklist, and (for a move) the new accounts IT records. Finishing
 * the last task updates the record and tells whoever asked; nobody else is messaged.
 */
export function ItAccountRequestView({ initial, google = null, readOnly = false, emergency = false }: { initial: AccountRequestDetail; /** Section 88 slice 2: what Google says about the email to close, and its button. */ google?: GoogleCheck | null; readOnly?: boolean; /** The emergency administrator: Google's routes refuse them. */ emergency?: boolean }) {
  const toast = useToast(), router = useRouter(), checkNow = useCheckNow(google, null, 'account', initial.request.id);
  const [data, setData] = useState(initial), [pending, setPending] = useState<'refresh' | 'task' | 'contact' | null>(null);
  const [editing, setEditing] = useState<AccountRequestDetail['tasks'][number] | null>(null), [status, setStatus] = useState('PENDING'), [emailDone, setEmailDone] = useState<EmailDone | ''>(''), [error, setError] = useState('');
  const [said, setSaid] = useState(''), [turnedOff, setTurnedOff] = useState<RingCentralOff[]>([]), [stale, setStale] = useState(false);
  /** After the Google button: what it did, and on to the task's Update once the page has redrawn (the pressed button is gone). */
  const closedInGoogle = (words: string | null) => { if (words) setSaid(words); requestAnimationFrame(() => requestAnimationFrame(() => document.getElementById('account-update-CLOSE_EMAIL')?.focus())); };
  // A move's New tasks take their account in the task itself, as the setup checklist does: completing one needs it.
  const [account, setAccount] = useState(''), [extension, setExtension] = useState('');
  useKeepWindowOpen(pending === 'task');
  const { request, tasks } = data, profile = request.profile, closed = !!request.completedAt || !!request.cancelledAt, busy = !!pending, move = request.kind === 'MOVE';
  const completed = tasks.filter(task => task.status === 'COMPLETED').length;
  // Closing an email records what IT did with it (section 40), starting at what was asked; an older API doesn't ask.
  const needsEmailDone = editing?.key === 'CLOSE_EMAIL' && request.emailAction !== undefined;
  const closedEmail = profile.close.find(item => item.label === 'Company email')?.value;
  // Closing a number records the four things turned off in RingCentral (section 95), as a removal does.
  // One completed before they were asked for shows no ticks while it stays Completed.
  const closesNumber = editing?.key === 'CLOSE_NUMBER' && request.ringCentralOff !== undefined, beforeTicks = closesNumber && editing.status === 'COMPLETED' && status === 'COMPLETED' && !request.ringCentralOff?.length && !turnedOff.length;
  const needsTicks = closesNumber && !beforeTicks, closedNumber = profile.close.find(item => item.label === 'RingCentral number')?.value;
  const field = editing?.key === 'NEW_EMAIL' ? { label: 'New company email', prompt: 'new company email', type: 'email', max: 254, recorded: request.newCompanyEmail ?? '' }
    : editing?.key === 'NEW_NUMBER' ? { label: 'New RingCentral number', prompt: 'new RingCentral number', type: 'tel', max: 40, recorded: request.newRingCentralNumber ?? '' } : null;
  // Without its account, a New task can't be marked completed (the API refuses it); the status it has stays offered.
  const statusOptions = OUTCOMES.filter(value => value !== 'COMPLETED' || !field || !!account.trim() || editing?.status === 'COMPLETED');
  function open(task: AccountRequestDetail['tasks'][number]) {
    setEditing(task); setStatus(task.status); setEmailDone(startDone(request.emailDone, request.emailAction, request.emailAfter === 'FORWARD')); setTurnedOff(request.ringCentralOff ?? []); setError(''); setStale(false);
    setAccount(task.key === 'NEW_EMAIL' ? request.newCompanyEmail ?? '' : task.key === 'NEW_NUMBER' ? request.newRingCentralNumber ?? '' : ''); setExtension(request.newRingCentralExtension ?? '');
  }
  async function refresh() { setPending('refresh'); try { setData(await readApi<AccountRequestDetail>(`it/accounts/${request.id}`)); router.refresh(); toast({ title: 'Request refreshed' }); } catch (failure) { toast({ tone: 'danger', title: 'Not refreshed', description: errorMessage(failure, 'Unable to refresh.') }); } finally { setPending(null); } }
  async function update(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!editing || busy) return;
    const notes = String(new FormData(event.currentTarget).get('notes') ?? '');
    if (status === 'BLOCKED' && !notes.trim()) { setError('Describe what is blocking this task.'); return; }
    if (needsEmailDone && status === 'COMPLETED' && !emailDone) { setError('Choose what you did with the email.'); return; }
    if (needsTicks && status === 'COMPLETED' && !allOff(turnedOff)) { setError(TICK_FIRST); return; }
    if (field && status === 'COMPLETED' && !account.trim()) { setError(`Enter the ${field.prompt} first.`); return; }
    const accountChanged = !!field && (account.trim() !== field.recorded || (editing.key === 'NEW_NUMBER' && extension.trim() !== (request.newRingCentralExtension ?? '')));
    const taskChanged = status !== editing.status || notes !== editing.notes;
    setPending('task'); setError('');
    try {
      // The account first, then the task with the version it returns, so completing sees what was just recorded.
      let current = data;
      if (accountChanged) current = await mutate<AccountRequestDetail>(`it/accounts/${request.id}/contact`, 'PATCH', { version: current.request.version,
        ...(editing.key === 'NEW_EMAIL' ? { companyEmail: account.trim() } : { ringCentralNumber: account.trim(), ringCentralExtension: extension.trim() }) });
      if (taskChanged || !accountChanged) current = await mutate<AccountRequestDetail>(`it/accounts/${request.id}/tasks/${editing.key}`, 'PATCH', { version: current.request.version, status, notes, ...(needsEmailDone && emailDone ? { emailDone } : {}), ...(needsTicks ? { ringCentralOff: turnedOff } : {}) });
      setData(current); setEditing(null); setSaid('');
      // Finished: the buttons are gone, so the title says it.
      if (current.request.completedAt) focusAfterReload(`account-update-${editing.key}`);
      // Google's line and button follow the saved task.
      router.refresh();
      toast(current.request.completedAt ? { title: 'Finished', description: `${request.managerName ?? 'The manager'} has been notified.` } : { title: accountChanged && !taskChanged ? `${field!.label} saved` : 'Checklist task updated' });
    } catch (failure) { setError(errorMessage(failure, 'Unable to update. Your entries have been kept.')); setStale(failure instanceof ApiError && failure.reason?.code === 'RELOAD'); } finally { setPending(null); }
  }
  const items = tasks.map((task): ChecklistItem => ({ id: task.key, title: task.label, status: task.status as ChecklistItem['status'], note: task.notes || undefined,
    description: task.key === 'CLOSE_EMAIL' && request.emailAction && closedEmail ? `${emailStepText(closedEmail, request.emailAction, request.emailAfter === 'FORWARD', request.forwardToName)} ${request.managerName ?? 'The manager'} chose ${actionWord(request.emailAction)}.`
      : task.key === 'CLOSE_EMAIL' && request.emailAfter === 'FORWARD' ? `${task.description} Forward new email to ${request.forwardToName ?? 'the manager'} for 30 days.` : task.description,
    meta: (task.status !== 'PENDING' || googleLine(google, task.key) || task.key === 'CLOSE_EMAIL') && <>{task.status !== 'PENDING' && <>Updated <LocalTime iso={task.updatedAt} /></>}{googleLine(google, task.key)}{task.key === 'CLOSE_EMAIL' && !closed && !readOnly && <><GoogleActionButtons<AccountRequestDetail> check={task.status === 'COMPLETED' && google ? { ...google, actions: undefined } : google} onClosed={closedInGoogle} kind="account" requestId={request.id} version={request.version} chosenBy={request.managerName ?? undefined}
      lastOpen={tasks.filter(item => item.key !== 'CLOSE_EMAIL').every(item => item.status === 'COMPLETED')} onSaved={setData} />
      {/* Kept in the page while empty, so a screen reader hears it when it fills. */}<span role="status" className={said ? 'mt-1.5 block text-sm text-foreground' : undefined}>{said}</span></>}</>,
    extra: task.key !== 'CLOSE_NUMBER' || !request.ringCentralOff ? undefined : task.status === 'COMPLETED' && !request.ringCentralOff.length ? <OffBefore />
      : request.cancelledAt && !request.ringCentralOff.length ? undefined : <OffParts off={request.ringCentralOff} title="In RingCentral" />,
    actionBelow: task.key === 'CLOSE_NUMBER' && !!request.ringCentralOff,
    action: !closed && !readOnly && <Button id={`account-update-${task.key}`} variant="outline" size="sm" disabled={busy} onClick={() => open(task)}>Update<span className="sr-only">: {task.label}</span></Button> }));
  const title = move ? `New accounts for ${profile.displayName}` : `Close ${profile.displayName}’s ${profile.fromMc ?? ''} account`.replace('  ', ' ');
  return <div className="space-y-6">
    <PageCrumb label={profile.displayName} />
    <div className="has-[>[role=status]:only-child:empty]:mb-0!"><TaskHeader title={title} badge={request.cancelledAt ? <Badge label="Cancelled" tone="neutral" /> : <StatusBadge status={request.completedAt ? 'COMPLETED' : request.status} />}
      meta={[<>Asked by {request.managerName ?? 'a manager'} on <LocalTime iso={request.createdAt} format="date" /></>, move ? `${profile.fromMc ?? 'No MC'} to ${profile.toMc}` : null].filter(Boolean)}
      action={!closed && <div className="flex flex-wrap items-start gap-2">{!readOnly && !emergency && checkNow.button}<Button variant="outline" disabled={busy} onClick={() => void refresh()}><RefreshCw aria-hidden="true" className="size-4" />{pending === 'refresh' ? 'Refreshing…' : 'Refresh'}</Button></div>} />{checkNow.status}</div>
    {request.cancelledAt && <Alert tone="info" title="Cancelled"><p>They’re leaving, so their removal checklist lists what to close now.</p></Alert>}
    {request.completedAt && <Alert tone="success" title="Finished"><p>Finished <LocalTime iso={request.completedAt} />. {request.managerName ?? 'The manager'} was notified and this checklist is read-only.</p></Alert>}
    {move && request.formerName && !closed && <Alert tone="info" title={`New name at ${profile.toMc ?? 'the new MC'}`}><p>Make the new email and RingCentral user for {profile.displayName}. Their earlier name was {request.formerName}.</p></Alert>}
    {request.note && !closed && <Alert tone="info" title={`Note from ${request.managerName ?? 'the manager'}`}><p className="whitespace-pre-wrap">{request.note}</p></Alert>}
    {!closed && <GoogleCheckAlerts check={google} />}
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px] xl:items-start">
      <div className="min-w-0 space-y-6">
        <Card><CardHeader title="Checklist" description={closed ? 'Every task is finished.' : 'Finishing the last task updates their record and lets the manager know.'} actions={<Progress className="w-44" label="Progress" value={completed} max={tasks.length} />} />
          <div className="mt-3 border-t border-border"><Checklist titleAs="h3" items={items} /></div></Card>
        <Card><CardHeader title="Activity" /><CardBody><Timeline items={[...data.activity].reverse().map(event => ({ id: event.id, title: event.event === 'TASK_UPDATED' ? `Task updated · ${tasks.find(task => task.key === event.metadata.key)?.label ?? String(event.metadata.key)} · ${statusLabel(String(event.metadata.newStatus))}`
          : event.event === 'GOOGLE_ACTION' ? googleActionTitle(event.metadata) : event.event === 'ACCOUNTS_RECORDED' ? 'New accounts recorded' : event.event === 'IT_ACCOUNT_COMPLETED' ? 'Finished' : event.event === 'NUMBER_CORRECTED' ? `The number to close was corrected: ${event.metadata.reopened ? 'the step is open again' : 'tick each part for the new one'}` : event.event === 'MANAGER_HANDED_OVER' ? 'Handed over to another manager' : 'Request created', meta: <>{offWords(event.metadata.ringCentralOff) && <>{offWords(event.metadata.ringCentralOff)} · </>}<LocalTime iso={event.createdAt} /></> }))} /></CardBody></Card>
      </div>
      <div className="min-w-0 space-y-6 xl:sticky xl:top-20">
        {profile.close.length > 0 && <Card><CardHeader title="Close" /><CardBody><DescriptionList layout="rows" items={profile.close.map(item => ({ label: item.label, value: <span className="break-all">{item.label === 'RingCentral number' ? phoneLabel(item.value) : item.value}</span> }))} /></CardBody></Card>}
        {profile.keep.length > 0 && <Card><CardHeader title="Keep" description="Still signs in to a load board, so it stays open." /><CardBody><DescriptionList layout="rows" items={profile.keep.map(item => ({ label: item.reason, value: <span className="break-all">{item.value}</span> }))} /></CardBody></Card>}
        {move && <Card><CardHeader title={`New at ${profile.toMc}`} description="Recorded in their New tasks." />
          <CardBody><DescriptionList layout="rows" items={[
            { label: 'Company email', value: request.newCompanyEmail ? <span className="break-all">{request.newCompanyEmail}</span> : null, emptyLabel: 'Set in the New company email task' },
            { label: 'RingCentral number', value: request.newRingCentralNumber ? `${phoneLabel(request.newRingCentralNumber)}${request.newRingCentralExtension ? ` · ext. ${request.newRingCentralExtension}` : ''}` : null, emptyLabel: 'Set in the New RingCentral number task' }]} /></CardBody></Card>}
        <p className="text-xs leading-5 text-muted-foreground">{google?.actions?.close && !closed ? 'Checklist updates are records. Only the Google button changes the account, after you confirm.' : 'Checklist updates are manual records; they don’t change accounts for you.'} Don’t put passwords in notes.</p>
      </div>
    </div>
    {editing && <Dialog open onClose={() => setEditing(null)} title={`Update ${editing.label}`} description={[profile.displayName, field ? profile.toMc : profile.fromMc, closesNumber ? phoneLabel(closedNumber) : null].filter(Boolean).join(' · ')} busy={!!pending}
      actions={stale ? <Button onClick={() => { const id = `account-update-${editing.key}`; setEditing(null); void refresh().then(() => focusAfterReload(id)); }}><RefreshCw aria-hidden="true" className="size-4" />Reload</Button> : <Button form="it-account-editor" type="submit">{pending === 'task' ? 'Saving…' : 'Save task'}</Button>}>
      <form id="it-account-editor" onSubmit={update} className="space-y-4">
        {field && <Input label={field.label} name="account" type={field.type} optional={status !== 'COMPLETED'} maxLength={field.max} value={account} autoComplete="off" width="md"
          onChange={event => { setAccount(event.target.value); if (!event.target.value.trim() && status === 'COMPLETED' && editing.status !== 'COMPLETED') setStatus('IN_PROGRESS'); }}
          hint={`At ${profile.toMc ?? 'the new MC'}. It becomes their main ${editing.key === 'NEW_EMAIL' ? 'email' : 'number'} once this checklist is finished.`} />}
        {editing.key === 'NEW_NUMBER' && <Input label="Extension" name="extension" optional inputMode="numeric" pattern="[0-9]{1,6}" maxLength={6} value={extension} onChange={event => setExtension(event.target.value)} autoComplete="off" width="sm" hint="Digits only." />}
        <Select label="Status" name="status" value={status} onChange={event => setStatus(event.target.value)} width="sm" options={statusOptions.map(value => ({ value, label: statusLabel(value) }))}
          hint={field && !account.trim() ? `Enter the ${field.prompt} to mark it completed.` : undefined} />
        {needsEmailDone && request.emailAction && <RadioGroup name="emailDone" label="What you did with the email" value={emailDone} onChange={value => setEmailDone(value as EmailDone)} options={emailDoneOptions(request.emailAfter === 'FORWARD')}
          hint={`${request.managerName ?? 'The manager'} chose ${actionWord(request.emailAction)}. Needed to mark the task completed.`} />}
        {beforeTicks && <OffBefore />}
        {needsTicks && <OffTicks value={turnedOff} onChange={setTurnedOff} />}
        <Textarea label="Notes" name="notes" optional defaultValue={editing.notes} rows={3} hint="Never passwords." />
        <DialogRefusal message={error} reload={stale} />
      </form>
    </Dialog>}
  </div>;
}
