'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { RadioGroup, Select } from '@/components/ui/field';
import { errorMessage, mutate } from '@/lib/client-api';

/**
 * Section 62 (ReportsLeavingReasonScreen): whose decision leaving was and the main reason, for Reports, beside the free-text
 * reason. Both start with nothing chosen and are required, so a reason is never recorded by default; Not known is there for
 * anyone who doesn't know. An older API doesn't send leftDecision, and the page then asks neither.
 */
export const DECISION_LABELS: Record<string, string> = { THEM: 'They chose to leave', COMPANY: 'The company ended it', UNKNOWN: 'Not known' };
export const CATEGORY_LABELS: Record<string, string> = { JOB: 'Another job', PAY: 'Pay or schedule', PERSONAL: 'Personal or family', MOVED: 'Moving away', ROLE: 'Didn’t suit the role', OTHER: 'Something else', UNKNOWN: 'Not known' };
/** "They chose to leave · Another job", or null when neither was chosen. */
export function leavingReasonText(decision?: string | null, category?: string | null) {
  const parts = [decision ? DECISION_LABELS[decision] : null, category ? CATEGORY_LABELS[category] : null].filter(Boolean);
  return parts.length ? parts.join(' · ') : null;
}
export function LeavingReasonFields({ decision, category }: { decision?: string | null; category?: string | null }) {
  return <>
    <RadioGroup name="leftDecision" label="Whose decision was it?" defaultValue={decision ?? undefined} options={Object.entries(DECISION_LABELS).map(([value, label]) => ({ value, label }))} />
    <Select id="left-category" name="leftCategory" label="Main reason" required width="full" placeholder="Choose a reason" defaultValue={category ?? ''}
      hint="Used in Reports to break down turnover. Pick the closest one, or Not known." options={Object.entries(CATEGORY_LABELS).map(([value, label]) => ({ value, label }))} />
  </>;
}
/** What the leave form sends: both, or a message when one is missing. */
export function readLeavingReason(form: Record<string, string>): { leftDecision: string; leftCategory: string } | string {
  if (!form.leftDecision) return 'Choose whose decision it was, or Not known.';
  if (!form.leftCategory) return 'Choose the main reason, or Not known.';
  return { leftDecision: form.leftDecision, leftCategory: form.leftCategory };
}
/** More actions › Leaving reason: set or change it later, for someone on notice or who left. */
export function LeavingReasonDialog({ memberId, version, name, decision, category, onClose }: { memberId: string; version: number; name: string; decision?: string | null; category?: string | null; onClose: () => void }) {
  const router = useRouter();
  const [pending, setPending] = useState(false), [error, setError] = useState('');
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>, reason = readLeavingReason(form);
    if (typeof reason === 'string') { setError(reason); return; }
    setPending(true); setError('');
    try {
      await mutate(`dispatch/members/${memberId}/leaving-reason`, 'POST', { version, decision: reason.leftDecision, category: reason.leftCategory });
      onClose(); router.refresh();
    } catch (caught) { setError(errorMessage(caught)); setPending(false); }
  }
  return <Dialog open onClose={onClose} busy={pending} title={`${name}’s leaving reason`} description="Used in Reports. The details they left for stay as written."
    actions={<Button type="submit" form="leaving-reason">{pending ? 'Saving…' : 'Save'}</Button>}>
    <form id="leaving-reason" onSubmit={submit} className="space-y-4">
      <LeavingReasonFields decision={decision} category={category} />
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
    </form>
  </Dialog>;
}
