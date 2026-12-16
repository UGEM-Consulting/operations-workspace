"use client";
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowLeft, ExternalLink, Unlink } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { DescriptionList } from '@/components/ui/description-list';
import { Dialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/field';
import { LocalTime } from '@/components/ui/local-time';
import { Badge } from '@/components/ui/status-badge';
import { ApiError, errorMessage, mutate } from '@/lib/client-api';
import { ResendCode, type EmailCodeSent } from './email-code';

/**
 * Section 71 part 1, Sign in with Google (GoogleSignInScreen, GoogleSignInRefusedScreen, GoogleLinkAccountScreen,
 * GoogleLinkConfirmScreen, GoogleLinkedAccountScreen). Staff only. The API keeps the attempt (state, nonce, PKCE) in the
 * session; the browser only goes to Google and comes back to /login/google with a one-time code.
 */
/** Set by Account security before it goes to Google to link, so the return page words a failure as linking (never secret). */
export const LINKING = 'google-linking';
/** The last step of setting up an account, which a failed link from it goes back to. */
const SETUP_STEP = '/login/link-google';
export interface GoogleStatus { available: boolean; linked: { email: string; emailDiffers: boolean; linkedAt: string; lastSignInAt: string | null } | null }

/** Google's mark, as its sign-in button guidelines show it. */
export function GoogleMark() {
  return <svg aria-hidden="true" viewBox="0 0 48 48" className="size-5 shrink-0">
    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/>
    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/>
    <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/>
    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>
  </svg>;
}

/**
 * The login page's button, above the password form (its children). Section 75, slice 4 (McGoogleSignInEmailScreen): when
 * more than one company's sign-in is on, it asks for the work email first, which picks the company's Google; the page
 * never says which companies are connected.
 */
export function GoogleSignInButton({ domain, emailFirst = false, children }: { domain: string | null; emailFirst?: boolean; children?: ReactNode }) {
  const [pending, setPending] = useState(false), [error, setError] = useState('');
  const [asking, setAsking] = useState(false), [email, setEmail] = useState('');
  async function start(work?: string) {
    // A sign-in, never a link: whatever an earlier link in this tab left is cleared before anything else.
    window.sessionStorage.removeItem(LINKING);
    setPending(true); setError('');
    try { const { url } = await mutate<{ url: string }>('auth/google/start', 'POST', work ? { email: work } : {}); window.location.assign(url); }
    catch (failure) {
      setPending(false);
      // A second company's sign-in was turned on after this page loaded: ask for the work email now.
      if (!work && failure instanceof ApiError && failure.reason?.code === 'EMAIL_FIRST') { setAsking(true); return; }
      setError(errorMessage(failure, 'Google sign-in isn’t available right now. Sign in with your password.'));
    }
  }
  if (asking) return <form className="mt-6 space-y-4" onSubmit={event => { event.preventDefault(); void start(email.trim()); }}>
    <div><h2 className="text-lg font-semibold">Sign in with Google</h2><p className="text-sm text-muted-foreground">Your work email decides which company’s Google you go to.</p></div>
    <Input id="google-work-email" label="Work email" type="email" autoComplete="email" inputMode="email" maxLength={254} required value={email} onChange={event => setEmail(event.currentTarget.value)} />
    <Button type="submit" size="lg" className="w-full" disabled={pending || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())}>{pending ? 'Opening Google…' : 'Continue to Google'}<ExternalLink aria-hidden="true" className="size-4" /></Button>
    <p className="text-center text-sm text-muted-foreground">Link your Google account first in Account security. If Google turns you away, sign in with your password.</p>
    {error && <p role="alert" className="text-center text-sm text-destructive">{error}</p>}
    <Button type="button" variant="ghost" size="lg" className="w-full" disabled={pending} onClick={() => { setAsking(false); setError(''); }}><ArrowLeft aria-hidden="true" className="size-4" />Back to sign in</Button>
  </form>;
  return <>
    <div className="mt-6 space-y-3">
      <Button type="button" variant="outline" size="lg" className="w-full gap-3" disabled={pending} onClick={() => emailFirst ? setAsking(true) : void start()}><GoogleMark />{pending ? 'Opening Google…' : 'Sign in with Google'}</Button>
      <p className="text-center text-[13px] leading-5 text-muted-foreground">Your company Google account{domain ? ` (@${domain})` : ''}, once you’ve linked it in Account security.</p>
      {error && <p role="alert" className="text-center text-sm text-destructive">{error}</p>}
      <div className="flex items-center gap-3 text-[13px] text-muted-foreground" aria-hidden="true"><span className="h-px flex-1 bg-border" />or with your password<span className="h-px flex-1 bg-border" /></div>
    </div>
    {children}
  </>;
}

const REFUSED_TITLE: Record<string, string> = { DOMAIN_OFF: 'Sign in with Google is turned off for your company', NOT_LINKED: 'This Google account isn’t linked to the workspace', INACTIVE: 'This account can’t sign in', OTHER_DOMAIN: 'Use your company Google account',
  EMAIL_DIFFERS: 'That’s a different Google account', EMAIL_NOT_VERIFIED: 'Google hasn’t verified this account' };

/** /login/google: Google sent the browser back. The code goes to the API once; the address bar is cleaned first. */
export function GoogleCallbackView() {
  const [state, setState] = useState<{ title: string; message: string; linking?: boolean; back?: string } | null>(null);
  const sent = useRef(false), router = useRouter();
  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    const query = new URLSearchParams(window.location.search);
    // The one-time code never stays in the address bar or the browser's history.
    window.history.replaceState(null, '', '/login/google');
    const code = query.get('code'), returned = query.get('state');
    // '1' from Account security, 'setup' from the last step of setting up an account (which a failure goes back to).
    const from = window.sessionStorage.getItem(LINKING);
    const linking = from === '1' || from === 'setup', setup = from === 'setup';
    window.sessionStorage.removeItem(LINKING);
    void (async () => {
      if (setup && (query.get('error') || !code || !returned)) { router.replace(SETUP_STEP); return; }
      if (query.get('error') || !code || !returned) {
        setState(linking ? { title: 'Linking Google was cancelled', message: 'Nothing was linked. You can try again from Account security.', linking }
          : { title: 'Google sign-in was cancelled', message: 'Nothing changed. Try again, or sign in with your password.' });
        return;
      }
      try {
        const result = await mutate<{ landingPage: string }>('auth/google/callback', 'POST', { code, state: returned });
        window.location.assign(result.landingPage);
      } catch (failure) {
        const reason = failure instanceof ApiError ? failure.reason?.code : undefined;
        // Setting up an account: choosing another Google account goes back to the step, which says which one to choose.
        if (setup && reason === 'EMAIL_DIFFERS') { router.replace(`${SETUP_STEP}?wrong=1`); return; }
        setState({ title: (reason && REFUSED_TITLE[reason]) ?? (linking ? 'Linking Google didn’t work' : 'Google sign-in didn’t work'),
          message: errorMessage(failure, linking ? 'Nothing was linked. Try again.' : 'Try again, or sign in with your password.'), linking: linking || reason === 'EMAIL_DIFFERS',
          back: setup ? SETUP_STEP : undefined });
      }
    })();
  }, [router]);
  if (!state) return <p role="status" className="mt-6 text-sm text-muted-foreground">Signing you in…</p>;
  return <div className="mt-6 space-y-4">
    <Alert tone="warning" title={state.title}><p>{state.message}</p>{!state.linking && <p className="mt-1">Signing in with Google never creates an account.</p>}</Alert>
    <Button asChild size="lg" className="w-full"><a href={state.back ?? (state.linking ? '/account/security' : '/login')}>{state.back ? 'Back' : state.linking ? 'Back to Account security' : 'Back to sign in'}</a></Button>
  </div>;
}

/** Account security: link or unlink their own company Google account. */
export function GoogleAccountCard({ status, email, codeNeeded, viaEmail, justLinked }: { status: GoogleStatus; email: string; codeNeeded: boolean; viaEmail: boolean; justLinked: boolean }) {
  const router = useRouter();
  const [linking, setLinking] = useState(false), [unlinking, setUnlinking] = useState(false), [pending, setPending] = useState(false), [error, setError] = useState('');
  const [password, setPassword] = useState(''), [code, setCode] = useState('');
  const [sent, setSent] = useState<EmailCodeSent | null>(null), [sentAt, setSentAt] = useState(0), [sending, setSending] = useState(false);
  async function send() {
    setSending(true); setError('');
    try { setSent(await mutate<EmailCodeSent>('auth/mfa/email-code', 'POST')); setSentAt(Date.now()); }
    catch (failure) { setError(errorMessage(failure, 'The code could not be emailed.')); }
    finally { setSending(false); }
  }
  function open() { setPassword(''); setCode(''); setError(''); setSent(null); setLinking(true); if (codeNeeded && viaEmail) void send(); }
  async function link() {
    setPending(true); setError('');
    try {
      const { url } = await mutate<{ url: string }>('auth/google/link', 'POST', { password, ...(codeNeeded ? { code: code.trim() } : {}) });
      window.sessionStorage.setItem(LINKING, '1');
      window.location.assign(url);
    }
    catch (failure) { setError(errorMessage(failure, 'That didn’t work. Try again.')); setPending(false); }
  }
  async function unlink() {
    setPending(true); setError('');
    try { await mutate('auth/google/unlink', 'POST', {}); setUnlinking(false); router.refresh(); }
    catch (failure) { setError(errorMessage(failure, 'That didn’t work. Try again.')); }
    finally { setPending(false); }
  }
  if (!status.available && !status.linked) return null;
  const linked = status.linked;
  return <Card>
    <CardHeader title="Sign in with Google" description={linked ? 'Your company Google account can sign you in. Two-step verification still applies.' : `Link your company Google account to sign in with it. Only ${email}; two-step verification still applies.`}
      actions={<Badge label={linked ? 'Linked' : 'Not linked'} tone={linked ? 'success' : 'neutral'} />} />
    <CardBody className="space-y-4">
      {justLinked && linked && <Alert tone="success" title="Google linked">You can now sign in with Google. Your other devices were signed out.</Alert>}
      {linked ? <>
        <DescriptionList layout="rows" items={[{ label: 'Google account', value: linked.email }, { label: 'Linked', value: <LocalTime iso={linked.linkedAt} /> },
          { label: 'Last used', value: linked.lastSignInAt ? <LocalTime iso={linked.lastSignInAt} /> : 'Not yet' }, { label: 'Password sign-in', value: 'Still on' }]} />
        {linked.emailDiffers && <Alert tone="info" title="Its email changed in Google">It still signs you in: Google’s account number didn’t change.</Alert>}
        {!status.available && <Alert tone="info" title="Sign in with Google is turned off">An administrator turned it off; sign in with your password meanwhile.</Alert>}
        <div><Button variant="outline" onClick={() => { setError(''); setUnlinking(true); }}><Unlink aria-hidden="true" className="size-4" />Unlink Google</Button></div>
        <p className="text-[13px] text-muted-foreground">Unlinking signs you out on other devices, as a password change does. You can link again.</p>
      </> : <>
        <div className="max-w-xs"><Button variant="outline" className="w-full gap-3" onClick={open}><GoogleMark />Link my Google account</Button></div>
        <p className="text-[13px] text-muted-foreground">First you confirm it’s you with your workspace password{codeNeeded ? ' and two-step code' : ''} (not Google’s). Then Google asks you to choose {email}. Linking signs you out on other devices.</p>
      </>}
    </CardBody>
    {linking && <Dialog open size="sm" onClose={() => setLinking(false)} busy={pending} title="Link your Google account" description="First confirm it’s you with what you use to sign in here. Google asks for its own password afterwards, if it needs to."
      actions={<Button disabled={pending || !password || (codeNeeded && code.trim().length < 6)} onClick={() => void link()}>{pending ? 'Opening Google…' : 'Continue to Google'}<ExternalLink aria-hidden="true" className="size-4" /></Button>}>
      <div className="space-y-3">
        <Input id="google-password" label="Workspace password" hint="The password you sign in here with, not your Google password." type="password" autoComplete="current-password" maxLength={128} value={password} onChange={event => setPassword(event.currentTarget.value)} />
        {codeNeeded && <Input id="google-code" label={viaEmail ? 'Code we emailed you' : 'Code from your authenticator app'} hint="Your workspace two-step code, not one from Google. A recovery code works too." inputMode="text" autoComplete="one-time-code" maxLength={20} value={code} onChange={event => setCode(event.currentTarget.value)} />}
        {codeNeeded && viaEmail && sent && <ResendCode sent={sent} sentAt={sentAt} pending={sending} onResend={() => void send()} />}
        <p className="text-[13px] text-muted-foreground">Google must show {email}. Any other account is refused and nothing is linked.</p>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </div>
    </Dialog>}
    {unlinking && <Dialog open size="sm" onClose={() => setUnlinking(false)} busy={pending} title="Unlink Google?" description="You’ll sign in with your password. Your other devices are signed out."
      actions={<Button variant="destructive" disabled={pending} onClick={() => void unlink()}>{pending ? 'Unlinking…' : 'Unlink Google'}</Button>}>
      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : <p className="text-sm text-muted-foreground">You can link it again later.</p>}
    </Dialog>}
  </Card>;
}
