'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { Alert, Notice } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { DescriptionList } from '@/components/ui/description-list';
import { Dialog } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/field';
import { LocalTime } from '@/components/ui/local-time';
import { PageCrumb } from '@/components/shell-context';
import { useToast } from '@/components/ui/toast';
import { TaskHeader } from '@/components/task-window';
import { useKeepWindowOpen } from '@/components/shell-context';
import { DialogRefusal } from './dialog-refusal';
import { focusAfterReload } from './reload-focus';
import { ApiError, errorMessage, mutate } from '@/lib/client-api';
import { RequestBadge, requestTitle, type SeatRequest } from '@/features/load-boards/requests';
import { PROVIDER } from '@/features/load-boards/seats';
import { requestSeatLines, type SeatPool } from '@/features/load-boards/seat-count';

export interface SeatRequestDetail { request: SeatRequest; person: { id: string; name: string; position: string; supportType: string; status: string; mc: string | null } | null; sharedWith: string[];
  /** Section 86: the seats of the account it ends on and the one it adds to, while it waits; an older API sends none, nor for the GM. */ pools?: { from: SeatPool | null; to: SeatPool | null } }
const position = (person: SeatRequestDetail['person']) => !person ? '' : person.position === 'DISPATCHER' ? 'Dispatcher' : person.supportType === 'UPDATER' ? 'Updater' : 'Support';

/**
 * IT's task for one load board seat (section 48: LbItQueueScreen, LbItTaskScreen): the account, its MC and the sign-in.
 * Seat added (or moved, or ended) records it on their page and tells whoever asked; Can't do it needs a note they read.
 */
export function SeatRequestView({ data, readOnly = false }: { data: SeatRequestDetail; readOnly?: boolean }) {
  const router = useRouter(), toast = useToast();
  const { request, person } = data, open = request.status === 'WAITING';
  const [busy, setBusy] = useState(false), [cant, setCant] = useState(false), [error, setError] = useState(''), [stale, setStale] = useState(false);
  useKeepWindowOpen(busy);
  // Done here: its buttons are gone, so the title says it.
  const wasOpen = useRef(open);
  useEffect(() => { if (wasOpen.current && !open) focusAfterReload('seat-done'); wasOpen.current = open; }, [open]);
  const verb = request.kind === 'ADD' ? 'Seat added' : request.kind === 'MOVE' ? 'Seat moved' : 'Seat ended';
  const refused = (failure: unknown, words: string) => { setError(errorMessage(failure, words)); setStale(failure instanceof ApiError && failure.reason?.code === 'RELOAD'); };
  // Someone else changed or finished it: the window stays, with the request as it is now.
  function reload() { setCant(false); setError(''); setStale(false); router.refresh(); focusAfterReload('seat-done'); }
  // Its buttons are off after such a refusal, so the focus goes to Reload, also when the dialog closes.
  const askReload = stale && !cant;
  useEffect(() => { if (askReload) focusAfterReload('seat-reload'); }, [askReload]);
  const reloadButton = <Button id={cant ? undefined : 'seat-reload'} variant={cant ? 'default' : 'outline'} onClick={reload}><RefreshCw aria-hidden="true" className="size-4" />Reload</Button>;
  async function done() {
    if (busy) return; setBusy(true); setError(''); setStale(false);
    try { await mutate(`load-board-requests/${request.id}/done`, 'POST', { version: request.version }); toast({ title: verb }); router.refresh(); }
    catch (failure) { refused(failure, 'Unable to save. Reload the page and try again.'); }
    finally { setBusy(false); }
  }
  async function refuse(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (busy || stale) return; setBusy(true); setError('');
    try { await mutate(`load-board-requests/${request.id}/cant`, 'POST', { version: request.version, note: String(new FormData(event.currentTarget).get('note') ?? '') }); setCant(false); toast({ title: 'Recorded' }); router.refresh(); }
    catch (failure) { refused(failure, 'Unable to save. Your note has been kept.'); }
    finally { setBusy(false); }
  }
  const signIn = request.signInEmail ?? request.seatSignIn;
  const lines = !open || readOnly ? [] : requestSeatLines(request, data.pools, person?.status === 'LEFT');
  return <div className="space-y-6">
    <PageCrumb label={person?.name ?? 'Load board seat'} />
    <TaskHeader title={person?.name ?? 'Load board seat'} badge={<RequestBadge status={request.status} />}
      meta={[<>Asked <LocalTime iso={request.sentAt ?? request.createdAt} format="date" /> by {request.sentBy ?? request.askedBy}</>, [position(person), person?.mc].filter(Boolean).join(' · ')].filter(Boolean)} />
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px] xl:items-start">
      <div className="min-w-0 space-y-6">
        {person?.status === 'LEFT' && open && <Alert tone="warning" title="They have left"><p>{request.kind === 'END' ? 'End the seat as having left.' : 'They can’t get a seat now. Record that you can’t do it.'}</p></Alert>}
        <Card><CardHeader title={request.kind === 'ADD' ? 'Add this seat' : request.kind === 'MOVE' ? 'Move this seat' : 'End this seat'} />
          <CardBody className="space-y-4">
            <DescriptionList layout="rows" items={[
              ...(request.kind !== 'ADD' ? [{ label: 'Seat now', value: request.seatAccount && request.seatProvider ? `${request.seatAccount} · ${PROVIDER[request.seatProvider]}` : null, emptyLabel: 'Not found' }] : []),
              ...(request.kind !== 'END' ? [{ label: request.kind === 'MOVE' ? 'Move to' : 'Account', value: request.account }, { label: 'Provider', value: request.provider ? PROVIDER[request.provider] : null }, { label: 'MC', value: request.mc ? `${request.mc}${request.accountsOnly ? ' (accounts only)' : ''}` : null, emptyLabel: 'Not recorded' }] : []),
              { label: 'Sign-in email', value: signIn, emptyLabel: 'Not chosen yet' },
              ...(lines.length ? [{ label: 'Seats', value: <span className="grid gap-2">{lines.map((line, index) => <span key={index} className="block"><span className="block">{lines.length > 1 ? `${line.account}${request.account === request.seatAccount ? ` (${PROVIDER[index ? request.provider! : request.seatProvider!]})` : ''}: ` : ''}{line.numbers}</span><span className={line.warn ? 'mt-1 block rounded-md border border-warning-border bg-warning-background px-3 py-2' : 'block text-muted-foreground wrap-anywhere'}>{line.text}</span></span>)}</span> }] : []),
              ...(request.note ? [{ label: 'Note', value: request.note }] : []),
              ...(request.decisionNote ? [{ label: request.status === 'CANT' ? 'Why not' : 'Note', value: request.decisionNote }] : [])]} />
            {open && readOnly ? <p className="text-[13px] text-muted-foreground">Waiting for IT.</p> : open ? <div className="flex flex-wrap gap-2"><Button id="seat-done" disabled={busy || stale} onClick={() => void done()}>{busy ? 'Saving…' : verb}</Button><Button variant="outline" disabled={busy || stale} onClick={() => { setCant(true); setError(''); }}>Can’t do it</Button></div>
              : <p className="text-[13px] text-muted-foreground">{request.status === 'DONE' ? <>{requestTitle(request)}: done{request.doneBy ? ` by ${request.doneBy}` : ''}{request.doneAt ? <> on <LocalTime iso={request.doneAt} format="date" /></> : null}.</> : 'Nothing more to do here.'}</p>}
            <p className="text-[13px] leading-5 text-muted-foreground">{verb} records it on their Load boards card and tells whoever asked. Never store a password.</p>
            <Notice message={cant ? '' : error} error />
            {stale && !cant && reloadButton}
          </CardBody>
        </Card>
      </div>
      <Card><CardHeader title="Who else uses this sign-in" /><CardBody><p className="text-sm">{data.sharedWith.length ? data.sharedWith.join(', ') : 'Nobody else.'}</p></CardBody></Card>
    </div>
    {cant && <Dialog open onClose={() => setCant(false)} busy={busy} title="Can’t do this seat request" description={[person?.name, requestTitle(request)].filter(Boolean).join(' · ')} actions={stale ? reloadButton : <Button type="submit" form="cant-seat">{busy ? 'Saving…' : 'Save'}</Button>}>
      <form id="cant-seat" onSubmit={refuse} className="space-y-4"><Textarea label="Why" name="note" required maxLength={500} rows={3} hint="Whoever asked reads this. Never a password." /><DialogRefusal message={error} reload={stale} /></form>
    </Dialog>}
  </div>;
}
