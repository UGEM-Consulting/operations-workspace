"use client";
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { CircleCheck, Circle, Clock, Link2, Mail } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/field';
import { ApiError, errorMessage, mutate } from '@/lib/client-api';
import { cn } from '@/lib/utils';
import { ResendCode, type EmailCodeSent } from './email-code';
import { GoogleMark, LINKING } from './google-sign-in';
import { SignInHeading } from './sign-in-frame';

/**
 * Section 71, the last and optional step of setting up an account (GoogleSetupOfferScreen, GoogleSetupOfferPhoneScreen,
 * GoogleSetupLinkedScreen, GoogleSetupWrongAccountScreen, GoogleSetupLateScreen). For 15 minutes after setup the API links
 * without asking for the password and code again; after that it asks, as Account security does.
 */
export interface GoogleSetup { state: 'OFFER' | 'LATE' | 'LINKED' | 'NONE'; email: string; twoStep: boolean; viaEmail: boolean; landingPage: string }

function Steps({ twoStep, googleDone }: { twoStep: boolean; googleDone: boolean }) {
  const steps: [string, boolean][] = [['Password', true], ...(twoStep ? [['Two-step', true] as [string, boolean]] : []), ['Google (optional)', googleDone]];
  return <ol aria-label="Setting up your account" className="mb-5 flex flex-wrap gap-x-4 gap-y-1 text-[13px] font-medium leading-5">
    {steps.map(([label, done]) => <li key={label} className={cn('flex items-center gap-1', done ? 'text-success' : 'font-semibold text-foreground')}>
      {done ? <CircleCheck aria-hidden="true" className="size-4" /> : <Circle aria-hidden="true" className="size-4" />}{label}{done && <span className="sr-only"> (done)</span>}
    </li>)}
  </ol>;
}

export function GoogleSetupStep({ setup, linked, wrong }: { setup: GoogleSetup; linked: boolean; wrong: boolean }) {
  const router = useRouter();
  const [pending, setPending] = useState(false), [error, setError] = useState('');
  const [password, setPassword] = useState(''), [code, setCode] = useState('');
  const [sent, setSent] = useState<EmailCodeSent | null>(null), [sentAt, setSentAt] = useState(0), [sending, setSending] = useState(false);
  const late = setup.state === 'LATE', email = setup.email;
  async function send() {
    setSending(true); setError('');
    try { setSent(await mutate<EmailCodeSent>('auth/mfa/email-code', 'POST')); setSentAt(Date.now()); }
    catch (failure) { setError(errorMessage(failure, 'The code could not be emailed.')); }
    finally { setSending(false); }
  }
  async function link() {
    setPending(true); setError('');
    try {
      const { url } = await mutate<{ url: string }>('auth/google/link', 'POST', late ? { password, ...(setup.twoStep ? { code: code.trim() } : {}), setup: true } : {});
      window.sessionStorage.setItem(LINKING, 'setup');
      window.location.assign(url);
    } catch (failure) {
      setPending(false);
      // The 15 minutes ran out while the page was open: it reloads as the form that asks for the password and code.
      if (failure instanceof ApiError && failure.reason?.code === 'SETUP_TIME_ENDED') { router.refresh(); return; }
      setError(errorMessage(failure, 'That didn’t work. Try again.'));
    }
  }
  const skip = <Button asChild size="lg" variant="ghost" className="w-full"><a href={setup.landingPage}>Skip for now</a></Button>;
  const failed = error && <p role="alert" className="text-sm text-destructive">{error}</p>;

  if (linked) return <div>
    <Steps twoStep={setup.twoStep} googleDone />
    <SignInHeading icon={CircleCheck} title="Google linked" description={<>Next time, choose <strong className="text-foreground">Sign in with Google</strong> on the sign-in page and pick {email}. Your password still works too.</>} />
    <div className="mt-6 space-y-3">
      <Button asChild size="lg" className="w-full"><a href={setup.landingPage}>Continue to the workspace</a></Button>
      <p className="text-[13px] text-muted-foreground">You can unlink it any time in Account security.</p>
    </div>
  </div>;

  if (late) return <div>
    <Steps twoStep={setup.twoStep} googleDone={false} />
    {wrong
      ? <SignInHeading icon={Mail} title={`Choose the Google account for ${email}`} description="You chose a different account in Google, so nothing was linked. Confirm it’s you again, then choose your company account." />
      : <SignInHeading icon={Clock} title="Confirm it’s you first" description="It’s been more than 15 minutes since you set up your account, so linking asks again, as Account security does." />}
    <form className="mt-6 space-y-4" onSubmit={event => { event.preventDefault(); void link(); }}>
      <Input id="setup-google-password" label="Workspace password" hint="The password you just set here, not your Google password." type="password" autoComplete="current-password" maxLength={128} value={password} onChange={event => setPassword(event.currentTarget.value)} />
      {setup.twoStep && <Input id="setup-google-code" label={setup.viaEmail ? 'Code we emailed you' : 'Code from your authenticator app'} hint="Your workspace two-step code, not one from Google. A recovery code works too." inputMode="text" autoComplete="one-time-code" maxLength={20} value={code} onChange={event => setCode(event.currentTarget.value)} />}
      {setup.twoStep && setup.viaEmail && (sent ? <ResendCode sent={sent} sentAt={sentAt} pending={sending} onResend={() => void send()} />
        : <Button type="button" variant="outline" disabled={sending} onClick={() => void send()}><Mail aria-hidden="true" className="size-4" />{sending ? 'Sending…' : 'Email me a code'}</Button>)}
      <Button type="submit" variant="outline" size="lg" className="w-full gap-3" disabled={pending || !password || (setup.twoStep && code.trim().length < 6)}><GoogleMark />{pending ? 'Opening Google…' : 'Continue to Google'}</Button>
      {failed}
      {skip}
    </form>
  </div>;

  return <div>
    <Steps twoStep={setup.twoStep} googleDone={false} />
    {wrong
      ? <SignInHeading icon={Mail} title={`Choose the Google account for ${email}`} description="You chose a different account in Google. Only your company account can be linked, so nothing was linked." />
      : <SignInHeading icon={Link2} title="Sign in with Google next time?" description={<>Your account is ready. Link your company Google account, <strong className="text-foreground">{email}</strong>, and you can sign in with it instead of typing your password.</>} />}
    <div className="mt-6 space-y-3">
      <Button type="button" variant="outline" size="lg" className="w-full gap-3" disabled={pending} onClick={() => void link()}><GoogleMark />{pending ? 'Opening Google…' : wrong ? 'Choose another Google account' : 'Link my Google account'}</Button>
      {failed}
      {skip}
      {wrong
        ? <p className="text-[13px] text-muted-foreground">In Google, use “Use another account” if {email} isn’t listed.</p>
        : <ul className="list-disc space-y-1 pl-5 text-[13px] leading-5 text-muted-foreground">
          <li>No password or code again: you just entered them.</li>
          <li>Google must show {email}. Any other account is refused and nothing is linked.</li>
          <li>{setup.twoStep ? 'Two-step verification still applies when you sign in, and your password keeps working.' : 'Your password keeps working.'}</li>
          <li>Skipped it? Link later in Account security.</li>
        </ul>}
    </div>
  </div>;
}
