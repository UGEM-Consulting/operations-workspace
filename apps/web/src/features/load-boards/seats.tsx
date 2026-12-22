'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Ellipsis, Pause, Pencil, Play, Plus, Route, Ban, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { DropdownMenu, type MenuEntry } from '@/components/ui/dropdown-menu';
import { Notice } from '@/components/ui/alert';
import { Input, RadioGroup, Select } from '@/components/ui/field';
import { LocalTime } from '@/components/ui/local-time';
import { Badge } from '@/components/ui/status-badge';
import { Table } from '@/components/ui/table';
import { useToast } from '@/components/ui/toast';
import { errorMessage, mutate } from '@/lib/client-api';
import { seatLine, type SeatPool } from './seat-count';
import { SeatLines } from './seat-lines';
import { accountLabel, DecideDialog, openRequest, RequestBadge, requestNote, RequestSeatDialog, requestTitle, SeatRequestList, type Decision, type SeatRequest } from './requests';

// Load board seats (Design System section 33, Company accounts and load boards, approved 2026-11-13).
export type Provider = 'DAT' | 'TRUCKSTOP';
export const PROVIDER: Record<Provider, string> = { DAT: 'DAT', TRUCKSTOP: 'Truckstop' };
export interface Seat { id: string; accountId: string; account: string; provider: Provider; placeholder: boolean; signInEmail: string; status: 'ACTIVE' | 'SUSPENDED' | 'ENDED';
  startedAt: string; suspendedAt: string | null; endedAt: string | null; endedHow: string | null; version: number; sharedWith: { id: string; name: string }[];
  /** The account's MC (or other company), and whether that MC is kept for accounts only (section 48); an older API sends none. */
  mc?: string | null; accountsOnly?: boolean }
export interface LoadBoardAccount { id: string; name: string; provider: Provider; placeholder: boolean; archived: boolean; mc?: string | null; companyName?: string | null; accountsOnly?: boolean;
  /** Its seats (section 86), for IT and administrators; an older API sends none. */ pool?: SeatPool }
export type SeatAction = 'SUSPEND' | 'RESUME' | 'MOVE' | 'END' | 'EMAIL';
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' });

export function SeatBadge({ status }: { status: Seat['status'] }) {
  return <Badge label={status === 'ACTIVE' ? 'Active' : status === 'SUSPENDED' ? 'Suspended' : 'Ended'} tone={status === 'ACTIVE' ? 'success' : status === 'SUSPENDED' ? 'warning' : 'neutral'} />;
}
/** "Since Feb 1, 2025", "Mar 4, 2024 – Jan 31, 2025" for an ended seat. */
export function SeatDates({ seat }: { seat: Pick<Seat, 'startedAt' | 'endedAt' | 'status'> }) {
  return seat.status === 'ENDED' && seat.endedAt ? <><LocalTime iso={seat.startedAt} format="date" /> – <LocalTime iso={seat.endedAt} format="date" /></> : <LocalTime iso={seat.startedAt} format="date" />;
}
/** What happened to an ended seat, or who else uses the sign-in of an open one. */
export function seatNote(seat: Pick<Seat, 'status' | 'endedHow' | 'placeholder'> & { sharedWith: ({ name: string } | string)[] }, left = false) {
  if (seat.status === 'ENDED') return seat.endedHow === 'MOVED' ? 'Moved to another account' : seat.endedHow === 'LEFT' ? 'Ended when they left' : 'Ended';
  const names = seat.sharedWith.map(item => typeof item === 'string' ? item : item.name);
  return [names.length ? `Also used by ${names.join(', ')}` : '', seat.placeholder ? (left ? 'End it: they have left' : 'Move it to its real account') : ''].filter(Boolean).join('. ');
}
/** The actions a seat offers: change the sign-in, suspend or resume, move, end. Ended seats offer none. */
// Someone who left (section 47) has nothing left to change on a seat still open but ending it.
export function seatMenu(seat: Pick<Seat, 'status'>, open: (action: SeatAction) => void, left = false): MenuEntry[] {
  if (seat.status === 'ENDED') return [];
  if (left) return [{ label: 'End seat', icon: Ban, onSelect: () => open('END') }];
  return [{ label: 'Change sign-in email', icon: Pencil, onSelect: () => open('EMAIL') },
    seat.status === 'ACTIVE' ? { label: 'Suspend', icon: Pause, onSelect: () => open('SUSPEND') } : { label: 'Resume', icon: Play, onSelect: () => open('RESUME') },
    { label: 'Move to another account', icon: Route, onSelect: () => open('MOVE') }, { separator: true }, { label: 'End seat', icon: Ban, onSelect: () => open('END') }];
}

/**
 * Load boards on a dispatcher's page (CompanyAccountsProfileScreen): which DAT and Truckstop accounts they use, with the sign-in
 * and who else shares it. Administrators add and change seats here (CompanyAccountsAdminScreen); everyone else reads.
 */
export function LoadBoardsCard({ memberId, name, seats, accounts, companyEmails, seatEmails, canChange, left = false, requests, canRequest = false, canDecide = false }: { memberId: string; name: string; seats: Seat[]; accounts: LoadBoardAccount[]; seatEmails?: SeatEmail[]; companyEmails: string[]; canChange: boolean; left?: boolean;
  /** Section 48: their seat requests (an older API sends none), and whether this person may ask IT for one (a dispatch manager). */ requests?: SeatRequest[]; canRequest?: boolean;
  /** Whether this person sends a team lead's ask to IT, declines it or cancels a request (dispatch managers and administrators). */ canDecide?: boolean }) {
  const [adding, setAdding] = useState(false), [requesting, setRequesting] = useState(false), [changing, setChanging] = useState<{ seat: Seat; action: SeatAction } | null>(null), [deciding, setDeciding] = useState<Decision | null>(null);
  const emails = seatEmails ?? companyEmails.map(email => ({ email, label: 'Company email' }));
  const ask = canRequest && !left && !!requests;
  if (!seats.length && !requests?.some(openRequest) && (!(canChange || ask) || left)) return null;
  // Open requests sit in the table with the seats (LbSeatsCardScreen): Requested and who asked IT, or a team lead's ask.
  const rows: Row[] = [...seats.map(seat => ({ id: seat.id, seat })), ...(requests ?? []).filter(openRequest).map(request => ({ id: request.id, request }))];
  const decide = canDecide && !left;
  // A team lead's ask is sent or declined from the alert at the top of the page (SeatAskAlerts), so its row has no menu.
  const requestMenu = (request: SeatRequest): MenuEntry[] => [{ label: 'Cancel request', icon: X, onSelect: () => setDeciding({ request, action: 'cancel' }) }];
  return <Card>
    <CardHeader title="Load boards" description="Which DAT and Truckstop accounts they use." actions={canChange && !left ? <Button size="sm" variant="outline" onClick={() => setAdding(true)}><Plus aria-hidden="true" className="size-4" />Add seat</Button>
      : ask && <Button size="sm" variant="outline" onClick={() => setRequesting(true)}><Plus aria-hidden="true" className="size-4" />Request seat</Button>} />
    <Table caption="Load board seats" className="mt-3 border-t border-border" rows={rows} rowKey={row => row.id} columns={[
      // Each seat names the MC its account belongs to (section 48), "accounts only" for an MC kept for accounts.
      { key: 'account', label: 'Account and sign-in', primary: true, cell: row => row.seat ? <span className="block min-w-0"><span className="block">{row.seat.account}{row.seat.placeholder ? null : <span className="text-muted-foreground"> · {[PROVIDER[row.seat.provider], row.seat.mc, row.seat.accountsOnly ? 'accounts only' : null].filter(Boolean).join(' · ')}</span>}</span><span className="block break-all text-[13px] text-muted-foreground">{row.seat.signInEmail}</span></span>
        : <span className="block min-w-0"><span className="block">{requestTitle(row.request)}</span><span className="block break-all text-[13px] text-muted-foreground">{row.request.signInEmail ?? row.request.seatSignIn ?? 'Sign-in chosen when it’s sent to IT'}</span>
          {/* Where the table hides Note (640 to 1024px) the note goes here, and the date too below 768px, where Since is hidden. Phones' cards show both. */}
          <span className="hidden text-[13px] text-muted-foreground sm:block lg:hidden"><span className="md:hidden"><LocalTime iso={row.request.sentAt ?? row.request.createdAt} format="date" /> · </span>{requestNote(row.request)}</span></span> },
      { key: 'status', label: 'Status', cell: row => row.seat ? <SeatBadge status={row.seat.status} /> : <RequestBadge status={row.request.status} /> },
      { key: 'since', label: 'Since', nowrap: true, muted: true, hideBelow: 'md', cell: row => row.seat ? <SeatDates seat={row.seat} /> : <LocalTime iso={row.request.sentAt ?? row.request.createdAt} format="date" /> },
      { key: 'note', label: 'Note', muted: true, hideBelow: 'lg', cell: row => row.seat ? seatNote(row.seat, left) : requestNote(row.request) },
      ...(canChange || decide ? [{ key: 'actions', label: 'Actions', srOnly: true, action: true, align: 'right' as const, cell: (row: Row) => row.seat ? (!canChange || row.seat.status === 'ENDED' ? null
        : <DropdownMenu label={`Seat actions for ${row.seat.account}`} triggerIcon={Ellipsis} triggerVariant="ghost" align="end" items={seatMenu(row.seat, action => setChanging({ seat: row.seat!, action }), left)} />)
        : decide && row.request.status === 'WAITING' ? <DropdownMenu label={`Request actions for ${requestTitle(row.request)}`} triggerIcon={Ellipsis} triggerVariant="ghost" align="end" items={requestMenu(row.request)} /> : null }] : [])]}
      empty={<p className="px-4 py-4 text-sm text-muted-foreground sm:px-5">No load board seats recorded.</p>} />
    {requests && <SeatRequestList requests={requests} />}
    {deciding && <DecideDialog request={deciding.request} action={deciding.action} emails={emails} who={name} onClose={() => setDeciding(null)} />}
    {requesting && <RequestSeatDialog memberId={memberId} who={name} accounts={accounts} emails={emails} heldAccountIds={seats.filter(seat => seat.status !== 'ENDED').map(seat => seat.accountId)} onClose={() => setRequesting(false)} />}
    {adding && <AddSeatDialog people={[{ id: memberId, name, companyEmail: companyEmails[0] ?? null, seatEmails }]} memberId={memberId} accounts={accounts} companyEmails={companyEmails} onClose={() => setAdding(false)} />}
    {changing && <ChangeSeatDialog seat={changing.seat} action={changing.action} left={left} who={name} accounts={accounts} companyEmails={companyEmails} onClose={() => setChanging(null)} />}
  </Card>;
}

/** A row of the seats table: a seat, or an open request for one. */
type Row = { id: string; seat: Seat; request?: undefined } | { id: string; seat?: undefined; request: SeatRequest };

/** An email Add seat offers as the sign-in, with what it is (Company email, Company email at Lakeside Carriers, Personal email). */
export interface SeatEmail { email: string; label: string }
/** seatEmails comes from the API; an older one sends only companyEmail. */
export interface SeatPerson { id: string; name: string; companyEmail: string | null; seatEmails?: SeatEmail[] }
/** Add a seat (LoadBoardSeatAddScreen): the account picked from the list, never typed; the sign-in offers their company, other companies' and personal emails. */
export function AddSeatDialog({ people, memberId: fixed, accountId: fixedAccount, accounts, companyEmails, onClose }: { people: SeatPerson[]; memberId?: string; accountId?: string; accounts: LoadBoardAccount[]; companyEmails?: string[]; onClose: () => void }) {
  const router = useRouter(), toast = useToast();
  const [memberId, setMemberId] = useState(fixed ?? ''), person = people.find(item => item.id === memberId);
  const known = person?.seatEmails ?? [...new Set([...(companyEmails ?? []), ...(person?.companyEmail ? [person.companyEmail] : [])])].map(email => ({ email, label: 'Company email' }));
  const offered = known.map(item => item.email);
  const [pick, setPick] = useState(offered[0] ?? 'other'), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const [accountId, setAccountId] = useState(fixedAccount ?? ''), [otherEmail, setOtherEmail] = useState(''), chosen = accounts.find(account => account.id === accountId);
  const usable = accounts.filter(account => !account.placeholder && !account.archived);
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (busy) return;
    const form = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>;
    setBusy(true); setError('');
    try {
      await mutate('load-board-seats', 'POST', { memberId, accountId: fixedAccount ?? form.accountId, signInEmail: pick === 'other' ? form.otherEmail : pick, startedOn: form.startedOn });
      toast({ title: 'Seat added' }); onClose(); router.refresh();
    } catch (failure) { setError(errorMessage(failure, 'Unable to add the seat. Your entries have been kept.')); }
    finally { setBusy(false); }
  }
  const choices = [...known.map(item => ({ value: item.email, label: item.email, description: item.label })), { value: 'other', label: 'Another email' }];
  return <Dialog open onClose={onClose} busy={busy} title="Add a load board seat" description={`${person?.name ?? 'Choose who uses it'}. Nobody is messaged.`}
    actions={<Button type="submit" form="add-seat" disabled={busy || !memberId}>{busy ? 'Adding…' : 'Add seat'}</Button>}>
    <form id="add-seat" onSubmit={submit} className="space-y-4"><fieldset disabled={busy} className="min-w-0 space-y-4">
      {!fixed && <Select label="Person" name="memberId" required width="full" placeholder="Choose a person" value={memberId} onChange={event => { const next = people.find(item => item.id === event.target.value); setMemberId(event.target.value); setPick(next?.seatEmails?.[0]?.email ?? next?.companyEmail ?? 'other'); }}
        options={people.map(item => ({ value: item.id, label: item.name }))} />}
      {!fixedAccount && <Select label="Load board account" name="accountId" required width="full" placeholder="Choose an account" value={accountId} onChange={event => setAccountId(event.target.value)} options={usable.map(account => ({ value: account.id, label: accountLabel(account) }))} />}
      <RadioGroup name="pick" label="Sign-in email" value={pick} onChange={setPick} options={choices} />
      {pick === 'other' && <Input label="Sign-in email" name="otherEmail" type="email" required maxLength={254} width="full" autoComplete="off" value={otherEmail} onChange={event => setOtherEmail(event.target.value)} />}
      <Input label="Started on" name="startedOn" type="date" required defaultValue={today()} max={today()} min="1980-01-01" width="sm" />
      <div><p className="text-[13px] leading-5 text-muted-foreground">The email only. Never a password, here or in notes. Sharing a sign-in is allowed and shown.</p>
        <SeatLines lines={[chosen && memberId ? seatLine(chosen.name, chosen.pool, 'ADD', pick === 'other' ? otherEmail : pick) : null]} /></div>
      <Notice message={error} error />
    </fieldset></form>
  </Dialog>;
}

const TITLES: Record<SeatAction, string> = { EMAIL: 'Change the sign-in email', SUSPEND: 'Suspend the seat', RESUME: 'Resume the seat', MOVE: 'Move to another account', END: 'End the seat' };
/** Change a seat (LoadBoardSeatChangeScreen): each change keeps the seat's history. */
export function ChangeSeatDialog({ seat, action, who, accounts, companyEmails, onClose, left = false }: { left?: boolean; seat: Pick<Seat, 'id' | 'account' | 'accountId' | 'provider' | 'signInEmail' | 'version' | 'startedAt'>; action: SeatAction; who: string; accounts: LoadBoardAccount[]; companyEmails?: string[]; onClose: () => void }) {
  const router = useRouter(), toast = useToast();
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const targets = accounts.filter(account => !account.placeholder && !account.archived && account.id !== seat.accountId);
  const emails = [...new Set([seat.signInEmail, ...(companyEmails ?? [])])];
  const [targetId, setTargetId] = useState(''), [newEmail, setNewEmail] = useState(seat.signInEmail), target = targets.find(account => account.id === targetId);
  // Section 86: a move ends a seat on one account and adds one on another, each with its own line.
  const lines = action === 'END' || action === 'MOVE' ? [seatLine(seat.account, accounts.find(account => account.id === seat.accountId)?.pool, 'END', seat.signInEmail), action === 'MOVE' && target ? seatLine(target.name, target.pool, 'ADD', newEmail) : null] : [];
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (busy) return;
    const form = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>;
    setBusy(true); setError('');
    try {
      await mutate(`load-board-seats/${seat.id}`, 'POST', { version: seat.version, action, ...(form.on ? { on: form.on } : {}), ...(form.accountId ? { accountId: form.accountId } : {}), ...(form.signInEmail ? { signInEmail: form.signInEmail } : {}) });
      toast({ title: action === 'MOVE' ? 'Seat moved' : action === 'END' ? 'Seat ended' : action === 'SUSPEND' ? 'Seat suspended' : action === 'RESUME' ? 'Seat resumed' : 'Sign-in changed' }); onClose(); router.refresh();
    } catch (failure) { setError(errorMessage(failure, 'Unable to change the seat. Your entries have been kept.')); }
    finally { setBusy(false); }
  }
  const dated = action === 'SUSPEND' || action === 'MOVE' || action === 'END';
  return <Dialog open onClose={onClose} busy={busy} tone={action === 'END' ? 'danger' : undefined} title={`${TITLES[action]}: ${who}’s ${seat.account}`} description={`Sign-in ${seat.signInEmail}.`}
    actions={<Button type="submit" form="change-seat" variant={action === 'END' ? 'destructive' : 'default'} disabled={busy}>{busy ? 'Saving…' : action === 'MOVE' ? 'Move seat' : action === 'END' ? 'End seat' : action === 'SUSPEND' ? 'Suspend' : action === 'RESUME' ? 'Resume' : 'Save sign-in'}</Button>}>
    <form id="change-seat" onSubmit={submit} className="space-y-4"><fieldset disabled={busy} className="min-w-0 space-y-4">
      {action === 'MOVE' && <Select label="New account" name="accountId" required width="full" placeholder="Choose an account" value={targetId} onChange={event => setTargetId(event.target.value)} options={targets.map(account => ({ value: account.id, label: accountLabel(account) }))} />}
      {action === 'MOVE' && <Select label="Sign-in email on the new account" name="signInEmail" width="full" value={newEmail} onChange={event => setNewEmail(event.target.value)} options={emails.map(email => ({ value: email, label: email }))} />}
      {action === 'EMAIL' && <Input label="Sign-in email" name="signInEmail" type="email" required maxLength={254} defaultValue={seat.signInEmail} width="full" autoComplete="off" hint="The email only. Never a password." />}
      {dated && <Input label="From" name="on" type="date" required defaultValue={today()} max={today()} min={seat.startedAt.slice(0, 10)} width="sm" />}
      <div><p className="text-[13px] leading-5 text-muted-foreground">{action === 'SUSPEND' ? 'They can’t use it for now. The seat stays theirs.' : action === 'MOVE' ? 'Ends this seat and opens one on the account you pick.' : action === 'END' ? (left ? 'They have left, so the seat ends as having left. It stays in its history.' : 'They no longer use this account. The seat stays in its history.') : action === 'RESUME' ? 'They can use it again.' : 'Everyone who shares it keeps their own seat.'}</p>
        <SeatLines lines={lines} /></div>
      <Notice message={error} error />
    </fieldset></form>
  </Dialog>;
}
