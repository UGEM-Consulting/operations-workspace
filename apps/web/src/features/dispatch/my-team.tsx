'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Alert, Notice } from '@/components/ui/alert';
import { Person } from '@/components/ui/avatar';
import { EmptyState } from '@/components/ui/feedback';
import { Textarea } from '@/components/ui/field';
import { LocalTime } from '@/components/ui/local-time';
import { Badge, StatusBadge } from '@/components/ui/status-badge';
import { Table } from '@/components/ui/table';
import { useToast } from '@/components/ui/toast';
import { PageHeader } from '@/components/workspace-ui';
import { middayIso } from '@/lib/navigation';
import { errorMessage, mutate } from '@/lib/client-api';
import { aSupport, memberBadge, supportName, type MemberRow, type MemberStatus } from './types';
import { ContactCell, PhoneDetails } from './glance';
import { Select } from '@/components/ui/field';
import { accountLabel, RequestBadge, requestTitle, type SeatRequest } from '@/features/load-boards/requests';
import type { Provider } from '@/features/load-boards/seats';

/** An account a team lead may ask for (section 48): its name, provider and MC, never a sign-in. */
export interface LeadAccount { id: string; name: string; provider: Provider; mc: string | null; accountsOnly: boolean }

/** Someone's work contacts as Dispatchers shows them: lines with copy buttons, and on a phone Call, Email and Telegram buttons (TeamLeadContactsScreen). */
function WorkContact({ row }: { row: { status: MemberStatus; contacts?: WorkContacts } }) {
  if (row.contacts === undefined) return null;
  const asRow = { ...(row.contacts ?? { companyEmail: null, ringCentralNumber: null, ringCentralExtension: null, telegram: null, shared: null }), status: row.status } as unknown as MemberRow;
  return <><span className="max-sm:hidden"><ContactCell row={asRow} /></span><span className="sm:hidden"><PhoneDetails row={asRow} where="" /></span></>;
}

/** Work contacts (section 44): company email, RingCentral number and extension, Telegram, and one they use of someone else's. Never personal ones. An older API sends none. */
type WorkContacts = { companyEmail: string | null; ringCentralNumber: string | null; ringCentralExtension: string | null; telegram: string | null; shared: MemberRow['shared'] } | null;
export interface TeamView {
  teams: { id: string; name: string; mc: string }[];
  // lastDay: on notice. An older API sends neither field, and everyone shows as before.
  dispatchers: { id: string; name: string; status: MemberStatus; teamId: string; jobTitle: string | null; lead: boolean; lastDay?: string | null; lastDayPassed?: boolean; contacts?: WorkContacts }[];
  supports: { id: string; name: string; status: MemberStatus; dispatcherId: string | null; teamId?: string | null; since: string; sinceKnown?: boolean; supportType?: string; pending: { id: string; createdAt: string } | null;
    lastDay?: string | null; lastDayPassed?: boolean; hasApplication?: boolean; contacts?: WorkContacts }[];
  requests: { id: string; status: 'PENDING' | 'APPROVED' | 'DECLINED' | 'CANCELLED'; reason: string; note: string | null; createdAt: string; decidedAt: string | null; support: string }[];
}

/**
 * A team lead's own team: its dispatchers and their supports (names and status only), and promotion requests. A team
 * lead asks for a support to become a dispatcher; a dispatch manager decides.
 */
export function MyTeam({ data, seatAsks, seatAccounts = [] }: { data: TeamView; seatAsks?: SeatRequest[]; seatAccounts?: LeadAccount[] }) {
  const [asking, setAsking] = useState(false);
  const router = useRouter();
  const toast = useToast();
  const [requesting, setRequesting] = useState<TeamView['supports'][number] | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState('');
  async function request(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!requesting || pending) return;
    setPending('request'); setError('');
    try {
      await mutate('team/promotions', 'POST', { supportId: requesting.id, reason: String(new FormData(event.currentTarget).get('reason') ?? '') });
      toast({ title: 'Request sent', description: 'A dispatch manager will decide.' });
      setRequesting(null); router.refresh();
    } catch (error) { setError(errorMessage(error, 'Unable to send. Your entries have been kept.')); }
    finally { setPending(null); }
  }
  async function cancel(id: string) {
    if (pending) return;
    setPending(id);
    try { await mutate(`team/promotions/${id}/cancel`, 'POST', {}); toast({ title: 'Request cancelled' }); router.refresh(); }
    catch (error) { toast({ tone: 'danger', title: 'Not cancelled', description: errorMessage(error, 'Reload the page and try again.') }); }
    finally { setPending(null); }
  }
  // Someone leaving, or added by hand with no accepted paperwork, can't be promoted: say why instead of offering the request.
  // Past the last day they leave once nobody is assigned to them, so the team lead knows to reassign their drivers.
  const status = (row: { status: MemberStatus; lastDay?: string | null; lastDayPassed?: boolean }) => row.lastDayPassed
    ? <span className="flex flex-wrap items-center gap-2"><Badge label="Last day passed" tone="danger" /><span className="text-[13px] text-muted-foreground">leaves once nobody is assigned to them</span></span>
    : row.lastDay ? <span className="flex flex-wrap items-center gap-2"><Badge label="Leaving" tone="warning" /><span className="text-[13px] text-muted-foreground">last day <LocalTime iso={middayIso(row.lastDay)} format="date" /></span></span>
    : <Badge {...memberBadge(row.status)} />;
  const promotion = (support: TeamView['supports'][number]) => !support.pending && support.lastDay ? null
    : !support.pending && support.hasApplication === false ? <span className="text-[13px] text-muted-foreground">Promotion after their paperwork is accepted</span>
    : support.pending ? <span className="flex items-center gap-2"><Badge label="Requested" tone="info" /><Button size="sm" variant="ghost" disabled={!!pending} onClick={() => void cancel(support.pending!.id)}>{pending === support.pending.id ? 'Cancelling…' : 'Cancel'}<span className="sr-only"> the request for {support.name}</span></Button></span>
    : <Button size="sm" variant="outline" onClick={() => { setRequesting(support); setError(''); }}>Request promotion<span className="sr-only"> for {support.name}</span></Button>;
  const one = data.teams.length === 1 ? data.teams[0] : null, dispatcherCount = data.dispatchers.filter(row => row.teamId === one?.id).length;
  if (!data.teams.length) return <div className="space-y-6"><PageHeader title="My team" />
    <Alert tone="info" title="No team yet"><p>Your account isn’t linked to a team you lead. Ask a dispatch manager to set you as a team’s lead.</p></Alert></div>;
  return <div className="space-y-6">
    <PageHeader title={one?.name ?? 'My team'} meta={one ? [one.mc, `${dispatcherCount} ${dispatcherCount === 1 ? 'dispatcher' : 'dispatchers'}`] : data.teams.map(team => `${team.name} · ${team.mc}`)}
      action={seatAsks && seatAccounts.length > 0 && <Button variant="outline" onClick={() => setAsking(true)}>Ask for a load board seat</Button>} />
    <div className="grid gap-6 2xl:grid-cols-[minmax(0,1fr)_360px] 2xl:items-start">
      <div className="min-w-0 space-y-6">
        {data.teams.map(team => {
          const wholeTeam = data.supports.filter(support => support.teamId === team.id);
          return <section key={team.id} aria-label={team.name} className="space-y-6">
            {!one && <h2 className="text-[17px] font-semibold leading-6">{team.name}<span className="block text-[13px] font-normal text-muted-foreground">{team.mc}</span></h2>}
            {wholeTeam.length > 0 && <Card><CardHeader title="Assist the whole team" description="They work with everyone here, not one dispatcher." />
              <Table className="mt-3 border-t border-border" caption="Whole team supports and updaters" rows={wholeTeam} rowKey={support => support.id} columns={[
                { key: 'name', label: 'Name', primary: true, cell: support => <Person name={support.name} secondary={supportName(support)} /> },
                ...(wholeTeam.some(support => support.contacts !== undefined) ? [{ key: 'contact', label: 'Work contact', cell: (support: TeamView['supports'][number]) => <WorkContact row={support} /> }] : []),
                { key: 'status', label: 'Status', cell: status },
                { key: 'request', label: 'Promotion', srOnly: true, action: true, align: 'right', cell: promotion }]} /></Card>}
            <Card><CardHeader title="Dispatchers" description={data.dispatchers.some(row => row.contacts !== undefined) ? 'Work numbers and company emails. Personal details stay with Dispatch managers.' : undefined} />
              <Table className="mt-3 border-t border-border" caption="Dispatchers and who assists them" rows={data.dispatchers.filter(row => row.teamId === team.id)} rowKey={dispatcher => dispatcher.id} columns={[
                { key: 'name', label: 'Name', primary: true, cell: dispatcher => <Person name={dispatcher.name} secondary={dispatcher.lead ? 'Dispatcher, team lead' : 'Dispatcher'} /> },
                ...(data.dispatchers.some(row => row.contacts !== undefined) ? [{ key: 'contact', label: 'Work contact', cell: (dispatcher: TeamView['dispatchers'][number]) => <WorkContact row={dispatcher} /> }] : []),
                { key: 'assisted', label: 'Assisted by', cell: dispatcher => {
                  const assisting = data.supports.filter(support => support.dispatcherId === dispatcher.id);
                  return assisting.length ? <ul className="space-y-2">{assisting.map(support => <li key={support.id} className="flex flex-wrap items-center gap-2"><span>{support.name}, {supportName(support)}</span>{support.lastDay && status(support)}{promotion(support)}</li>)}</ul> : '—';
                } },
                { key: 'status', label: 'Status', cell: status }]} /></Card>
          </section>;
        })}
      </div>
      <Card className="2xl:sticky 2xl:top-20">
        <CardHeader title="Your requests" />
        {data.requests.length ? <ul className="mt-3 divide-y divide-border border-t border-border">{data.requests.map(row => <li key={row.id} className="space-y-1 px-4 py-3 text-sm sm:px-5">
          <div className="flex items-center justify-between gap-2"><span className="font-medium">{row.support}</span><StatusBadge status={row.status} /></div>
          <p className="text-[13px] text-muted-foreground"><LocalTime iso={row.createdAt} format="date" />{row.decidedAt ? <> · decided <LocalTime iso={row.decidedAt} format="date" /></> : null}</p>
          {row.note && <p className="rounded-md bg-muted px-3 py-2 text-[13px]">{row.note}</p>}
        </li>)}</ul> : <CardBody><EmptyState compact title="No requests yet" description="Requests you send appear here with the manager’s decision." /></CardBody>}
      </Card>
      {seatAsks && seatAsks.length > 0 && <Card>
        <CardHeader title="Load board seats you asked for" />
        <ul className="mt-3 divide-y divide-border border-t border-border">{seatAsks.map(row => <li key={row.id} className="space-y-1 px-4 py-3 text-sm sm:px-5">
          <div className="flex items-center justify-between gap-2"><span className="font-medium">{requestTitle(row)}</span><RequestBadge status={row.status} /></div>
          <p className="text-[13px] text-muted-foreground"><LocalTime iso={row.createdAt} format="date" />{row.status === 'ASKED' ? ' · waiting for a dispatch manager' : row.status === 'WAITING' ? ' · sent to IT' : ''}</p>
          {row.decisionNote && <p className="rounded-md bg-muted px-3 py-2 text-[13px]">{row.decisionNote}</p>}
        </li>)}</ul>
      </Card>}
    </div>
    {asking && <LeadSeatDialog people={[...data.dispatchers.map(row => ({ id: row.id, name: row.name })), ...data.supports.map(row => ({ id: row.id, name: `${row.name}, ${supportName(row)}` }))]} accounts={seatAccounts} onClose={() => setAsking(false)} />}
    {requesting && <Dialog open onClose={() => setRequesting(null)} busy={pending === 'request'} title={`Request promotion for ${requesting.name}`}
      description={`A dispatch manager decides. If approved, they become a dispatcher, get their company accounts from IT, and stop being ${aSupport(requesting)}.`}
      actions={<Button type="submit" form="promotion-request">{pending === 'request' ? 'Sending…' : 'Send request'}</Button>}>
      <form id="promotion-request" onSubmit={request} className="space-y-4">
        <Textarea label="Why they’re ready" name="reason" required maxLength={1000} rows={4} hint="What they already handle on their own. The manager sees this." />
        <Notice message={error} error />
      </form>
    </Dialog>}
  </div>;
}

/** Ask for a load board seat (LbLeadAskScreen): it goes to their dispatch manager first, who picks the sign-in or declines. */
function LeadSeatDialog({ people, accounts, onClose }: { people: { id: string; name: string }[]; accounts: LeadAccount[]; onClose: () => void }) {
  const router = useRouter(), toast = useToast();
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (busy) return;
    const form = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>;
    setBusy(true); setError('');
    try {
      await mutate('team/load-board-requests', 'POST', { memberId: form.memberId, accountId: form.accountId, note: form.note });
      toast({ title: 'Asked', description: 'Their dispatch manager decides. If they agree, IT adds it.' }); onClose(); router.refresh();
    } catch (failure) { setError(errorMessage(failure, 'Unable to send. Your entries have been kept.')); }
    finally { setBusy(false); }
  }
  return <Dialog open onClose={onClose} busy={busy} title="Ask for a load board seat" description="Their dispatch manager decides. If they agree, IT adds it."
    actions={<Button type="submit" form="lead-seat">{busy ? 'Sending…' : 'Ask'}</Button>}>
    <form id="lead-seat" onSubmit={submit} className="space-y-4"><fieldset disabled={busy} className="min-w-0 space-y-4">
      <Select label="For" name="memberId" required width="full" placeholder="Choose someone on your team" options={people.map(person => ({ value: person.id, label: person.name }))} />
      <Select label="Account" name="accountId" required width="full" placeholder="Choose an account" options={accounts.map(account => ({ value: account.id, label: accountLabel(account) }))} />
      <Textarea label="Why they need it" name="note" required maxLength={500} rows={2} hint="Their dispatch manager sees this. Never a password." />
      <Alert tone="info"><p>The sign-in email is chosen by the manager. You see here when it’s added or declined.</p></Alert>
      <Notice message={error} error />
    </fieldset></form>
  </Dialog>;
}
