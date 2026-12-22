'use client';
import { sharedNames } from '@/features/it/step-seats';
import { useRouter } from 'next/navigation';
import { phoneLabel } from '@/lib/phone';
import { useState } from 'react';
import { Pencil, PenLine, Plus, X } from 'lucide-react';
import { Alert, Notice } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { DescriptionList } from '@/components/ui/description-list';
import { Dialog } from '@/components/ui/dialog';
import { Input, Select, Textarea } from '@/components/ui/field';
import { EmailAfterFields } from '@/features/it/email-choice';
import type { EmailChoice } from '@/features/it/email-words';
import { LocalTime } from '@/components/ui/local-time';
import { useToast } from '@/components/ui/toast';
import { errorMessage, mutate } from '@/lib/client-api';
import type { Choice, MemberProfile } from './types';
import { lastNameChange } from './change-name';

// People who left and other names (Design System section 33, approved 2026-11-13).
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
/** Added as Left from a file, with no last day yet: their leftAt only holds the day they were added and is never shown. */
export const lastDayMissing = (member: MemberProfile) => member.status === 'LEFT' && member.existing?.leftDateKnown === false;
/** Someone added by hand as Left: IT may be asked to close the accounts their record lists, once. */
export const canAskItToClose = (member: MemberProfile) => member.status === 'LEFT' && !!member.existing && !member.removal
  && !!(member.existing.companyEmail || member.existing.ringCentralNumber || member.existing.datEmail || member.existing.truckstopEmail);
/**
 * Section 88: the emails IT closes when they leave, for the one choice that covers them: the main one and those open at other
 * companies, without any handed over with it (compared by address).
 */
export function emailsToClose(member: Pick<MemberProfile, 'companyAccounts' | 'sharing'>, main: string | null | undefined, handOver = false) {
  const kept = (email: string) => handOver && !!member.sharing?.usedBy.some(item => item.kind === 'EMAIL' && item.value.toLowerCase() === email.toLowerCase());
  const others = (member.companyAccounts ?? []).filter(account => account.status !== 'CLOSED' && account.companyEmail && !kept(account.companyEmail)).map(account => account.mc ?? account.companyName ?? 'another company');
  return { main: main && !kept(main) ? main : null, others: [...new Set(others)] };
}
/** The choice's label when only emails at other companies are left to close. */
export const otherEmailsLabel = (others: string[]) => `Their ${others.length > 1 ? 'emails' : 'email'} at ${sharedNames(others)}`;
const legalName = (member: MemberProfile) => [member.existing?.legalFirstName, member.existing?.legalLastName].filter(Boolean).join(' ');

/** For someone added as Left (LeftRecordScreen): where they came from, that nothing was sent, and what can still be done. */
export function AddedAsLeftAlert({ member }: { member: MemberProfile }) {
  const existing = member.existing!;
  return <Alert tone="neutral" title="Added as someone who already left">
    <p>{member.firstName} was {existing.sourceName ? `in ${existing.sourceName}` : 'added'} as Left. Nothing was sent to anyone{member.removal ? '.' : ', and IT wasn’t asked to do anything.'}
      {canAskItToClose(member) ? ' If their accounts might still be open, use Ask IT to close their accounts.' : ''}</p>
  </Alert>;
}

/** Names (OtherNamesProfileScreen): the legal name of someone added by hand, and other names with where they were used. */
export function NamesCard({ member, onEdit, onChangeName }: { member: MemberProfile; onEdit?: () => void; onChangeName?: () => void }) {
  const others = member.otherNames ?? [], handAdded = !!member.existing;
  if (!handAdded && !others.length && !onEdit) return null;
  // Since when, and who changed it (NameChangedProfileScreen).
  const changed = lastNameChange(member);
  return <Card><CardHeader title="Names" actions={(onChangeName || onEdit) && <span className="flex flex-wrap gap-1">
      {onChangeName && <Button size="sm" variant="ghost" onClick={onChangeName}><PenLine aria-hidden="true" className="size-4" />Change name</Button>}
      {onEdit && <Button size="sm" variant="ghost" onClick={onEdit}><Pencil aria-hidden="true" className="size-4" />Edit names</Button>}</span>} />
    <CardBody><DescriptionList layout="rows" items={[
      { label: 'American name', value: <span className="grid gap-0.5"><span>{member.firstName} {member.lastName}</span>
        {changed && <span className="text-[13px] text-muted-foreground">Since <LocalTime iso={changed.createdAt} format="date" /> · {changed.correctedBy}</span>}</span> },
      ...(handAdded ? [{ label: 'Legal name', value: legalName(member) || null, emptyLabel: 'Not recorded' }] : []),
      // Where each was used (OtherNamesWhereScreen): many are still in use, so a name with no place isn't called an earlier one.
      { label: 'Other names', value: others.length ? <ul className="grid gap-2.5">{others.map(item => <li key={item.id} className="grid gap-0.5">
        <span className="flex flex-wrap items-baseline gap-x-2"><span>{item.name}</span><span className="text-[13px] text-muted-foreground">{item.mc ? `at ${item.mc}` : item.companyName ? `at ${item.companyName} · another company` : 'Place not recorded'}</span></span>
        {item.note && <span className="text-[13px] text-muted-foreground">{item.note}</span>}</li>)}</ul> : null, emptyLabel: 'None recorded' }]} />
    </CardBody></Card>;
}

const OTHER = 'OTHER';
interface NameDraft { name: string; mcId: string; companyName: string; note: string }
/** Edit names (OtherNamesEditScreen, section 43): legal name for someone added by hand, and the whole list of other names. */
export function NamesDialog({ member, mcs, onClose }: { member: MemberProfile; mcs: Choice[]; onClose: () => void }) {
  const router = useRouter(), toast = useToast(), handAdded = !!member.existing;
  // Used at: '' for not recorded, an MC's id, or OTHER for another company typed in (section 43).
  const [names, setNames] = useState(() => (member.otherNames ?? []).map(item => ({ name: item.name, mcId: item.mcId ?? (item.companyName ? OTHER : ''), companyName: item.companyName ?? '', note: item.note ?? '' })));
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const change = (index: number, patch: Partial<NameDraft>) => setNames(list => list.map((item, at) => at === index ? { ...item, ...patch } : item));
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (busy) return;
    const form = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>;
    // The API reads '' as no place, so a blank company (spaces pass the browser's required check) is stopped here.
    if (names.some(item => item.name.trim() && item.mcId === OTHER && !item.companyName.trim())) { setError('Enter the company’s name, or choose where the name was used.'); return; }
    setBusy(true); setError('');
    try {
      await mutate(`dispatch/members/${member.id}/names`, 'POST', { version: member.version, ...(handAdded ? { legalFirstName: form.legalFirstName ?? '', legalLastName: form.legalLastName ?? '' } : {}),
        // Company and note always go, '' to clear, since one left out keeps what's recorded (the API reads an older page that way).
        otherNames: names.filter(item => item.name.trim()).map(item => ({ name: item.name.trim(), ...(item.mcId && item.mcId !== OTHER ? { mcId: item.mcId } : {}),
          companyName: item.mcId === OTHER ? item.companyName.trim() : '', note: item.note.trim() })) });
      toast({ title: 'Names saved' }); onClose(); router.refresh();
    } catch (failure) { setError(errorMessage(failure, 'Unable to save the names. Your entries have been kept.')); }
    finally { setBusy(false); }
  }
  const usedAt = [{ value: '', label: 'Place not recorded' }, ...mcs.map(mc => ({ value: mc.id, label: mc.archived ? `${mc.name} (archived)` : mc.name })), { value: OTHER, label: 'Another company…' }];
  return <Dialog open onClose={onClose} busy={busy} size="lg" title={`Edit ${member.firstName} ${member.lastName}’s names`} description="What you know now. Nobody is messaged."
    actions={<Button type="submit" form="member-names" disabled={busy}>{busy ? 'Saving…' : 'Save names'}</Button>}>
    <form id="member-names" onSubmit={submit} className="space-y-4"><fieldset disabled={busy} className="min-w-0 space-y-4">
      {handAdded ? <><div className="grid gap-4 sm:grid-cols-2"><Input name="legalFirstName" label="Legal first name" optional maxLength={100} defaultValue={member.existing?.legalFirstName ?? ''} width="full" /><Input name="legalLastName" label="Legal last name" optional maxLength={100} defaultValue={member.existing?.legalLastName ?? ''} width="full" /></div>
        <p className="text-[13px] text-muted-foreground">{member.firstName} was added by hand, so the legal name is edited here. For someone who came through onboarding it comes from their application, and only an administrator changes it, with Correct details and a reason.</p></>
        : <p className="text-[13px] text-muted-foreground">Their legal name comes from their application. An administrator changes it with Correct details, with a reason.</p>}
      <Card><CardHeader title="Other names" description="Other American names they use or used, here or at another company, so search finds them." />
        <ul className="mt-3 divide-y divide-border border-t border-border">
          {/* OtherNamesAnotherCompanyScreen: name and where side by side, the company when it's another one, then why. */}
          {names.map((item, index) => <li key={index} className="grid gap-3 px-4 py-3 sm:px-5">
            <div className="grid gap-3 sm:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
              <Input label="Name" value={item.name} maxLength={100} required onChange={event => change(index, { name: event.target.value })} width="full" />
              <Select label="Used at" value={item.mcId} onChange={event => change(index, { mcId: event.target.value })} options={usedAt} width="full" />
            </div>
            {item.mcId === OTHER && <Input label="Company name" value={item.companyName} maxLength={100} required hint="A company that isn’t one of our MCs." onChange={event => change(index, { companyName: event.target.value })} width="full" />}
            <Input label="Why this name" optional value={item.note} maxLength={200} hint={item.mcId === OTHER ? 'For example, the name on a load board account, or the name brokers know them by.' : undefined} onChange={event => change(index, { note: event.target.value })} width="full" />
            <div className="flex justify-end"><Button type="button" size="sm" variant="ghost" onClick={() => setNames(list => list.filter((_, at) => at !== index))}><X aria-hidden="true" className="size-4" />Remove<span className="sr-only"> {item.name}</span></Button></div>
          </li>)}
          <li className="px-4 py-3 sm:px-5"><Button type="button" size="sm" variant="outline" disabled={names.length >= 10} onClick={() => setNames(list => [...list, { name: '', mcId: '', companyName: '', note: '' }])}><Plus aria-hidden="true" className="size-4" />Add another name</Button></li>
        </ul></Card>
      <p className="text-[13px] text-muted-foreground">Latin letters only. The note is for staff: never health, family or other private details. A change is recorded with who made it.</p>
      <Notice message={error} error />
    </fieldset></form>
  </Dialog>;
}

/** Add last day (LeftAddLastDayScreen): their last working day, between when they started and today. */
export function LeftDayDialog({ member, onClose }: { member: MemberProfile; onClose: () => void }) {
  const router = useRouter(), toast = useToast();
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const started = member.existing?.startDateKnown !== false ? member.joinedAt.slice(0, 10) : undefined;
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (busy) return;
    const form = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>;
    setBusy(true); setError('');
    try {
      await mutate(`dispatch/members/${member.id}/left-day`, 'POST', { version: member.version, leftOn: form.leftOn, ...(form.reason?.trim() ? { reason: form.reason.trim() } : {}) });
      toast({ title: 'Last day saved' }); onClose(); router.refresh();
    } catch (failure) { setError(errorMessage(failure, 'Unable to save the last day. Your entries have been kept.')); }
    finally { setBusy(false); }
  }
  return <Dialog open onClose={onClose} busy={busy} title={`Add ${member.firstName} ${member.lastName}’s last day`} description="Their last working day. Nobody is messaged."
    actions={<Button type="submit" form="left-day" disabled={busy}>{busy ? 'Saving…' : 'Save last day'}</Button>}>
    <form id="left-day" onSubmit={submit} className="space-y-4"><fieldset disabled={busy} className="min-w-0 space-y-4">
      <Input name="leftOn" label="Last day" type="date" required min={started} max={today()} width="sm"
        hint={started ? <>Between <LocalTime iso={member.joinedAt} format="date" />, when they started, and today.</> : 'Today or earlier.'} />
      <Textarea name="reason" label="Why they left" optional maxLength={500} rows={2} defaultValue={member.leftReason ?? ''} hint="Staff only. Never health, family or other private details." />
      <Notice message={error} error />
    </fieldset></form>
  </Dialog>;
}

/** Ask IT to close their accounts (LeftAskItScreen): a removal checklist due today from what's recorded. */
export function CloseAccountsDialog({ member, onClose }: { member: MemberProfile; onClose: () => void }) {
  const router = useRouter(), toast = useToast(), existing = member.existing!, emails = emailsToClose(member, existing.companyEmail), asksEmail = !!emails.main || emails.others.length > 0;
  // Section 40: Archive to start, and nothing forwarded unless they tick it, as before.
  const [emailChoice, setEmailChoice] = useState<EmailChoice>({ action: 'ARCHIVE', forward: false }), [busy, setBusy] = useState(false), [error, setError] = useState('');
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (busy) return;
    const form = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>;
    setBusy(true); setError('');
    try {
      await mutate(`dispatch/members/${member.id}/close-accounts`, 'POST', { version: member.version, emailAfter: existing.companyEmail && emailChoice.forward ? 'FORWARD' : 'SUSPEND', ...(asksEmail ? { emailAction: emailChoice.action } : {}), ...(form.note?.trim() ? { note: form.note.trim() } : {}) });
      toast({ title: 'Sent to IT', description: 'You get a notice when they finish.' }); onClose(); router.refresh();
    } catch (failure) { setError(errorMessage(failure, 'Unable to ask IT. Your entries have been kept.')); }
    finally { setBusy(false); }
  }
  const signIns = [existing.datEmail, existing.truckstopEmail].filter(Boolean).join(', ');
  return <Dialog open onClose={onClose} busy={busy} title={`Ask IT to close ${member.firstName} ${member.lastName}’s accounts`} description="IT gets a removal checklist, due today, and you get a portal notice when it’s done."
    actions={<Button type="submit" form="close-accounts" disabled={busy}>{busy ? 'Sending…' : 'Ask IT'}</Button>}>
    <form id="close-accounts" onSubmit={submit} className="space-y-4"><fieldset disabled={busy} className="min-w-0 space-y-4">
      <DescriptionList layout="rows" items={[{ label: 'Company email', value: existing.companyEmail, emptyLabel: 'Not recorded' }, { label: 'RingCentral number', value: phoneLabel(existing.ringCentralNumber), mono: true, emptyLabel: 'Not recorded' },
        { label: 'Load board sign-ins', value: signIns || null, emptyLabel: 'None recorded' }]} />
      {asksEmail && <EmailAfterFields email={emails.main ?? ''} forwarding={!!emails.main} also={emails.main ? emails.others : []} others={emails.main ? 0 : emails.others.length} label={emails.main ? 'Their company email' : otherEmailsLabel(emails.others)} value={emailChoice} onChange={setEmailChoice} />}
      <Textarea name="note" label="Note for IT" optional maxLength={500} rows={2} hint="Never passwords." />
      <Notice message={error} error />
    </fieldset></form>
  </Dialog>;
}
