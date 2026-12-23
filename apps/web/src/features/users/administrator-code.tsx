'use client';
import { useState } from 'react';
import Link from 'next/link';
import { Input } from '@/components/ui/field';
import { LocalTime } from '@/components/ui/local-time';
import { ApiError, errorMessage } from '@/lib/client-api';
import { Refusal, unanswered } from './refusal';

const CODE_ID = 'administrator-code';
/** Focused and selected, so typing replaces the code that didn't work. */
const focus = () => requestAnimationFrame(() => (document.getElementById(CODE_ID) as HTMLInputElement | null)?.select());
/**
 * Section 92 slice 4: your own authenticator code before an administrator's account changes. told: whether any administrator gets the
 * Telegram message; undefined from an API without slice 4, which would refuse a code, so nothing is asked.
 */
export function useAdministratorCode(administrator: boolean, told: boolean | undefined) {
  const asked = administrator && told !== undefined;
  const [value, setValue] = useState(''), [error, setError] = useState(''), [usedUp, setUsedUp] = useState<ApiError | null>(null);
  return {
    asked, told, value, error, usedUp,
    change: (typed: string) => { setValue(typed.replace(/\D/g, '').slice(0, 6)); setError(''); },
    /** What to send with the change. */
    body: asked ? { code: value } : {},
    /** False when the field isn't filled in: it says so, with the focus on it. */
    ready() {
      if (!asked || value.length === 6) return true;
      setError('Enter the 6-digit code from your own authenticator app.'); focus();
      return false;
    },
    /** True when a refusal was about the code, so it is shown here and nowhere else. A lost answer may have used the code up. */
    refused(failure: unknown) {
      if (unanswered(failure)) setValue('');
      const code = failure instanceof ApiError ? failure.reason?.code : undefined;
      if (code === 'CODE_WRONG') { setError(errorMessage(failure)); focus(); return true; }
      if (code === 'CODES_USED_UP') { setUsedUp(failure as ApiError); return true; }
      return false;
    },
  };
}
export type AdministratorCode = ReturnType<typeof useAdministratorCode>;

/** Last in the dialog: who is told, then the code. */
export function AdministratorCodeField({ code }: { code: AdministratorCode }) {
  if (!code.asked) return null;
  return <><p>{code.told ? 'Administrators who connected Telegram get a message.' : 'Nobody gets a message about this: no administrator has connected Telegram.'}</p>
    <div className="space-y-2">
      <Input id={CODE_ID} label="Your authenticator code" hint="From your own app, not theirs. A recovery code doesn’t work here." error={code.error || undefined} value={code.value} onChange={event => code.change(event.currentTarget.value)}
        inputMode="numeric" autoComplete="one-time-code" maxLength={6} width="full" />
      <p>Lost your app? <Link href="/account/security" className="font-medium underline">Replace it in Account security</Link></p>
    </div></>;
}
/** Too many wrong codes of yours: instead of the rest of the dialog, which then has only Close. */
export function CodesUsedUp({ code, nothing }: { code: AdministratorCode; /** That nothing was changed, or empty when an earlier answer was lost. */ nothing: string }) {
  const { usedUp } = code;
  return <Refusal error={usedUp} title={usedUp?.reason?.title ?? 'Too many incorrect codes'}>Try again {usedUp?.reason?.since ? <>after <LocalTime iso={usedUp.reason.since} format="time" /></> : 'later'}. {nothing}</Refusal>;
}
