'use client';
import { useRouter } from 'next/navigation';
import { phoneLabel } from '@/lib/phone';
import { useState } from 'react';
import { Ellipsis, Pencil, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { DescriptionList } from '@/components/ui/description-list';
import { DropdownMenu, type MenuEntry } from '@/components/ui/dropdown-menu';
import { Alert, Notice } from '@/components/ui/alert';
import { Checkbox, Input, RadioGroup, Select, Textarea } from '@/components/ui/field';
import { LocalTime } from '@/components/ui/local-time';
import { Badge } from '@/components/ui/status-badge';
import { useToast } from '@/components/ui/toast';
import { ApiError, errorMessage, mutate } from '@/lib/client-api';
import { EmailAfterFields } from '@/features/it/email-choice';
import type { EmailChoice } from '@/features/it/email-words';
import { possessive } from '@/features/google/types';

// Accounts at other companies (Design System section 33, Company accounts and load boards, approved 2026-11-13).
export type AccountStatus = 'ACTIVE' | 'KEPT_FOR_LOAD_BOARDS' | 'CLOSED';
export interface CompanyAccount { id: string; mcId: string | null; mc: string | null; mcArchived: boolean; companyName: string | null; nameUsed: string | null; companyEmail: string | null;
  ringCentralNumber: string | null; ringCentralExtension: string | null; status: AccountStatus; closedAt: string | null; sourceName: string | null; version: number; keptFor: string[];
  /** Staff's note (section 36), with who wrote it and when; an older API sends none. */ note?: string | null; noteBy?: string | null; noteAt?: string | null;
  /** What they were there (section 40), when known. */ position?: AccountPosition | null;
  /** Section 88: who here an email IT kept open is kept for, with their seats that sign in with it; an older API (and View only) sends none. */ keptBy?: { id: string; name: string; seats: string[] }[] }
/** "Northwind Truckstop (Jordan Vale’s seat)": whose seat it is, when IT kept the email open for them. */
const seatWords = (account: CompanyAccount) => account.keptFor.map(seat => { const whose = (account.keptBy ?? []).filter(keeper => keeper.seats.includes(seat)); return whose.length ? `${seat} (${whose.map(keeper => possessive(keeper.name)).join(' and ')} seat)` : seat; }).join(' and ');
/** Kept for someone who shares it without a seat. */
const keptNames = (account: CompanyAccount) => (account.keptBy ?? []).filter(keeper => !keeper.seats.length).map(keeper => keeper.name).join(' and ')
export type AccountPosition = 'DISPATCHER' | 'SUPPORT' | 'UPDATER';
const POSITIONS: Record<AccountPosition, string> = { DISPATCHER: 'Dispatcher', SUPPORT: 'Support', UPDATER: 'Updater' };
// The position held there, then the name used: "Updater · as Ryan Sands" (CompanyAccountPositionCardScreen).
const heldAs = (account: Pick<CompanyAccount, 'position' | 'nameUsed'>) => [account.position ? POSITIONS[account.position] : null, account.nameUsed ? `${account.position ? 'as' : 'As'} ${account.nameUsed}` : null].filter(Boolean).join(' · ');
const STATUS: Record<AccountStatus, { label: string; tone: 'success' | 'warning' | 'neutral' }> = { ACTIVE: { label: 'Active', tone: 'success' }, KEPT_FOR_LOAD_BOARDS: { label: 'Kept for load boards', tone: 'warning' }, CLOSED: { label: 'Closed', tone: 'neutral' } };
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
export const companyOf = (account: Pick<CompanyAccount, 'mc' | 'mcArchived' | 'companyName'>) => account.mc ? `${account.mc}${account.mcArchived ? ' (archived)' : ''}` : account.companyName ?? '';

/**
 * Company accounts on a dispatcher's page (CompanyAccountsProfileScreen): one per company they work for or worked for,
 * besides their main accounts. An email kept open for a load board says which seat keeps it. Administrators add and change
 * them here (CompanyAccountsAdminScreen); everyone else reads.
 */
export function CompanyAccountsCard({ memberId, firstName, accounts, mcs, canChange, canAsk = false, closingIds = [] }: { memberId: string; firstName: string; accounts: CompanyAccount[]; mcs: { id: string; name: string; archived?: boolean }[]; canChange: boolean;
  /** Dispatch managers and administrators ask IT to close one; closingIds are the accounts IT is closing now. */ canAsk?: boolean; closingIds?: string[] }) {
  const [editing, setEditing] = useState<CompanyAccount | 'new' | null>(null), [closing, setClosing] = useState<CompanyAccount | null>(null), [asking, setAsking] = useState<CompanyAccount | null>(null);
  const [opening, setOpening] = useState<{ account: CompanyAccount; why: string } | null>(null);
  const router = useRouter(), toast = useToast(), [busy, setBusy] = useState(false);
  if (!accounts.length && !canChange) return null;
  const askable = (account: CompanyAccount) => canAsk && account.status !== 'CLOSED' && !closingIds.includes(account.id);
  async function setStatus(account: CompanyAccount, status: AccountStatus) {
    if (busy) return; setBusy(true);
    try { await mutate(`company-accounts/${account.id}`, 'PATCH', { version: account.version, status }); toast({ title: 'Account updated' }); router.refresh(); }
    catch (failure) {
      // Someone who left had its email or number before (section 44): opening it again asks for IT's confirmation, as adding one does.
      if (failure instanceof ApiError && failure.reason?.code === 'PREVIOUS_OWNER') setOpening({ account, why: failure.message });
      else toast({ tone: 'danger', title: 'Not changed', description: errorMessage(failure, 'Reload the page and try again.') });
    }
    finally { setBusy(false); }
  }
  const menu = (account: CompanyAccount): MenuEntry[] => [{ label: 'Edit', icon: Pencil, onSelect: () => setEditing(account) },
    ...(account.status === 'ACTIVE' ? [{ label: 'Kept for load boards', onSelect: () => void setStatus(account, 'KEPT_FOR_LOAD_BOARDS') }] : [{ label: account.status === 'CLOSED' ? 'Open again' : 'Active', onSelect: () => void setStatus(account, 'ACTIVE') }]),
    ...(account.status === 'CLOSED' ? [] : [{ separator: true as const }, { label: 'Record as closed', onSelect: () => setClosing(account) }])];
  // A manager can't change accounts, but can ask IT to close one.
  const askMenu = (account: CompanyAccount): MenuEntry[] => askable(account) ? [{ label: account.keptFor.length ? 'Ask IT to close it (a seat still uses it)' : 'Ask IT to close it', disabled: account.keptFor.length > 0, onSelect: () => setAsking(account) }] : [];
  return <Card>
    <CardHeader title="Company accounts" description="Accounts at other companies they work for or worked for." actions={canChange && <Button size="sm" variant="ghost" onClick={() => setEditing('new')}><Plus aria-hidden="true" className="size-4" />Add account</Button>} />
    <CardBody>{accounts.length ? <ul className="divide-y divide-border">{accounts.map(account => <li key={account.id} className="grid gap-1 py-3 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-center justify-between gap-2"><span className="font-medium">{companyOf(account)}</span>
        <span className="flex items-center gap-1">{closingIds.includes(account.id) ? <Badge label="IT is closing it" tone="info" /> : <Badge label={STATUS[account.status].label} tone={STATUS[account.status].tone} />}{(canChange || askable(account)) && <DropdownMenu label={`Actions for the account at ${companyOf(account)}`} triggerIcon={Ellipsis} triggerVariant="ghost" align="end" items={[...askMenu(account), ...(canChange ? [...(askable(account) ? [{ separator: true as const }] : []), ...menu(account)] : [])]} />}</span></div>
      {heldAs(account) && <p className="text-[13px] text-muted-foreground">{heldAs(account)}</p>}
      {/* The note, with who wrote it and when (CompanyAccountNoteCardScreen). */}
      {account.note && <p className="mt-0.5 rounded-r-md border-l-[3px] border-border-strong bg-muted px-2.5 py-1.5 text-[13px] leading-5 whitespace-pre-line">{account.note}
        <span className="block text-xs leading-4 text-muted-foreground">Note{account.noteBy ? ` by ${account.noteBy}` : ''}{account.noteAt && <> · <LocalTime iso={account.noteAt} format="date" /></>}</span></p>}
      <DescriptionList layout="rows" stacked items={[...(account.companyEmail ? [{ label: 'Company email', value: account.companyEmail }] : []), ...(account.ringCentralNumber ? [{ label: 'RingCentral number', value: phoneLabel(account.ringCentralNumber), mono: true }] : []),
        ...(account.ringCentralExtension ? [{ label: 'Extension', value: account.ringCentralExtension, mono: true }] : []), ...(account.closedAt ? [{ label: 'Closed', value: <LocalTime iso={account.closedAt} format="date" /> }] : [])]} />
      {account.status !== 'CLOSED' && account.keptFor.length > 0 && <p className="text-[13px] leading-5 text-muted-foreground">Signs in to {seatWords(account)}.{account.status === 'KEPT_FOR_LOAD_BOARDS' ? ' Close it once no seat uses it.' : ''}</p>}
      {account.status !== 'CLOSED' && keptNames(account) && <p className="text-sm leading-5 text-muted-foreground">Kept for {keptNames(account)}.</p>}
      {account.status === 'KEPT_FOR_LOAD_BOARDS' && !account.keptFor.length && !keptNames(account) && <p className="text-sm leading-5 text-muted-foreground">No load board seat uses it now, so it can be closed.</p>}
    </li>)}</ul> : <p className="text-sm text-muted-foreground">None recorded.</p>}</CardBody>
    {editing && <AccountDialog memberId={memberId} firstName={firstName} account={editing === 'new' ? null : editing} mcs={mcs} onClose={() => setEditing(null)} />}
    {closing && <ClosedDialog account={closing} onClose={() => setClosing(null)} />}
    {opening && <OpenAgainDialog account={opening.account} why={opening.why} firstName={firstName} onClose={() => setOpening(null)} />}
    {asking && <AskToCloseDialog account={asking} onClose={() => setAsking(null)} />}
  </Card>;
}

/** The tick, worded as the API's refusal names it. */
const confirmedLabel = (firstName: string) => `IT confirmed it’s ${firstName}’s now`;

function AccountDialog({ memberId, firstName, account, mcs, onClose }: { memberId: string; firstName: string; account: CompanyAccount | null; mcs: { id: string; name: string; archived?: boolean }[]; onClose: () => void }) {
  const router = useRouter(), toast = useToast();
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [company, setCompany] = useState(account?.mcId ?? (account?.companyName ? 'OTHER' : ''));
  const [state, setState] = useState<'ACTIVE' | 'CLOSED'>('ACTIVE'), [position, setPosition] = useState<string>(account?.position ?? '');
  const closed = account?.status === 'CLOSED';
  // Section 44: an email or number that was someone's who left asks for IT's confirmation; changing either asks again.
  const [formerAsked, setFormerAsked] = useState(false), [formerOk, setFormerOk] = useState(false);
  const typedAgain = () => { setFormerAsked(false); setFormerOk(false); };
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (busy) return;
    const form = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>;
    // The note goes only when it changed, so an older API (which refuses the field) still takes every other edit.
    const note = (form.note ?? '').trim();
    // A closed account is kept as history: only its note and the position held there change. The position goes only when
    // it changed (section 40), as the note does, so an older API takes every other edit.
    const fields = { ...(closed ? {} : { nameUsed: form.nameUsed ?? '', companyEmail: form.companyEmail ?? '', ringCentralNumber: form.ringCentralNumber ?? '', ringCentralExtension: form.ringCentralExtension ?? '' }),
      ...(position !== (account?.position ?? '') ? { position } : {}), ...(note !== (account?.note ?? '') ? { note } : {}) };
    setBusy(true); setError('');
    try {
      const confirmed = formerAsked && formerOk ? { previousOwnerConfirmed: true } : {};
      await (account ? mutate(`company-accounts/${account.id}`, 'PATCH', { version: account.version, ...fields, ...confirmed })
        : mutate('company-accounts', 'POST', { memberId, ...confirmed, ...(company === 'OTHER' ? { companyName: form.companyName } : { mcId: company }), ...Object.fromEntries(Object.entries(fields).filter(([, value]) => value)),
          ...(state === 'CLOSED' ? { status: 'CLOSED', closedOn: form.closedOn } : {}) }));
      toast({ title: account ? 'Account updated' : 'Account added' }); onClose(); router.refresh();
    } catch (failure) {
      if (failure instanceof ApiError && failure.reason?.code === 'PREVIOUS_OWNER') setFormerAsked(true);
      setError(errorMessage(failure, 'Unable to save. Your entries have been kept.'));
    }
    finally { setBusy(false); }
  }
  return <Dialog open onClose={onClose} busy={busy} title={closed ? `The closed account at ${companyOf(account)}` : account ? `Edit the account at ${companyOf(account)}` : 'Add an account at another company'} description="Never a password. Nobody is messaged."
    actions={<Button type="submit" form="company-account" disabled={busy}>{busy ? 'Saving…' : account ? 'Save changes' : 'Add account'}</Button>}>
    <form id="company-account" onSubmit={submit} className="space-y-4"><fieldset disabled={busy} className="min-w-0 space-y-4">
      {!account && <Select label="Company" required width="full" placeholder="Choose a company" value={company} onChange={event => setCompany(event.target.value)}
        options={[...mcs.map(mc => ({ value: mc.id, label: mc.archived ? `${mc.name} (archived)` : mc.name })), { value: 'OTHER', label: 'Another company' }]} />}
      {company === 'OTHER' && !account && <Input label="Company name" name="companyName" required maxLength={100} width="full" />}
      {closed && <p className="text-sm text-muted-foreground">This account is closed and kept as history. Only its note and the position held there can change.</p>}
      <RadioGroup name="position" label="Position there" hint="What they were at this company." value={position} onChange={setPosition}
        options={[{ value: 'DISPATCHER', label: 'Dispatcher' }, { value: 'SUPPORT', label: 'Support' }, { value: 'UPDATER', label: 'Updater' }, { value: '', label: 'Not known' }]} />
      {!closed && <><Input label="Name used there" name="nameUsed" optional maxLength={100} defaultValue={account?.nameUsed ?? ''} width="full" hint="The American name they use or used at this company. Latin letters." />
      <div className="grid gap-4 sm:grid-cols-2">
        <Input label="Company email" name="companyEmail" optional type="email" maxLength={254} defaultValue={account?.companyEmail ?? ''} width="full" onChange={typedAgain} />
        <Input label="RingCentral number" name="ringCentralNumber" optional type="tel" maxLength={40} defaultValue={account?.ringCentralNumber ?? ''} width="full" onChange={typedAgain} />
      </div>
      <Input label="Extension" name="ringCentralExtension" optional inputMode="numeric" maxLength={6} defaultValue={account?.ringCentralExtension ?? ''} width="sm" /></>}
      {!account && <RadioGroup name="state" label="Is it still open?" value={state} onChange={value => setState(value as 'ACTIVE' | 'CLOSED')} options={[{ value: 'ACTIVE', label: 'Yes, it’s open' }, { value: 'CLOSED', label: 'No, it’s closed', description: 'Recorded for history.' }]} />}
      {!account && state === 'CLOSED' && <Input label="Closed on" name="closedOn" type="date" required max={today()} min="1980-01-01" width="sm" />}
      <Textarea label="Note" name="note" optional rows={3} maxLength={500} defaultValue={account?.note ?? ''} hint="What staff should know about this account. Never passwords. Up to 500 characters." />
      {formerAsked && <Checkbox name="formerOk" checked={formerOk} onChange={event => setFormerOk(event.target.checked)} label={confirmedLabel(firstName)} description="Recorded on their history." />}
      <Notice message={error} error />
    </fieldset></form>
  </Dialog>;
}

/** Ask IT to close an account (CloseCompanyAccountScreen): IT gets a one-account checklist; whoever asks gets a notice when it's done. */
function AskToCloseDialog({ account, onClose }: { account: CompanyAccount; onClose: () => void }) {
  const router = useRouter(), toast = useToast();
  // Section 40: Archive to start, and nothing forwarded unless they tick it, as before.
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [emailChoice, setEmailChoice] = useState<EmailChoice>({ action: 'ARCHIVE', forward: false });
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (busy) return;
    const note = String(new FormData(event.currentTarget).get('note') ?? '').trim();
    setBusy(true); setError('');
    try { await mutate(`company-accounts/${account.id}/close`, 'POST', { version: account.version, emailAfter: account.companyEmail && emailChoice.forward ? 'FORWARD' : 'SUSPEND', ...(account.companyEmail ? { emailAction: emailChoice.action } : {}), ...(note ? { note } : {}) }); toast({ title: 'Sent to IT', description: 'You get a notice when it’s done.' }); onClose(); router.refresh(); }
    catch (failure) { setError(errorMessage(failure, 'Unable to send. Your entries have been kept.')); }
    finally { setBusy(false); }
  }
  return <Dialog open onClose={onClose} busy={busy} tone="danger" title={`Close the account at ${companyOf(account)}`} description={account.companyEmail ? `${account.companyEmail}. IT gets a task to close it.` : 'IT gets a task to close it.'}
    actions={<Button type="submit" form="ask-close" variant="destructive" disabled={busy}>{busy ? 'Sending…' : 'Ask IT to close it'}</Button>}>
    <form id="ask-close" onSubmit={submit} className="space-y-4"><fieldset disabled={busy} className="min-w-0 space-y-4">
      <DescriptionList layout="rows" items={[...(account.companyEmail ? [{ label: 'Company email', value: account.companyEmail }] : []), ...(account.ringCentralNumber ? [{ label: 'RingCentral number', value: phoneLabel(account.ringCentralNumber), mono: true }] : []), { label: 'Load board seats using it', value: 'None active' }]} />
      {account.companyEmail && <EmailAfterFields email={account.companyEmail} label="The email" value={emailChoice} onChange={setEmailChoice} />}
      <Textarea label="Note for IT" name="note" optional rows={2} maxLength={500} hint="Never passwords." />
      <Notice message={error} error />
    </fieldset></form>
  </Dialog>;
}
/** Open again, when the account's email or number was someone's who left: IT confirms it first. */
function OpenAgainDialog({ account, why, firstName, onClose }: { account: CompanyAccount; why: string; firstName: string; onClose: () => void }) {
  const router = useRouter(), toast = useToast();
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [confirmed, setConfirmed] = useState(false);
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (busy) return;
    setBusy(true); setError('');
    try { await mutate(`company-accounts/${account.id}`, 'PATCH', { version: account.version, status: 'ACTIVE', previousOwnerConfirmed: true }); toast({ title: 'Account opened again' }); onClose(); router.refresh(); }
    catch (failure) { setError(errorMessage(failure, 'Unable to save. Reload the page and try again.')); }
    finally { setBusy(false); }
  }
  return <Dialog open onClose={onClose} busy={busy} title={`Open the account at ${companyOf(account)} again`} description="This changes the record only, not the account itself."
    actions={<Button type="submit" form="account-open-again" disabled={busy || !confirmed}>{busy ? 'Saving…' : 'Open again'}</Button>}>
    <form id="account-open-again" onSubmit={submit} className="space-y-4"><fieldset disabled={busy} className="min-w-0 space-y-4">
      <Alert tone="warning" title="It had another owner"><p>{why}</p></Alert>
      <Checkbox name="formerOk" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} label={confirmedLabel(firstName)} description="Recorded on their history." />
      <Notice message={error} error />
    </fieldset></form>
  </Dialog>;
}
/** Records that an account is already closed. Asking IT to close one is its own request. */
function ClosedDialog({ account, onClose }: { account: CompanyAccount; onClose: () => void }) {
  const router = useRouter(), toast = useToast();
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (busy) return;
    const closedOn = String(new FormData(event.currentTarget).get('closedOn') ?? '');
    setBusy(true); setError('');
    try { await mutate(`company-accounts/${account.id}`, 'PATCH', { version: account.version, status: 'CLOSED', closedOn }); toast({ title: 'Recorded as closed' }); onClose(); router.refresh(); }
    catch (failure) { setError(errorMessage(failure, 'Unable to save. Your entries have been kept.')); }
    finally { setBusy(false); }
  }
  return <Dialog open onClose={onClose} busy={busy} title={`Record the account at ${companyOf(account)} as closed`} description="For an account that’s already closed. The row stays as history."
    actions={<Button type="submit" form="account-closed" disabled={busy}>{busy ? 'Saving…' : 'Record as closed'}</Button>}>
    <form id="account-closed" onSubmit={submit} className="space-y-4"><fieldset disabled={busy} className="min-w-0 space-y-4">
      <Input label="Closed on" name="closedOn" type="date" required defaultValue={today()} max={today()} min="1980-01-01" width="sm" />
      {account.keptFor.length > 0 && <Notice message={`It still signs in to ${account.keptFor.join(' and ')}. Move or end that seat first if they still need it.`} />}
      <Notice message={error} error />
    </fieldset></form>
  </Dialog>;
}

/**
 * In the move dialog (KeptForLoadBoardsMoveScreen): whether their company accounts change. Keeping them is the default, since
 * MCs often share one company's email and phone. New ones go to IT, which closes the old ones except an email a load board
 * seat still uses.
 */
export function MoveAccounts({ value, onChange, toMc, fromMc, email, number, keptFor }: { value: 'KEEP' | 'NEW'; onChange: (value: 'KEEP' | 'NEW') => void; toMc: string; fromMc: string | null; email: string | null; number: string | null; keptFor: string[] }) {
  const [closeAnyway, setCloseAnyway] = useState(false), [emailChoice, setEmailChoice] = useState<EmailChoice>({ action: 'ARCHIVE', forward: false });
  const keep = !!email && keptFor.length > 0 && !closeAnyway, at = fromMc ? ` at ${fromMc}` : '';
  return <div className="space-y-4">
    <RadioGroup name="accounts" label="Their company accounts" value={value} onChange={choice => onChange(choice as 'KEEP' | 'NEW')} options={[
      { value: 'KEEP', label: 'Keep the same accounts', description: 'Their email and number stay as they are. IT isn’t asked to do anything.' },
      { value: 'NEW', label: `Ask IT for accounts at ${toMc}`, description: 'For a move to a company with its own email and phone.' }]} />
    {value === 'NEW' && <Card><CardHeader title="What IT is asked to do" description="A checklist goes to IT. You get a notice when it’s done." />
      <CardBody><DescriptionList layout="rows" items={[{ label: `New at ${toMc}`, value: 'Company email and RingCentral number' },
        ...(number || (email && !keep) ? [{ label: `Close${at}`, value: [number && `RingCentral number ${number}`, email && !keep && email].filter(Boolean).join(', ') }] : []),
        ...(keep ? [{ label: `Keep${at}`, value: <div><div>{email}</div><div className="text-[13px] text-muted-foreground">Signs in to {keptFor.join(' and ')}. Kept for load boards until that seat ends.</div></div> }] : [])]} /></CardBody></Card>}
    {value === 'NEW' && email && keptFor.length > 0 && <Checkbox name="closeKept" label={`Close ${email} anyway`} checked={closeAnyway} onChange={event => setCloseAnyway(event.target.checked)}
      description={`Their ${keptFor.join(' and ')} seat would stop working. Move the seat first if they still need it.`} />}
    {/* What happens to the old email IT closes (section 40), as when someone leaves. */}
    {value === 'NEW' && email && !keep && <EmailAfterFields email={email} label={`${email} once IT closes it`} value={emailChoice} onChange={setEmailChoice} forwarding={false} />}
  </div>;
}

