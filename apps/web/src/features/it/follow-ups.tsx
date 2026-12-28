'use client';
import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import { MoreHorizontal, RefreshCw, Trash2 } from 'lucide-react';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { useKeepWindowOpen } from '@/components/shell-context';
import { Badge } from '@/components/ui/status-badge';
import { Alert } from '@/components/ui/alert';
import { Dialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/field';
import { DropdownMenu } from '@/components/ui/dropdown-menu';
import { LocalTime } from '@/components/ui/local-time';
import { useToast } from '@/components/ui/toast';
import { ApiError, errorMessage, mutate, readApi } from '@/lib/client-api';
import { dayLabel } from '@/lib/navigation';
import type { RemovalDetail, RemovalFollowUp } from './types';
import { followUpTitle } from './follow-up-words';

const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' });

function followUpText(followUp: RemovalFollowUp) {
  if (followUp.kind === 'DELETE_NOW') {
    const to = followUp.transferToName ?? 'the manager';
    if (followUp.cancelledAt) return 'Cancelled: they came back, so nothing is deleted.';
    if (followUp.transferStatus === 'DONE') return `Google finished moving their Drive files to ${to}${followUp.transferDoneAt ? ` on ${new Date(followUp.transferDoneAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'America/New_York' })}` : ''}. The account is suspended in /Leavers until you delete it.`;
    if (followUp.transferStatus === 'RUNNING' && followUp.transferStarted === false) return `Google didn’t answer when the transfer to ${to} was started, so it may or may not be running. Check the Admin console (Data transfer): if it isn’t there, do it by hand and mark it done.`;
    if (followUp.transferStatus === 'FAILED') return `Google stopped moving their Drive files to ${to}. The account is still suspended with all its files. Try again (files already moved stay with ${to}), delete without the files, or do it in the Admin console and mark it done.`;
    return `Google is moving their Drive files to ${to}. It often takes hours; the workspace checks every 15 minutes from 7 AM to 7 PM Eastern. Until then the account stays suspended in /Leavers.`;
  }
  const to = followUp.forwardToName ?? 'the manager';
  if (followUp.returnedAt) return `The routing rule still sends mail for ${followUp.email} to ${to}. Admin console › Apps › Gmail › Routing: delete it now.`;
  if (followUp.handedOverAt) return `The manager’s records were handed over to ${to}: change the routing rule for ${followUp.email} to send to them, then delete it on its day.`;
  return `Admin console › Apps › Gmail › Routing: delete the rule sending mail for ${followUp.email} to ${to}.`;
}

/**
 * Section 71 part B (GoogleRemovalActionsScreen, GoogleDeleteRunningScreen, GoogleDeleteNowScreen, GoogleTransferFailedScreen,
 * GoogleFollowUpsPhoneScreen): follow-ups after a removal. Each has its own date and never holds the removal open; IT or an
 * administrator ticks it, with who and when, also on a finished removal. Delete now and Delete without the files are offered
 * on a computer only. An older API sends no follow-ups and the card doesn't show.
 */
export function RemovalFollowUps({ who, removalId, initial, readOnly, title }: { who: string; removalId: string; initial: RemovalFollowUp[] | undefined; readOnly: boolean; title?: string }) {
  const toast = useToast();
  const router = useRouter();
  const [followUps, setFollowUps] = useState(initial ?? []);
  // A save can open the first one (a finished removal's forwarding), and a refresh can bring a newer list.
  const [loaded, setLoaded] = useState(initial);
  if (loaded !== initial) { setLoaded(initial); setFollowUps(initial ?? []); }
  const [busy, setBusy] = useState<string | null>(null), list = useRef<HTMLUListElement>(null), pressed = useRef<Element | null>(null);
  const start = (id: string) => { pressed.current = document.activeElement; setBusy(id); };
  /** What was pressed keeps the focus (a refusal); gone once it's saved, the next follow-up's button takes it, or the list. */
  const settled = () => { setBusy(null); requestAnimationFrame(() => requestAnimationFrame(() => {
    if (document.activeElement && document.activeElement !== document.body) return;
    const again = pressed.current;
    if (again instanceof HTMLButtonElement && again.isConnected && !again.disabled && list.current?.contains(again)) { again.focus(); return; }
    ([...list.current?.querySelectorAll<HTMLElement>('button:not(:disabled)') ?? []].find(button => button.checkVisibility()) ?? list.current)?.focus();
  })); };
  const [deleting, setDeleting] = useState<{ followUp: RemovalFollowUp; withoutFiles: boolean; restoreBy: string } | null>(null), [typed, setTyped] = useState(''), [dialogError, setDialogError] = useState<string | null>(null);
  useKeepWindowOpen(!!busy);
  if (!followUps.length) return null;
  /** Reads what is saved now, after a refusal (someone else ticked it, or Google's state moved on). */
  async function reload() { const saved = await readApi<RemovalDetail>(`it/removals/${removalId}`).then(detail => detail.followUps ?? null, () => null); if (saved) setFollowUps(saved); return saved; }
  async function done(followUp: RemovalFollowUp) {
    start(followUp.id);
    try {
      setFollowUps(await mutate<RemovalFollowUp[]>(`it/removals/${removalId}/follow-ups/${followUp.id}/done`, 'POST', { version: followUp.version }));
      toast({ title: 'Marked as done' });
      // The sidebar's IT count and Needs you include due follow-ups.
      router.refresh();
    } catch (error) {
      // Someone else ticked it or it changed: show what is saved now.
      const saved = error instanceof ApiError && error.kind === 'conflict' ? await reload() : null;
      const now = saved?.find(item => item.id === followUp.id);
      if (now?.doneAt) toast({ title: `Already marked as done by ${now.doneByName ?? 'someone'}` });
      else toast({ tone: 'danger', title: 'Not marked as done', description: errorMessage(error, 'Unable to save.') });
    } finally { settled(); }
  }
  /** Slice 3's Google calls: Check Google now on a transfer, Try the transfer again. */
  async function google(followUp: RemovalFollowUp, action: 'transfer-check' | 'transfer', words: { ok: string; failed: string }) {
    start(followUp.id);
    try { setFollowUps(await mutate<RemovalFollowUp[]>(`google/actions/removal/${removalId}/${action}`, 'POST', {})); toast({ title: words.ok }); router.refresh(); }
    catch (error) { toast({ tone: 'danger', title: words.failed, description: errorMessage(error, 'Google didn’t answer.') }); await reload(); }
    finally { settled(); }
  }
  async function deleteNow() {
    if (!deleting) return;
    start(deleting.followUp.id); setDialogError(null);
    try {
      setFollowUps(await mutate<RemovalFollowUp[]>(`google/actions/removal/${removalId}/delete-now`, 'POST', { confirm: typed.trim(), withoutFiles: deleting.withoutFiles }));
      setDeleting(null); toast({ title: 'Deleted in Google' }); router.refresh();
    } catch (error) { setDialogError(errorMessage(error, 'Google didn’t delete it.')); await reload(); }
    finally { settled(); }
  }
  const openDelete = (followUp: RemovalFollowUp, withoutFiles: boolean) => { setTyped(''); setDialogError(null); setDeleting({ followUp, withoutFiles, restoreBy: new Date(Date.now() + 20 * 86_400_000).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'America/New_York' }) }); };
  return <Card>
    <CardHeader title={title ?? (followUps.length === 1 ? 'Follow-up after the removal' : 'Follow-ups after the removal')} description="Doesn’t hold the removal open: IT or an administrator ticks it when it’s done."/>
    <CardBody>
      <ul ref={list} tabIndex={-1} className="divide-y divide-border">{followUps.map(followUp => {
        // The API's due (its US Eastern day), so the server's page and the browser agree; an answer without it is worked out here.
        const open = !followUp.doneAt && !followUp.cancelledAt, due = open && (followUp.due ?? followUp.dueOn <= today());
        const transfer = followUp.kind === 'DELETE_NOW' ? followUp.transferStatus ?? 'RUNNING' : null;
        const badge = followUp.doneAt ? <Badge label="Done" tone="success"/> : followUp.cancelledAt ? <Badge label="Cancelled" tone="neutral"/>
          : transfer === 'RUNNING' && followUp.transferStarted === false ? <Badge label="Check by hand" tone="warning"/> : transfer === 'RUNNING' ? <Badge label="Waiting for Google" tone="info"/> : transfer === 'FAILED' ? <Badge label="Due now" tone="danger"/>
          : due ? <Badge label="Due now" tone="warning"/> : <Badge label={`Due ${dayLabel(followUp.dueOn)}`} tone="neutral"/>;
        const label = <span className="sr-only">: {followUpTitle(followUp)}</span>;
        return <li key={followUp.id} className="grid gap-2 py-3 first:pt-0 last:pb-0">
          <div className="flex items-start justify-between gap-3"><p className="text-sm font-medium">{followUpTitle(followUp)}</p>{badge}</div>
          {open || followUp.cancelledAt ? <p className="text-[13px] leading-5 text-muted-foreground">{followUpText(followUp)}{open && !due && !transfer && ` Shown in Needs you from ${dayLabel(followUp.dueOn)}.`}
            {transfer === 'RUNNING' && followUp.transferCheckedAt && <> Last checked <LocalTime iso={followUp.transferCheckedAt}/>.</>}</p>
            : followUp.doneAt && <p className="text-[13px] leading-5 text-muted-foreground">Done by {followUp.doneByName ?? 'someone'} <LocalTime iso={followUp.doneAt}/>.</p>}
          {open && !readOnly && <div className="flex flex-wrap gap-2">
            {transfer === 'RUNNING' && followUp.transferStarted !== false && <Button size="sm" variant="outline" className="w-full max-sm:min-h-11 sm:w-auto" disabled={!!busy} onClick={() => void google(followUp, 'transfer-check', { ok: 'Checked with Google', failed: 'Google not checked' })}><RefreshCw aria-hidden="true" className="size-4"/>Check Google now{label}</Button>}
            {transfer === 'DONE' && <><Button size="sm" variant="destructive" className="hidden md:inline-flex" disabled={!!busy} onClick={() => openDelete(followUp, false)}><Trash2 aria-hidden="true" className="size-4"/>Delete now{label}</Button>
              <span className="text-[13px] text-muted-foreground md:hidden">Open on a computer to delete.</span></>}
            {/* GoogleTransferFailedScreen: one main button and a menu (Delete without the files on a computer only). */}
            {transfer === 'FAILED' && <><Button size="sm" className="w-full max-sm:min-h-11 sm:w-auto" disabled={!!busy} onClick={() => void google(followUp, 'transfer', { ok: 'Google is moving the files again', failed: 'The transfer didn’t start' })}><RefreshCw aria-hidden="true" className="size-4"/>Try the transfer again{label}</Button>
              <span className="hidden md:inline-flex"><DropdownMenu label="More" triggerIcon={MoreHorizontal} align="end" items={[{ label: 'Delete without the files', icon: Trash2, danger: true, onSelect: () => openDelete(followUp, true) }, { label: 'I did it by hand', onSelect: () => void done(followUp) }]}/></span>
              <Button size="sm" variant="outline" className="w-full max-sm:min-h-11 md:hidden" disabled={!!busy} onClick={() => void done(followUp)}>I did it by hand{label}</Button></>}
            {(!transfer || (transfer === 'RUNNING' && followUp.transferStarted === false)) && <Button size="sm" variant="outline" className="w-full max-sm:min-h-11 sm:w-auto" disabled={!!busy} onClick={() => void done(followUp)}>{busy === followUp.id ? 'Saving…' : transfer ? 'I did it by hand' : 'Mark as done'}{label}</Button>}
          </div>}
        </li>;
      })}</ul>
    </CardBody>
    {deleting && createPortal(<Dialog open onClose={() => setDeleting(null)} busy={!!busy} title={`Delete ${deleting.followUp.email} now?`}
      description={deleting.withoutFiles ? `${who} · The transfer failed, so their Drive files go with the account.` : `${who} · Google finished moving the Drive files to ${deleting.followUp.transferToName ?? 'the manager'}${deleting.followUp.transferDoneAt ? ` on ${new Date(deleting.followUp.transferDoneAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'America/New_York' })}` : ''}.`}
      actions={<Button variant="destructive" disabled={!!busy || typed.trim().toLowerCase() !== deleting.followUp.email.toLowerCase()} onClick={() => void deleteNow()}>{busy ? 'Working in Google…' : 'Delete in Google'}</Button>}>
      <div className="space-y-3">
        <Alert tone="danger" title={deleting.withoutFiles ? 'This deletes their email and Drive files' : 'This deletes their email too'}><p>{deleting.withoutFiles ? 'Nothing was moved.' : `The files are in ${deleting.followUp.transferToName ?? 'the manager'}’s Drive; their mail isn’t moved.`} Google restores a deleted user for 20 days only: after {deleting.restoreBy} it is gone for good.</p></Alert>
        <Input id="google-delete-now-confirm" label="Type the email to confirm" value={typed} maxLength={320} autoComplete="off" onChange={event => setTyped(event.currentTarget.value)} hint="Delete waits until it matches." />
        <p className="text-[13px] text-muted-foreground">Refused if they came back, or if Google shows the account active or outside /Leavers: nothing is deleted then.</p>
        {dialogError && <Alert tone="danger" title="Google didn’t do it"><p>{dialogError}</p></Alert>}
      </div>
    </Dialog>, document.body)}
  </Card>;
}
