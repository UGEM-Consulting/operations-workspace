'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Archive, PenLine, Plus, Upload } from 'lucide-react';
import { Notice } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { DropdownMenu, type MenuEntry } from '@/components/ui/dropdown-menu';
import { EmptyState } from '@/components/ui/feedback';
import { Field, Input, Select } from '@/components/ui/field';
import { LocalTime } from '@/components/ui/local-time';
import { PendingHint } from '@/components/ui/pending-hint';
import { Badge } from '@/components/ui/status-badge';
import { TabLinks } from '@/components/ui/tabs';
import { Table } from '@/components/ui/table';
import { useToast } from '@/components/ui/toast';
import { PageHeader } from '@/components/workspace-ui';
import { ViewDocumentButton } from '@/features/documents/document-modal';
import { imageForUpload, PhotoError } from '@/features/onboarding/photo';
import { errorMessage, mutate } from '@/lib/client-api';
import { fileToBase64, MAX_PDF_BYTES } from '@/lib/files';
import { documentStates, dollars, policyKinds, policyName, readAmount, type Policy, type PolicyKind, type PolicyList } from './types';

const day = (value: string) => <LocalTime iso={`${value}T12:00:00Z`} format="date" />;

/** Insurance policies per MC (section 50: PoliciesScreen): expiring ones first, each with its declarations when added. */
export function PoliciesView({ data, archived }: { data: PolicyList; archived: boolean }) {
  const router = useRouter(), toast = useToast();
  const [editing, setEditing] = useState<Policy | 'new' | null>(null), [attaching, setAttaching] = useState<Policy | null>(null), [error, setError] = useState('');
  // One archive or restore at a time, so a double click never sends twice.
  const [acting, setActing] = useState(false);
  async function archive(policy: Policy, to: 'archive' | 'restore') {
    if (acting) return;
    setActing(true); setError('');
    try { await mutate(`insurance/policies/${policy.id}/${to}`, 'POST', { version: policy.version }); toast({ title: to === 'archive' ? 'Policy archived' : 'Policy restored' }); router.refresh(); }
    catch (failure) { setError(errorMessage(failure, 'Unable to change the policy.')); }
    finally { setActing(false); }
  }
  return <div className="space-y-6">
    <PageHeader title="Policies" description="Each MC’s insurance policies. A claim picks the policy it’s made under; expiring ones come first and get the same reminders as a COI."
      action={!archived ? <Button onClick={() => setEditing('new')}><Plus aria-hidden="true" className="size-4" />Add policy</Button> : undefined} />
    <TabLinks label="Policies" value={archived ? 'archived' : 'current'} items={[{ key: 'current', label: 'Current', href: '/insurance/policies' }, { key: 'archived', label: 'Archived', href: '/insurance/policies?archived=1' }]} />
    <Notice message={error} error />
    <Card>
      <Table caption="Insurance policies" rows={data.items} rowKey={policy => policy.id} columns={[
        { key: 'policy', label: 'Policy', primary: true, cell: policy => <><span className="font-medium">{policyName(policy)}</span><span className="block text-[13px] text-muted-foreground">{policy.mc}</span></> },
        { key: 'insurer', label: 'Insurer and number', cell: policy => <>{policy.insurer}<span className="block text-[13px] text-muted-foreground">{policy.policyNumber}</span></> },
        { key: 'dates', label: 'Dates', hideBelow: 'md', nowrap: true, cell: policy => <>{day(policy.effectiveOn)} – {day(policy.expiresOn)}</> },
        { key: 'limits', label: 'Limit and deductible', hideBelow: 'lg', cell: policy => <>{dollars(policy.limitAmount)}<span className="block text-[13px] text-muted-foreground">Deductible {dollars(policy.deductible)}</span></> },
        { key: 'state', label: 'Status', cell: policy => { const [label, tone] = documentStates[policy.state]; return <>
          <Badge label={policy.state === 'OK' ? 'Current' : label} tone={tone} />
          {/* The Dates column is hidden below 768px, so the expiry shows here. */}
          <span className="block text-[13px] text-muted-foreground md:hidden">Expires {day(policy.expiresOn)}</span></>; } },
        { key: 'actions', label: 'Actions', srOnly: true, align: 'right', cell: policy => <div className="flex justify-end gap-1">
          {policy.hasFile && <ViewDocumentButton documents={[{ url: `/api/backend/insurance/policies/${policy.id}/file`, title: `${policyName(policy)} · ${policy.mc}` }]}>Declarations</ViewDocumentButton>}
          <DropdownMenu label={`More for ${policyName(policy)}`} items={(archived ? [{ label: 'Restore', icon: Archive, disabled: acting, onSelect: () => void archive(policy, 'restore') }] : [
            { label: 'Edit', icon: PenLine, onSelect: () => setEditing(policy) },
            ...(data.storageEnabled ? [{ label: policy.hasFile ? 'Replace declarations' : 'Add declarations', icon: Upload, onSelect: () => setAttaching(policy) }] : []),
            { separator: true }, { label: 'Archive', icon: Archive, danger: true, disabled: acting, onSelect: () => void archive(policy, 'archive') }]) as MenuEntry[]} />
        </div> },
      ]} empty={<EmptyState compact title={archived ? 'No archived policies' : 'No policies yet'} description={archived ? 'Archived policies show here.' : 'Add each MC’s auto liability, cargo and other policies.'} />} />
    </Card>
    {editing && <PolicyDialog policy={editing === 'new' ? null : editing} mcs={data.mcs} onClose={() => setEditing(null)} />}
    {attaching && <DeclarationsDialog policy={attaching} onClose={() => setAttaching(null)} />}
  </div>;
}

function PolicyDialog({ policy, mcs, onClose }: { policy: Policy | null; mcs: PolicyList['mcs']; onClose: () => void }) {
  const router = useRouter(), toast = useToast();
  const [kind, setKind] = useState<PolicyKind>(policy?.kind ?? 'AUTO_LIABILITY'), [pending, setPending] = useState(false), [error, setError] = useState('');
  const [moneyErrors, setMoneyErrors] = useState<Record<string, string>>({});
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = new FormData(event.currentTarget), money = (name: string) => readAmount(String(form.get(name) ?? ''));
    // An amount that isn't a number ("12k") is named on its field instead of being sent as no amount.
    const wrong = Object.fromEntries(['limitAmount', 'deductible'].filter(name => Number.isNaN(money(name))).map(name => [name, 'Enter an amount in dollars, like 1000 or 1,000.50.']));
    setMoneyErrors(wrong);
    if (Object.keys(wrong).length) return;
    const body = { mcId: String(form.get('mcId')), kind, ...(kind === 'OTHER' ? { otherKind: String(form.get('otherKind') ?? '') } : {}), insurer: String(form.get('insurer') ?? ''),
      policyNumber: String(form.get('policyNumber') ?? ''), effectiveOn: String(form.get('effectiveOn')), expiresOn: String(form.get('expiresOn')), limitAmount: money('limitAmount'), deductible: money('deductible') };
    setPending(true); setError('');
    try {
      if (policy) await mutate(`insurance/policies/${policy.id}`, 'PATCH', { ...body, version: policy.version });
      else await mutate('insurance/policies', 'POST', body);
      toast({ title: policy ? 'Policy saved' : 'Policy added' }); onClose(); router.refresh();
    } catch (failure) { setError(errorMessage(failure, 'Unable to save. Your entries have been kept.')); }
    finally { setPending(false); }
  }
  return <Dialog open onClose={onClose} busy={pending} title={policy ? 'Edit policy' : 'Add policy'} size="lg"
    actions={<Button type="submit" form="policy" disabled={pending}>{pending ? 'Saving…' : policy ? 'Save changes' : 'Add policy'}</Button>}>
    <form id="policy" onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
      <Select name="mcId" label="MC" required width="full" defaultValue={policy?.mcId ?? ''} placeholder="Choose an MC" options={mcs.filter(mc => !mc.archived || mc.id === policy?.mcId).map(mc => ({ value: mc.id, label: mc.archived ? `${mc.name} (archived)` : mc.name }))} />
      <Select label="Kind" width="full" value={kind} onChange={event => setKind(event.target.value as PolicyKind)} options={Object.entries(policyKinds).map(([value, label]) => ({ value, label }))} />
      {kind === 'OTHER' && <Input name="otherKind" label="What kind" required maxLength={80} width="full" defaultValue={policy?.otherKind ?? ''} />}
      <Input name="insurer" label="Insurer" required maxLength={120} width="full" defaultValue={policy?.insurer ?? ''} />
      <Input name="policyNumber" label="Policy number" required maxLength={60} width="full" defaultValue={policy?.policyNumber ?? ''} />
      <Input name="effectiveOn" label="Effective" type="date" required width="full" defaultValue={policy?.effectiveOn ?? ''} />
      <Input name="expiresOn" label="Expires" type="date" required width="full" defaultValue={policy?.expiresOn ?? ''} />
      <Input name="limitAmount" label="Limit" inputMode="decimal" optional width="full" defaultValue={policy?.limitAmount ?? ''} hint="In dollars." error={moneyErrors.limitAmount} />
      <Input name="deductible" label="Deductible" inputMode="decimal" optional width="full" defaultValue={policy?.deductible ?? ''} hint="Charging a driver starts at this amount." error={moneyErrors.deductible} />
      <div className="sm:col-span-2"><Notice message={error} error /><PendingHint pending={pending} /></div>
    </form>
  </Dialog>;
}

function DeclarationsDialog({ policy, onClose }: { policy: Policy; onClose: () => void }) {
  const router = useRouter(), toast = useToast();
  const [pending, setPending] = useState(false), [error, setError] = useState(''), [fileError, setFileError] = useState('');
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const files = (new FormData(event.currentTarget).getAll('file') as File[]).filter(file => file.size > 0);
    setPending(true); setError(''); setFileError('');
    try {
      const pdfs = files.filter(file => file.type === 'application/pdf');
      if (!files.length) throw new PhotoError('Choose a PDF, or photos of each page.');
      if (pdfs.length && (files.length > 1 || pdfs[0].size > MAX_PDF_BYTES)) throw new PhotoError('Choose one PDF up to 3 MB, or photos only.');
      if (files.length > 4) throw new PhotoError('Choose at most 4 photos, or upload a PDF.');
      const pages: string[] = [];
      if (!pdfs.length) for (const file of files) pages.push(await imageForUpload(file, { maxSide: 1800, maxBytes: 760_000 }));
      await mutate(`insurance/policies/${policy.id}/file`, 'POST', { version: policy.version, ...(pdfs.length ? { file: await fileToBase64(pdfs[0]) } : { pages }) });
      toast({ title: 'Declarations added' }); onClose(); router.refresh();
    } catch (failure) { if (failure instanceof PhotoError) setFileError(failure.message); else setError(errorMessage(failure, 'Unable to upload.')); }
    finally { setPending(false); }
  }
  return <Dialog open onClose={onClose} busy={pending} title="Declarations" description={`${policyName(policy)} · ${policy.mc}`}
    actions={<Button type="submit" form="declarations" disabled={pending}>{pending ? 'Uploading…' : 'Upload'}</Button>}>
    <form id="declarations" onSubmit={submit} className="space-y-4">
      <Field id="declarations-file" label="Declarations page" hint="One PDF (3 MB maximum), or photos of up to 4 pages." error={fileError}>
        <input id="declarations-file" name="file" type="file" accept="application/pdf,image/jpeg,image/png,image/heic" multiple required onChange={() => setFileError('')}
          className="block w-full text-sm file:mr-3 file:min-h-9 file:cursor-pointer file:rounded-sm file:border file:border-input file:bg-card file:px-3 file:text-sm file:font-medium file:shadow-xs hover:file:bg-accent" /></Field>
      <Notice message={error} error /><PendingHint pending={pending} />
    </form>
  </Dialog>;
}
