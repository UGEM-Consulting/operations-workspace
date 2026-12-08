'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Notice } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/field';
import { PendingHint } from '@/components/ui/pending-hint';
import { useToast } from '@/components/ui/toast';
import { errorMessage, mutate } from '@/lib/client-api';
import { permitLabels, type PermitKind } from './units-types';

/**
 * Record new date from a unit row on Expiring documents (SafetyExpiringUnitsActionScreen, SafetyExpiringNewDateScreen):
 * that one date only, sent through the unit's own dates route with its version; a copy of the paper is added on the unit page.
 */
export function UnitDateButton({ unit, expired }: { unit: { unitId: string; number: string; document: string; version: number }; expired: boolean }) {
  const router = useRouter(), toast = useToast();
  const [open, setOpen] = useState(false), [pending, setPending] = useState(false), [error, setError] = useState('');
  const permit = unit.document.startsWith('PERMIT:') ? unit.document.slice(7) as PermitKind : null;
  const what = unit.document === 'REGISTRATION' ? 'Registration' : unit.document === 'INSPECTION' ? 'Yearly inspection' : permit ? permitLabels[permit] ?? 'Permit' : 'Date';
  const label = unit.document === 'INSPECTION' ? 'Inspected on' : 'Expires on';
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const value = String(new FormData(event.currentTarget).get('date') ?? '').trim();
    if (!value) { setError(`Enter the ${label.toLowerCase()} date.`); return; }
    const body = { version: unit.version, ...(unit.document === 'REGISTRATION' ? { registrationExpiresOn: value } : unit.document === 'INSPECTION' ? { inspectedOn: value } : { permits: [{ kind: permit, expiresOn: value }] }) };
    setPending(true); setError('');
    try { await mutate(`safety/units/${unit.unitId}/dates`, 'POST', body); toast({ title: 'Date saved', description: `${what} for unit ${unit.number}.` }); setOpen(false); router.refresh(); }
    catch (failure) { setError(errorMessage(failure, 'Unable to save. Your entry has been kept.')); }
    finally { setPending(false); }
  }
  return <>
    <Button size="sm" variant={expired ? 'default' : 'outline'} onClick={() => { setOpen(true); setError(''); }}>Record new date<span className="sr-only"> for unit {unit.number}</span></Button>
    {open && <Dialog open onClose={() => setOpen(false)} busy={pending} title={`${what} for unit ${unit.number}`}
      description={unit.document === 'INSPECTION' ? 'Type the date of the new yearly inspection. It’s due again 12 months later.' : 'Type the new expiration date from the paper.'}
      actions={<Button type="submit" form="unit-date" disabled={pending}>{pending ? 'Saving…' : 'Save date'}</Button>}>
      <form id="unit-date" onSubmit={submit} className="space-y-4">
        <Input label={label} name="date" type="date" required width="sm" />
        <p className="text-[13px] text-muted-foreground">To keep a copy of the paper, add it on the <Link className="underline" href={`/safety/units/${unit.unitId}`}>unit’s page</Link>.</p>
        <Notice message={error} error /><PendingHint pending={pending} />
      </form>
    </Dialog>}
  </>;
}
