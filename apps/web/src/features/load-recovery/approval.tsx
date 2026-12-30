'use client';
import { useState } from 'react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Checkbox, Input, Select, Textarea } from '@/components/ui/field';
import { LocalTime } from '@/components/ui/local-time';
import { Badge } from '@/components/ui/status-badge';
import { mutate } from '@/lib/client-api';
import { AmountsBody, type ClearName, UnableReminder, wasUnable, YOUR_TIME } from './amounts';
import { approveWords, asApproved, changeWords, LEFT, nameOf, sentence, tellWords } from './approved';
import type { Ways } from './dialogs';
import { AskDialog } from './parts';
import { firstName, HOW, howWords, localText, momentOf, money, toldProblems, type Approval, type RecoveryDetail } from './types';

const small = 'max-sm:min-h-10';
/** Above the amounts: why they were opened again, or what the newest approval changed. */
export function ApprovalAlert({ data }: { data: RecoveryDetail }) {
  const newest = data.approvals.at(-1), reopened = data.events.find(event => event.kind === 'REOPENED');
  if (!newest) return null;
  if (data.recovery.status === 'AMOUNTS') return <Alert tone="warning" title={<>Reopened <LocalTime iso={reopened?.createdAt} format="date" />{reopened?.body && `: ${reopened.body}`}</>}><p>The amounts approved <LocalTime iso={newest.approvedAt} format="date" /> are kept. Approve again when the new ones are right.</p></Alert>;
  return data.approvals.length < 2 ? null : <Alert tone="info" title={<>Approved again on <LocalTime iso={newest.approvedAt} format="date" /></>}><p>{reopened?.body && `${sentence(reopened.body)} `}{changeWords(data)}</p></Alert>;
}

/** Approve amounts, and the question before it while the broker hasn't answered. */
export function ApproveDialog({ data, row, onSaved, ...ways }: Ways & { data: RecoveryDetail }) {
  const { broker } = data.money, waiting = broker.answer === 'ASKED';
  return <AskDialog {...ways} title={waiting ? 'Approve without the broker’s answer?' : 'Approve the amounts?'} submit="Approve amounts" sending="Approving…" closeLabel={waiting ? 'Wait' : undefined} focusTitle
    onSend={async () => { await mutate(`load-recoveries/${row.id}/approve`, 'POST', { version: row.version, ...(waiting ? { withoutBroker: true } : {}) }); onSaved('Amounts approved'); }}>
    {wasUnable(data) && <UnableReminder />}
    <div className="space-y-3 text-sm leading-6">{waiting && <p>You asked for {money(broker.askedCents)} on <LocalTime iso={broker.askedAt} format="monthDay" />. If they agree later, reopen the amounts and add it.</p>}
      <p>{approveWords(data)}</p><p>This finishes the recovery. No money moves. You can still add a late bill with Reopen the amounts.</p></div>
  </AskDialog>;
}
export function ReopenDialog({ row, onSaved, ...ways }: Ways) {
  return <AskDialog {...ways} title="Reopen the amounts?" submit="Reopen" sending="Reopening…" description="The approved amounts are kept. You approve again when the new ones are right, and tell the driver again."
    onSend={async values => { await mutate(`load-recoveries/${row.id}/reopen`, 'POST', { version: row.version, reason: values.reason }); onSaved('Amounts reopened'); }}>
    <Textarea name="reason" label="Why" rows={2} required maxLength={300} hint="No medical details." />
  </AskDialog>;
}
/** One approval as it was, from Earlier approvals. */
export function ApprovalDialog({ data, approval, onClose, onClearName, onReceipts }: { data: RecoveryDetail; approval: Approval; onClose: () => void; onClearName: ClearName; onReceipts: (costId: string) => void }) {
  const told = approval.tell.filter(one => one.told);
  return <Dialog open size="lg" focusTitle title={`Approval ${approval.number}`} closeLabel="Close" onClose={onClose}
    description={<>Approved by {approval.by ?? LEFT}, <LocalTime iso={approval.approvedAt} />. These amounts don’t change.</>}>
    <div className="space-y-6">{told.length > 0 && <div className="space-y-2 text-sm leading-6">{told.map(one => <ToldWords key={one.id} name={nameOf(data, one.id)} told={one.told!} />)}</div>}
      <AmountsBody data={asApproved(data, approval)} onClearName={onClearName} onReceipts={onReceipts} /></div>
  </Dialog>;
}

function ToldWords({ name, told }: { name: string; told: NonNullable<Approval['tell'][number]['told']> }) {
  return <div className="text-sm leading-6"><p>{name} was told <LocalTime iso={told.toldAt} format="dayTime" />, {howWords(told.how)}{told.disputed && `. ${firstName(name)} disputes it`}{told.by && `. Recorded by ${told.by}`}.</p>{told.said && <p className="break-words text-muted-foreground">“{told.said}”</p>}</div>;
}
/** Who must hear their amount, and whether they did: it belongs to the newest approval only. */
export function DriverToldCard({ data, busy, onOpen }: { data: RecoveryDetail; busy: boolean; onOpen: (id: string) => void }) {
  const approval = data.approvals.at(-1);
  if (!approval) return null;
  return <Card><CardHeader title="Driver told" /><CardBody className="space-y-4">{approval.tell.map(({ id, told }) => {
    const name = nameOf(data, id), who = firstName(name);
    return <div key={id} role="group" aria-label={name} className="space-y-3 border-t border-border pt-4 first:border-t-0 first:pt-0">
      {approval.tell.length > 1 && <p className="text-sm font-semibold">{name}</p>}
      <div><Badge label={told ? told.disputed ? 'Told, disputed' : 'Told' : 'Not told yet'} tone={told && !told.disputed ? 'success' : 'warning'} /></div>
      {told ? <ToldWords name={who} told={told} /> : <p className="text-sm leading-6 text-muted-foreground">Tell {who} the amount and what was taken off, then record when, how, and if {who} disputes it.</p>}
      <Button size="sm" variant="outline" className={small} disabled={busy} aria-label={told ? `Edit when and how ${who} was told` : undefined} onClick={() => onOpen(id)}>{told ? 'Edit' : `Record that ${who} was told`}</Button>
    </div>; })}</CardBody></Card>;
}
export function ToldDialog({ data, id, row, onSaved, ...ways }: Ways & { data: RecoveryDetail; /** FIRST, or the recovery driver. */ id: string }) {
  // The approval it was opened on: a newer one behind the dialog must be refused.
  const [approval] = useState(data.approvals.at(-1)!), one = approval.tell.find(item => item.id === id), name = nameOf(data, id), who = firstName(name), told = one?.told ?? null, [now] = useState(() => localText(told?.toldAt ?? new Date().toISOString()));
  return <AskDialog {...ways} title={`${name} was told`} submit="Save" sending="Saving…" description={tellWords(data, approval, id)} check={values => toldProblems(values, approval.approvedAt)}
    onSend={async values => { await mutate(`load-recoveries/${row.id}/told`, 'POST', { approvalId: approval.id, driverId: one?.driverId, toldAt: momentOf(values.toldAt, told?.toldAt ?? null), how: values.how, disputed: values.disputed === 'on', said: values.said || null, toldVersion: told?.version ?? 0 }); onSaved(`Recorded that ${who} was told`); }}>
    {errors => <>
      <Input name="toldAt" type="datetime-local" label="When" width="full" hint={YOUR_TIME} defaultValue={now} error={errors.toldAt} required />
      <Select name="how" label="How" width="full" defaultValue={told?.how ?? 'PHONE'} options={HOW} />
      <Checkbox name="disputed" label={`${who} disputes it`} defaultChecked={told?.disputed} />
      <Textarea name="said" label={`What ${who} said`} optional rows={2} maxLength={300} hint="No medical details." defaultValue={told?.said ?? ''} />
    </>}
  </AskDialog>;
}
