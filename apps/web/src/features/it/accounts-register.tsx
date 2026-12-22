'use client';
import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Alert, Notice } from '@/components/ui/alert';
import { Search } from 'lucide-react';
import { Input, inputClass } from '@/components/ui/field';
import { cn } from '@/lib/utils';
import { Table } from '@/components/ui/table';
import { Tabs } from '@/components/ui/tabs';
import { Badge } from '@/components/ui/status-badge';
import { useToast } from '@/components/ui/toast';
import { mutate } from '@/lib/client-api';
import { phoneLabel } from '@/lib/phone';
import type { AccountsRegister } from '@/lib/api-schemas';
import { seatState, seatWords } from '@/features/load-boards/seat-count';
import { csvCell } from '@/features/dispatch/existing-csv';

type Account = AccountsRegister['accounts'][number];
type Board = AccountsRegister['boards'][number];
const STATE: Record<string, { label: string; tone: 'success' | 'danger' | 'warning' | 'neutral' | 'info' }> = {
  IN_USE: { label: 'In use', tone: 'success' }, LEFT_OPEN: { label: 'Still open for someone who left', tone: 'danger' }, NO_OWNER: { label: 'No owner', tone: 'warning' },
  MAILBOX: { label: 'Company mailbox', tone: 'info' }, CLOSED: { label: 'Closed', tone: 'neutral' } };
/** Section 85: a number with no person is a company line, an email a company mailbox. */
const owned = (kind: Account['kind']) => kind === 'NUMBER' ? 'company line' : 'company mailbox';
const stateLabel = (account: Account) => account.state === 'MAILBOX' && account.kind === 'NUMBER' ? 'Company line' : STATE[account.state]?.label;
const SOURCE: Record<string, string> = { RECORD: 'Manager’s record', IT: 'IT setup', OTHER_COMPANY: 'At another company', HANDED_OVER: 'Handed over' };
const show = (account: Pick<Account, 'kind' | 'value'>) => account.kind === 'NUMBER' ? phoneLabel(account.value) : account.value;
/** What an account's seats are (section 86): Truckstop bills per seat; a DAT account has a number of seats, or none recorded yet. */
const seatsOf = (board: Board) => board.placeholder ? { text: `${board.used} used`, note: 'Not a real account' } : board.billing === 'PER_SEAT' ? { text: `${board.used} used`, note: 'Billed per seat' }
  : board.paidSeats === null ? { text: `${board.used} used`, note: 'Number of seats not recorded' } : { text: `${board.used} of ${board.paidSeats}`, badge: seatState({ used: board.used, seats: board.paidSeats }) };
const provider = (board: Board) => board.provider === 'DAT' ? 'DAT' : 'Truckstop';

/**
 * Section 67 part 2: the Accounts register. Flags an email or number still open for someone who left or used with no owner
 * (Company mailbox stops the flag), and load board accounts using more sign-ins than they have seats (section 86: pages say seats, never paid). The export never includes
 * load board sign-ins.
 */
export function AccountsRegisterPage({ data }: { data: AccountsRegister }) {
  const router = useRouter(), toast = useToast();
  const [search, setSearch] = useState('');
  const [mailbox, setMailbox] = useState<Account | null>(null), [note, setNote] = useState('');
  const [paid, setPaid] = useState<Board | null>(null), [paidValue, setPaidValue] = useState('');
  const [pending, setPending] = useState(false), [error, setError] = useState('');
  const q = search.trim().toLowerCase();
  const match = (account: Account) => !q || account.value.toLowerCase().includes(q) || account.value.replace(/\D/g, '').includes(q.replace(/\D/g, '') || '\u0000')
    || account.holders.some(holder => holder.name.toLowerCase().includes(q)) || account.users.some(user => user.name.toLowerCase().includes(q));
  const attention = data.accounts.filter(account => account.state === 'LEFT_OPEN' || account.state === 'NO_OWNER');
  const overPaid = data.boards.filter(board => board.paidSeats !== null && board.used > board.paidSeats);
  const seatsLeft = data.seats.filter(seat => seat.memberStatus === 'LEFT');
  async function run(path: string, body: unknown, done: string) {
    setPending(true); setError('');
    try { await mutate(path, 'POST', body); toast({ title: done }); setMailbox(null); setPaid(null); router.refresh(); }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Request failed'); }
    finally { setPending(false); }
  }
  const exportCsv = useMemo(() => () => {
    const lines = [['Kind', 'Email or number', 'State', 'Held by', 'Used by'].join(','), ...data.accounts.map(account => [account.kind === 'EMAIL' ? 'Company email' : 'RingCentral number', show(account),
      stateLabel(account) ?? account.state, account.holders.map(holder => `${holder.name}${holder.status === 'LEFT' ? ' (left)' : ''}`).join('; '), account.users.map(user => user.name).join('; ')].map(csvCell).join(',')),
    '', ['Load board account', 'Provider', 'Company', 'Seats', 'Seats used'].join(','),
    ...data.boards.map(board => [board.name, provider(board), board.company ?? '', board.paidSeats === null ? '' : String(board.paidSeats), String(board.used)].map(csvCell).join(','))];
    const url = URL.createObjectURL(new Blob([lines.join('\r\n') + '\r\n'], { type: 'text/csv;charset=utf-8' })), link = document.createElement('a');
    link.href = url; link.download = 'accounts-register.csv'; link.click(); URL.revokeObjectURL(url);
  }, [data]);
  // Only those who can open the dispatcher's page get a link to it; IT specialists read the name, as on their checklists.
  const personLink = (person: { memberId: string; name: string }) => data.canOpenMember ? <Link className="underline-offset-4 hover:underline" href={`/dispatch/dispatchers/${person.memberId}`}>{person.name}</Link> : person.name;
  const accountTable = (rows: Account[], caption: string) => rows.length ? <Table caption={caption} rows={rows} rowKey={account => `${account.kind}:${account.value}`} className="mt-3 border-t border-border" columns={[
    { key: 'value', label: 'Email or number', primary: true, cell: account => <span className="flex flex-col"><span className="break-all">{show(account)}</span><span className="text-xs text-muted-foreground">{account.kind === 'EMAIL' ? 'Company email' : 'RingCentral number'}</span></span> },
    { key: 'holders', label: 'Held by', cell: account => account.holders.length ? <ul className="space-y-1">{account.holders.map(holder => <li key={holder.memberId}>
      {personLink(holder)}{holder.status === 'LEFT' && <span className="text-muted-foreground"> · left{holder.closed ? ', IT removed access' : ''}</span>}
      <span className="block text-xs text-muted-foreground">{holder.sources.map(source => SOURCE[source] ?? 'Recorded').join(', ')}</span></li>)}</ul> : <span className="text-muted-foreground">Nobody</span> },
    { key: 'users', label: 'Also used by', hideBelow: 'lg', cell: account => account.users.length ? account.users.map(user => user.name).join(', ') : <span className="text-muted-foreground">—</span> },
    { key: 'state', label: 'State', cell: account => <span className="flex flex-col gap-1"><Badge label={stateLabel(account) ?? 'Recorded'} tone={STATE[account.state]?.tone ?? 'neutral'} />{account.mailbox?.note && <span className="text-xs text-muted-foreground">{account.mailbox.note}</span>}</span> },
    { key: 'action', label: 'Action', cell: account => account.mailbox && account.state !== 'LEFT_OPEN'
      ? <Button size="sm" variant="ghost" disabled={pending} onClick={() => void run(`accounts-register/mailboxes/${account.mailbox!.id}/remove`, {}, `No longer a ${owned(account.kind)}`)}>Not a {account.kind === 'NUMBER' ? 'company line' : 'mailbox'}</Button>
      : account.state === 'LEFT_OPEN' || account.state === 'NO_OWNER' ? <Button size="sm" variant="outline" onClick={() => { setMailbox(account); setNote(''); setError(''); }}>{account.kind === 'NUMBER' ? 'Company line' : 'Company mailbox'}</Button> : null },
  ]} /> : <p className="mt-3 text-sm text-muted-foreground">Nothing here.</p>;
  return <div className="space-y-6">
    {attention.length + overPaid.length + seatsLeft.length > 0
      ? <Alert tone="warning" title={[data.counts.leftOpen ? `${data.counts.leftOpen} still open for someone who left` : '', data.counts.noOwner ? `${data.counts.noOwner} with no owner` : '',
        overPaid.length ? `${overPaid.length} load board ${overPaid.length === 1 ? 'account uses more sign-ins than it has seats' : 'accounts use more sign-ins than they have seats'}` : '', seatsLeft.length ? `${seatsLeft.length} ${seatsLeft.length === 1 ? 'seat' : 'seats'} still open for someone who left` : ''].filter(Boolean).join(' · ')}>
        {data.canOpenMember && attention.length + seatsLeft.length > 0 && <p>Close what nobody needs from the person’s page, or record a shared desk address as a company mailbox and a shared number as a company line.</p>}
        {!data.canOpenMember && data.counts.leftOpen > 0 && <p>If someone left, finish their removal in IT tasks. If they have no removal, ask their manager to request one.</p>}
        {!data.canOpenMember && attention.length > 0 && <p>Record a shared desk address as a company mailbox, and a shared number as a company line.</p>}
        {!data.canOpenMember && seatsLeft.length > 0 && <p>If someone who left still has a seat, open the load board account and choose End seat.</p>}
        {overPaid.length > 0 && <p>For a load board account with too few seats, end a seat nobody needs, or change the number of seats with Edit under Load boards once the company has more.</p>}</Alert>
      : <Alert tone="success" title="Nothing needs attention"><p>Every email, number and seat has someone here who holds it.</p></Alert>}
    {/* The same search box as every list's filter bar (UX review of staging, item 13); it filters every tab, so it sits above them. */}
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div role="search" className="relative w-full sm:w-80">
        <Search aria-hidden="true" className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <input id="register-search" type="search" aria-label="Search email, number or name" placeholder="Search email, number or name" maxLength={100} value={search} onChange={event => setSearch(event.currentTarget.value)} className={cn(inputClass, 'mt-0 w-full pl-8 sm:text-sm')} />
      </div>
      <Button variant="outline" onClick={exportCsv}>Export CSV</Button>
    </div>
    <Tabs label="Accounts register" items={[{ key: 'attention', label: 'Needs attention', count: attention.length + overPaid.length + seatsLeft.length },
      { key: 'emails', label: 'Company emails', count: data.accounts.filter(a => a.kind === 'EMAIL').length }, { key: 'numbers', label: 'RingCentral numbers', count: data.accounts.filter(a => a.kind === 'NUMBER').length },
      { key: 'boards', label: 'Load boards', count: data.boards.length }]}
      panels={{
        attention: <Card><CardHeader title="Needs attention" description="Still open for someone who left, used with no owner, or more sign-ins than seats." />
          {accountTable(attention.filter(match), 'Needs attention')}
          {(overPaid.length > 0 || seatsLeft.length > 0) && <ul className="space-y-2 border-t border-border px-4 py-3 text-sm sm:px-5">
            {overPaid.map(board => <li key={board.id}><Link className="underline underline-offset-4" href={`/lists/load-board-accounts/${board.id}`}>{board.name}</Link> · {provider(board)}: {seatWords({ used: board.used, seats: board.paidSeats ?? 0 })}</li>)}
            {seatsLeft.map(seat => <li key={seat.id}>{personLink(seat)} left and still holds a seat on <Link className="underline underline-offset-4" href={`/lists/load-board-accounts/${seat.accountId}`}>{data.boards.find(board => board.id === seat.accountId)?.name ?? 'a load board account'}</Link></li>)}</ul>}</Card>,
        emails: <Card><CardHeader title="Company emails" description="Each with who holds it and where it is recorded." />{accountTable(data.accounts.filter(a => a.kind === 'EMAIL' && match(a)), 'Company emails')}</Card>,
        numbers: <Card><CardHeader title="RingCentral numbers" description="Each with who holds it and where it is recorded." />{accountTable(data.accounts.filter(a => a.kind === 'NUMBER' && match(a)), 'RingCentral numbers')}</Card>,
        boards: <Card><CardHeader title="Load board accounts" description="People sharing one sign-in count as one seat. A DAT account has a fixed number of seats: copy it from the invoice with Edit, and change it when the company gets more or fewer. Truckstop bills per seat, so it has no fixed number." />
          <Table caption="Load board accounts" rows={data.boards} rowKey={board => board.id} className="mt-3 border-t border-border" columns={[
            { key: 'name', label: 'Account', primary: true, cell: board => <span className="flex flex-col"><Link className="underline underline-offset-4" href={`/lists/load-board-accounts/${board.id}`}>{board.name}</Link><span className="text-xs text-muted-foreground">{provider(board)}{board.company ? ` · ${board.company}` : ''}{board.archived ? ' · archived' : ''}</span></span> },
            { key: 'used', label: 'Seats used', cell: board => { const seats = seatsOf(board); return <span className="flex flex-wrap items-center gap-x-2 gap-y-1">{seats.text}{seats.badge && <Badge label={seats.badge.label} tone={seats.badge.tone} />}{seats.note && <span className="text-muted-foreground">{seats.note}</span>}</span>; } },
            { key: 'edit', label: 'Edit', srOnly: true, action: true, cell: board => board.placeholder || board.billing === 'PER_SEAT' ? null
              : <Button size="sm" variant="ghost" onClick={() => { setPaid(board); setPaidValue(board.paidSeats === null ? '' : String(board.paidSeats)); setError(''); }}>Edit<span className="sr-only"> number of seats for {board.name}</span></Button> },
            { key: 'holders', label: 'Who', hideBelow: 'md', cell: board => data.seats.filter(seat => seat.accountId === board.id).map(seat => <span key={seat.id} className="block">{seat.name}{seat.memberStatus === 'LEFT' ? ' (left)' : ''}<span className="break-all text-xs text-muted-foreground"> · {seat.signInEmail}{seat.status === 'SUSPENDED' ? ' · suspended' : ''}</span></span>) },
          ]} /></Card>,
      }} />
    {mailbox && <Dialog open size="sm" onClose={() => setMailbox(null)} busy={pending} protectChanges={false} title={`Record as a ${owned(mailbox.kind)}?`}
      description={`${show(mailbox)} belongs to no person (${mailbox.kind === 'NUMBER' ? 'a front desk' : 'a shared desk address'} and the like). The register stops flagging it; nothing changes in Google or RingCentral.`}
      actions={<Button disabled={pending} onClick={() => void run('accounts-register/mailboxes', { kind: mailbox.kind, value: mailbox.value, note: note.trim() || undefined }, `Recorded as a ${owned(mailbox.kind)}`)}>{pending ? 'Saving…' : 'Record'}</Button>}>
      <div className="space-y-3"><Input id="mailbox-note" label="What it is for" optional maxLength={200} value={note} onChange={event => setNote(event.currentTarget.value)} /><Notice message={error} error /></div>
    </Dialog>}
    {paid && <Dialog open size="sm" onClose={() => setPaid(null)} busy={pending} protectChanges={false} title={`Number of seats for ${paid.name}`}
      description="How many seats the company has on this account, from the latest invoice, up to 1,000. Leave it empty if you don’t know."
      actions={<Button disabled={pending || (paidValue.trim() !== '' && !(/^\d{1,4}$/.test(paidValue.trim()) && Number(paidValue.trim()) <= 1000))} onClick={() => void run('accounts-register/paid-seats', { accountId: paid.id, version: paid.version, paidSeats: paidValue.trim() === '' ? null : Number(paidValue.trim()) }, 'Number of seats saved')}>{pending ? 'Saving…' : 'Save'}</Button>}>
      <div className="space-y-3"><Input id="paid-seats" label="Number of seats" inputMode="numeric" width="sm" value={paidValue} onChange={event => setPaidValue(event.currentTarget.value)} /><Notice message={error} error /></div>
    </Dialog>}
  </div>;
}
