'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Alert, Notice } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Input, RadioGroup, Select, Textarea } from '@/components/ui/field';
import { LocalTime } from '@/components/ui/local-time';
import { Badge } from '@/components/ui/status-badge';
import { useToast } from '@/components/ui/toast';
import { errorMessage, mutate } from '@/lib/client-api';
import { PROVIDER, type LoadBoardAccount, type Provider, type SeatEmail } from './seats';

/**
 * Load board seat requests (Design System section 48: LbSeatsCardScreen, LbRequestSeatScreen, LbLeadAskScreen,
 * LbManagerDecideScreen; approved 2026-11-30). A dispatch manager asks IT for a seat; a team lead asks their dispatch manager,
 * who sends it to IT with the sign-in or declines with a note. IT records it done or that it can't be done.
 */
export interface SeatRequest {
  id: string; memberId: string; kind: 'ADD' | 'MOVE' | 'END'; source: 'MANAGER' | 'LEAD' | 'MOVE' | 'REHIRE'; status: 'ASKED' | 'WAITING' | 'DONE' | 'DECLINED' | 'CANT' | 'CANCELLED';
  signInEmail: string | null; note: string | null; decisionNote: string | null; version: number; createdAt: string; sentAt: string | null; doneAt: string | null;
  accountId: string | null; account: string | null; provider: Provider | null; mc: string | null; accountsOnly: boolean;
  seatId: string | null; seatAccount: string | null; seatProvider: Provider | null; seatSignIn: string | null; askedByRole: string; askedBy: string; sentBy: string | null; doneBy: string | null;
}
/** "Lakeside DAT · DAT · Lakeside Carriers", with "accounts only" for an MC kept for accounts. */
export const accountLabel = (account: { name: string; provider: Provider; mc?: string | null; companyName?: string | null; accountsOnly?: boolean }) =>
  [account.name, PROVIDER[account.provider], account.mc ?? account.companyName ?? null, account.accountsOnly ? 'accounts only' : null].filter(Boolean).join(' · ');
/** What a request is about, in a line. */
export function requestTitle(request: SeatRequest) {
  const target = request.account && request.provider ? accountLabel({ name: request.account, provider: request.provider, mc: request.mc, accountsOnly: request.accountsOnly }) : '';
  const seat = request.seatAccount && request.seatProvider ? `${request.seatAccount} · ${PROVIDER[request.seatProvider]}` : 'a seat';
  return request.kind === 'ADD' ? target : request.kind === 'MOVE' ? `Move ${seat} to ${target}` : `End ${seat}`;
}
const STATUS: Record<SeatRequest['status'], { label: string; tone: 'info' | 'warning' | 'success' | 'neutral' | 'danger' }> = {
  ASKED: { label: 'Asked', tone: 'warning' }, WAITING: { label: 'Requested', tone: 'info' }, DONE: { label: 'Done', tone: 'success' },
  DECLINED: { label: 'Declined', tone: 'neutral' }, CANT: { label: 'IT couldn’t', tone: 'danger' }, CANCELLED: { label: 'Cancelled', tone: 'neutral' } };
export function RequestBadge({ status }: { status: SeatRequest['status'] }) { const item = STATUS[status] ?? { label: status, tone: 'neutral' as const }; return <Badge label={item.label} tone={item.tone} />; }

/** An open request: a team lead's ask waiting for a manager, or one waiting for IT. */
export const openRequest = (request: SeatRequest) => request.status === 'ASKED' || request.status === 'WAITING';
/** Who asked, in a line: "Avery Quinn asked IT", or a team lead's ask with its reason. */
export function requestNote(request: SeatRequest) {
  return request.status === 'ASKED' ? `${request.askedBy} asks${request.note ? `: “${request.note}”` : ''}` : `${request.sentBy ?? request.askedBy} asked IT${request.note ? ` · ${request.note}` : ''}`;
}
export type Decision = { request: SeatRequest; action: 'send' | 'decline' | 'cancel' };

/**
 * A team lead's ask, at the top of the person's page (LbManagerDecideScreen): who asks, for which account and why, with Send to IT
 * (which picks the sign-in) and Decline (a note the lead reads).
 */
export function SeatAskAlerts({ requests, emails, who }: { requests: SeatRequest[]; emails: SeatEmail[]; who: string }) {
  const [deciding, setDeciding] = useState<Decision | null>(null);
  const asks = requests.filter(request => request.status === 'ASKED');
  if (!asks.length) return null;
  return <>{asks.map(request => <Alert key={request.id} tone="warning" title={`${request.askedBy} asks for a load board seat`}
    action={<div className="flex flex-wrap gap-2"><Button size="sm" onClick={() => setDeciding({ request, action: 'send' })}>Send to IT</Button><Button size="sm" variant="outline" onClick={() => setDeciding({ request, action: 'decline' })}>Decline</Button></div>}>
    <p>{request.account}{request.provider ? ` (${[PROVIDER[request.provider], request.mc].filter(Boolean).join(', ')})` : ''}, asked <LocalTime iso={request.createdAt} format="date" />{request.note ? `: “${request.note}”` : '.'} Send to IT picks the sign-in email; Decline needs a note {request.askedBy.split(' ')[0]} sees.</p>
  </Alert>)}
    {deciding && <DecideDialog request={deciding.request} action={deciding.action} emails={emails} who={who} onClose={() => setDeciding(null)} />}</>;
}

/** Declines and "IT couldn't" from the last two weeks, under someone's seats, so the answer is seen. Open requests are rows in the table. */
export function SeatRequestList({ requests }: { requests: SeatRequest[] }) {
  const shown = requests.filter(request => request.status === 'DECLINED' || request.status === 'CANT');
  if (!shown.length) return null;
  return <div className="border-t border-border px-4 py-3 sm:px-5">
    <h3 className="mb-2 text-[13px] font-medium text-muted-foreground">Recent requests</h3>
    <ul className="space-y-3">{shown.map(request => <li key={request.id} className="grid gap-1">
      <div className="flex flex-wrap items-center gap-2 text-sm"><span className="font-medium">{requestTitle(request)}</span><RequestBadge status={request.status} /></div>
      <p className="text-[13px] leading-5 text-muted-foreground">
        {request.status === 'DECLINED' ? (request.doneBy ? `${request.doneBy} declined it` : 'Declined') : `${request.doneBy ?? 'IT'} couldn’t do it`}{request.decisionNote ? `: “${request.decisionNote}”` : ''}
      </p>
    </li>)}</ul>
  </div>;
}

/** Request seat (LbRequestSeatScreen): the account from the list with its MC, the sign-in from what they have, and a note. */
export function RequestSeatDialog({ memberId, who, accounts, emails, heldAccountIds, onClose }: { memberId: string; who: string; accounts: LoadBoardAccount[]; emails: SeatEmail[]; heldAccountIds: string[]; onClose: () => void }) {
  const router = useRouter(), toast = useToast();
  const [pick, setPick] = useState(emails[0]?.email ?? 'other'), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const usable = accounts.filter(account => !account.placeholder && !account.archived);
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (busy) return;
    const form = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>;
    setBusy(true); setError('');
    try {
      await mutate('load-board-requests', 'POST', { memberId, accountId: form.accountId, signInEmail: pick === 'other' ? form.otherEmail : pick, ...(form.note?.trim() ? { note: form.note.trim() } : {}) });
      toast({ title: 'Sent to IT', description: 'You get a notice when the seat is added.' }); onClose(); router.refresh();
    } catch (failure) { setError(errorMessage(failure, 'Unable to send the request. Your entries have been kept.')); }
    finally { setBusy(false); }
  }
  return <Dialog open onClose={onClose} busy={busy} title={`Request a load board seat for ${who}`} description="IT gets a Telegram alert and a task. You get a notice when the seat is added."
    actions={<Button type="submit" form="request-seat" disabled={busy}>{busy ? 'Sending…' : 'Send to IT'}</Button>}>
    <form id="request-seat" onSubmit={submit} className="space-y-4"><fieldset disabled={busy} className="min-w-0 space-y-4">
      <Select label="Account" name="accountId" required width="full" placeholder="Choose an account" hint="Each account says which MC it belongs to. Archived accounts aren’t offered."
        options={usable.map(account => ({ value: account.id, label: `${accountLabel(account)}${heldAccountIds.includes(account.id) ? ' (they have one)' : ''}` }))} />
      <RadioGroup name="pick" label="Sign-in email" value={pick} onChange={setPick} options={[...emails.map(item => ({ value: item.email, label: item.email, description: item.label })), { value: 'other', label: 'Another email' }]} />
      {pick === 'other' && <Input label="Sign-in email" name="otherEmail" type="email" required maxLength={254} width="full" autoComplete="off" />}
      <Textarea label="Note for IT" name="note" optional rows={2} maxLength={500} hint="Such as when they need it. Never a password." />
      <Notice message={error} error />
    </fieldset></form>
  </Dialog>;
}

/** Send to IT (choosing the sign-in), Decline (with a note the team lead reads), or Cancel a request still waiting. */
export function DecideDialog({ request, action, emails, who, onClose }: { request: SeatRequest; action: 'send' | 'decline' | 'cancel'; emails: SeatEmail[]; who: string; onClose: () => void }) {
  const router = useRouter(), toast = useToast();
  const [pick, setPick] = useState(emails[0]?.email ?? 'other'), [busy, setBusy] = useState(false), [error, setError] = useState('');
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (busy) return;
    const form = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>;
    setBusy(true); setError('');
    try {
      await mutate(`load-board-requests/${request.id}/${action}`, 'POST', { version: request.version, ...(action === 'send' ? { signInEmail: pick === 'other' ? form.otherEmail : pick } : action === 'decline' ? { note: form.note } : {}) });
      toast({ title: action === 'send' ? 'Sent to IT' : action === 'decline' ? 'Request declined' : 'Request cancelled' }); onClose(); router.refresh();
    } catch (failure) { setError(errorMessage(failure, 'Unable to save. Your entries have been kept.')); }
    finally { setBusy(false); }
  }
  const title = action === 'send' ? `Send ${who}’s seat request to IT` : action === 'decline' ? 'Decline the seat request' : 'Cancel the seat request?';
  return <Dialog open onClose={onClose} busy={busy} tone={action === 'decline' ? 'danger' : undefined} title={title} description={requestTitle(request)}
    actions={<Button type="submit" form="decide-seat" variant={action === 'send' ? 'default' : 'destructive'} disabled={busy}>{busy ? 'Saving…' : action === 'send' ? 'Send to IT' : action === 'decline' ? 'Decline' : 'Cancel request'}</Button>}>
    <form id="decide-seat" onSubmit={submit} className="space-y-4"><fieldset disabled={busy} className="min-w-0 space-y-4">
      {action === 'send' && <><RadioGroup name="pick" label="Sign-in email" value={pick} onChange={setPick} options={[...emails.map(item => ({ value: item.email, label: item.email, description: item.label })), { value: 'other', label: 'Another email' }]} />
        {pick === 'other' && <Input label="Sign-in email" name="otherEmail" type="email" required maxLength={254} width="full" autoComplete="off" />}</>}
      {action === 'decline' && <Textarea label="Why" name="note" required rows={2} maxLength={500} hint={`${request.askedBy} reads this. Never a password.`} />}
      {action === 'cancel' && <p className="text-sm">IT stops waiting on it. You can ask again later.</p>}
      <Notice message={error} error />
    </fieldset></form>
  </Dialog>;
}
