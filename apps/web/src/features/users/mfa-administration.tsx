'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Notice } from '@/components/ui/alert';
import { Select } from '@/components/ui/field';
import { useToast } from '@/components/ui/toast';
import { mutate } from '@/lib/client-api';
const policies = [{ value: 'ADMINS', label: 'Administrators only' }, { value: 'ALL_STAFF', label: 'All staff' }];

/**
 * Settings › Sign-in (section 78): who must use two-step verification. Each person's reset and Google link moved to Admin ›
 * Security › People. Administrators never see authenticator secrets or recovery codes.
 */
export function MfaPolicyCard({ policy, security }: { policy: string; security: boolean }) {
  const router = useRouter(), toast = useToast();
  const [pending, setPending] = useState(false), [error, setError] = useState('');
  async function savePolicy(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const mfaRequiredFor = String(new FormData(event.currentTarget).get('mfaRequiredFor'));
    setPending(true); setError('');
    try {
      await mutate('settings/security', 'PATCH', { mfaRequiredFor });
      toast({ title: 'Requirement saved', description: mfaRequiredFor === 'ALL_STAFF'
        ? 'All staff must now use two-step verification. Anyone not yet verified is asked to set it up at their next request.' : 'Two-step verification is now required for administrators only.' });
      router.refresh();
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Request failed'); }
    finally { setPending(false); }
  }
  return <Card>
    <CardHeader title="Two-step verification" description="A code from an app or an email, after the password. Administrators always need it; everyone else can turn it on in Account security." />
    <div className="space-y-4 p-4 sm:p-5">
      <form onSubmit={event => void savePolicy(event)} className="flex flex-wrap items-end gap-3">
        <Select label="Required for" name="mfaRequiredFor" defaultValue={policy} width="md" options={policies} />
        <Button type="submit" variant="outline" disabled={pending}>{pending ? 'Saving…' : 'Save requirement'}</Button>
      </form>
      <Notice message={error} error />
      {security && <p className="text-sm text-muted-foreground">To reset someone’s two-step verification or unlink their Google, use <Link href="/staff-security" className="text-foreground underline underline-offset-4">Security › People</Link>.</p>}
    </div>
  </Card>;
}
