'use client';
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Clock, UserPlus } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { CopyButton } from '@/components/ui/copy-button';
import { Input } from '@/components/ui/field';
import { PendingHint } from '@/components/ui/pending-hint';
import { useLeaveWarning } from '@/components/shell-context';
import { roleLabel } from '@/components/ui/status-badge';
import { SignInHeading } from '@/features/auth/sign-in-frame';
import { ApiError, mutate } from '@/lib/client-api';
import { PASSWORD_RULE } from '@/features/auth/password-rule';
import { afterOpening, afterSending, aRole, CHECK_IT, FIELDS, newCode, NOT_SENT, shownCode, wrongFields, type Answer, type Failure, type SignUpDetails, type SignUpField } from './sign-up-words';

// The link is /sign-up#<secret>: browsers never send that part to a server, and it leaves the address bar at once. It is held in memory
// only, so a refreshed page asks for the whole link again. Opening another link in the same tab only changes the part after the #.
let captured = '';
function readFragment() {
  if (window.location.hash) captured = window.location.hash.slice(1);
  return captured;
}
const clearAddress = () => { if (window.location.hash) window.history.replaceState(null, '', window.location.pathname); };
function subscribe(changed: () => void) {
  const opened = () => { readFragment(); clearAddress(); changed(); };
  window.addEventListener('hashchange', opened);
  return () => window.removeEventListener('hashchange', opened);
}

/** Section 104 (SignUpLinkOpenScreen and the screens after it): a new staff member types their own details, and gets a code to give their administrator. */
export function SignUpPage() {
  const token = useSyncExternalStore(subscribe, readFragment, () => null);
  useEffect(clearAddress, []);
  if (token === null) return <Checking />;
  if (!/^[a-f0-9]{64}$/.test(token)) return <Incomplete />;
  return <OneLink key={token} token={token} />;
}

const SAID: Record<Answer, { title: string; text: string }> = {
  waiting: { title: 'Waiting for approval', text: 'Someone signed up with this link. If it was you, send your code to the person who gave you the link. If it wasn’t you, or you lost the code, tell them now: they can share a new link.' },
  used: { title: 'Someone already signed up with this link', text: 'What you just typed wasn’t sent. Tell the person who gave you the link now: they can share a new one.' },
  approved: { title: 'This sign-up is approved', text: 'If you signed up, sign in with the email in your administrator’s message and the password you chose. If you didn’t, tell your administrator now.' },
  ended: { title: 'This link doesn’t work any more', text: 'Ask the person who sent it for a new one.' },
  incomplete: { title: 'Open the whole link again', text: 'Go back to the message and open the link from there. If you already signed up, it says if you’re approved.' },
  tooMany: { title: 'Too many tries', text: 'Try again in 15 minutes. This didn’t use up your link.' },
  notReady: { title: 'Not ready yet', text: 'Try again in a few minutes. This didn’t use up your link.' },
};
type View = { kind: 'checking' } | { kind: 'form'; role: string } | { kind: 'lost'; role: string } | { kind: 'sent' } | { kind: Answer };
const failureOf = (error: unknown): Failure | null => error instanceof ApiError ? error : null;

/** What the link's page shows first. */
async function openLink(token: string): Promise<View> {
  try {
    const { state, role } = await mutate<{ state: string; role?: string }>('sign-up/open', 'POST', { token });
    return state === 'OPEN' && role ? { kind: 'form', role } : { kind: state === 'WAITING' ? 'waiting' : state === 'APPROVED' ? 'approved' : 'notReady' };
  } catch (error) { return { kind: afterOpening(failureOf(error)) }; }
}

function OneLink({ token }: { token: string }) {
  const [view, setView] = useState<View>({ kind: 'checking' });
  const [tries, setTries] = useState(0), [typing, setTyping] = useState(false), [copied, setCopied] = useState(false), [retrying, setRetrying] = useState(false);
  const [pending, setPending] = useState(false), [trouble, setTrouble] = useState<{ title: string; text: string } | null>(null);
  const [errors, setErrors] = useState<Partial<Record<SignUpField, string>>>({});
  // Made once and sent with the details, so they still have it when the answer is lost, and sending again is known to be the same.
  const [code] = useState(newCode), [sent, setSent] = useState<SignUpDetails | null>(null), sending = useRef(false);
  // The field a refusal is about, when it brings them back to the form.
  const wrong = useRef<SignUpField | null>(null), heading = useRef<HTMLHeadingElement>(null), form = useRef<HTMLFormElement>(null);

  useEffect(() => {
    let here = true;
    void openLink(token).then(next => { if (here) { setRetrying(false); setView(next); } });
    return () => { here = false; };
  }, [token, tries]);
  // Every answer is a new view, the same one again too, so Try again is answered aloud either way.
  useEffect(() => {
    if (view.kind === 'checking') return;
    const field = wrong.current && form.current?.querySelector<HTMLInputElement>(`[name="${wrong.current}"]`);
    wrong.current = null; (field || heading.current)?.focus();
  }, [view]);
  useLeaveWarning((view.kind === 'form' && typing) || view.kind === 'lost' || (view.kind === 'sent' && !copied),
    view.kind === 'sent' ? 'Leave without copying your code? It can’t be shown again.' : view.kind === 'lost' ? 'Leave without your code? You may already be signed up. Press Send again to get your code.' : 'Leave without signing up? What you typed will be lost.');

  async function send(details: SignUpDetails) {
    if (sending.current) return;
    sending.current = true; setPending(true); setTrouble(null); setSent(details);
    // Offline before anything left: it certainly wasn't sent.
    const offline = !navigator.onLine;
    try {
      if (offline) throw new ApiError(NOT_SENT, 'request');
      await mutate<{ state: string }>('sign-up/send', 'POST', { token, ...details, code });
      setView({ kind: 'sent' });
    } catch (error) {
      const next = afterSending(failureOf(error), view.kind === 'lost'), role = 'role' in view ? view.role : '';
      if ('answer' in next) setView({ kind: next.answer });
      else if ('lost' in next) setView({ kind: 'lost', role });
      else if ('trouble' in next) setTrouble(next.trouble);
      else {
        // Nothing was saved: the form again, with what they typed.
        const first = FIELDS.find(field => next.form[field]);
        if (!first) setTrouble(CHECK_IT);
        if (view.kind === 'lost') { wrong.current = first ?? null; setErrors(next.form); setView({ kind: 'form', role }); } else show(next.form);
      }
    } finally { sending.current = false; setPending(false); }
  }
  function show(wrong: Partial<Record<SignUpField, string>>) {
    setErrors(wrong);
    const first = FIELDS.find(field => wrong[field]);
    // After the error renders, so it is read with its field.
    if (first) setTimeout(() => form.current?.querySelector<HTMLInputElement>(`[name="${first}"]`)?.focus(), 0);
    return !!first;
  }
  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget), text = (name: string) => String(data.get(name) ?? '');
    const details = { firstName: text('firstName').trim(), lastName: text('lastName').trim(), email: text('email').trim(), password: text('password') };
    setTrouble(null);
    if (!show(wrongFields(details, text('confirm')))) void send(details);
  }
  const line = trouble && <Alert tone="warning" role="alert" title={trouble.title}><p>{trouble.text}</p></Alert>;

  if (view.kind === 'checking') return <Checking />;
  if (view.kind === 'form') return <>
    <SignInHeading headingRef={heading} icon={UserPlus} title="Sign up for UGEM Workspace" description={`This link is for ${aRole(roleLabel(view.role))}. An administrator approves your sign-up before you can sign in.`} />
    <form ref={form} onSubmit={submit} onChange={() => setTyping(true)} noValidate className="mt-5 space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Input label="First name" name="firstName" defaultValue={sent?.firstName} autoComplete="given-name" required maxLength={100} width="full" error={errors.firstName} />
        <Input label="Last name" name="lastName" defaultValue={sent?.lastName} autoComplete="family-name" required maxLength={100} width="full" error={errors.lastName} />
      </div>
      <Input label="Work email" name="email" type="email" defaultValue={sent?.email} autoComplete="username" autoCapitalize="none" spellCheck={false} required maxLength={254} width="full"
        hint="You’ll sign in with it. No work email yet? Ask the person who sent the link which one to use." error={errors.email} />
      <Input label="Password" name="password" type="password" defaultValue={sent?.password} autoComplete="new-password" required maxLength={128} width="full" hint={PASSWORD_RULE} error={errors.password} />
      <Input label="Confirm password" name="confirm" type="password" defaultValue={sent?.password} autoComplete="new-password" required maxLength={128} width="full" error={errors.confirm} />
      {line}
      {/* Never disabled while it sends, or it would lose the focus. */}
      <Button type="submit" size="lg" aria-disabled={pending} className="w-full">{pending ? 'Sending…' : 'Send for approval'}</Button>
      <PendingHint pending={pending} />
    </form>
  </>;
  if (view.kind === 'lost' && sent) return <>
    <SignInHeading headingRef={heading} icon={UserPlus} title="We don’t know if it was sent" description="The connection was lost. Send it again: if it already arrived, it isn’t sent twice." />
    <div className="mt-5 space-y-4">
      <Kept title="What you typed">{sent.firstName} {sent.lastName}, {sent.email}, and your password</Kept>
      {line}
      <Button size="lg" aria-disabled={pending} className="w-full" onClick={() => void send(sent)}>{pending ? 'Sending…' : 'Send again'}</Button>
      <PendingHint pending={pending} />
    </div>
  </>;
  if (view.kind === 'sent' && sent) return <>
    <SignInHeading headingRef={heading} icon={Clock} title="Send your code" description="You’re signed up and waiting for approval. Send this code to the person who gave you the link, so they know it’s you." />
    <div className="mt-5 space-y-4">
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border bg-card p-4 max-sm:[&_button]:min-h-10">
          <p className="text-2xl font-semibold tabular-nums tracking-wider"><span aria-hidden="true">{shownCode(code)}</span><span className="sr-only select-none">Your code: {code.split('').join(' ')}</span></p>
          <CopyButton text={shownCode(code)} label="Copy code" size="sm" onCopied={() => setCopied(true)} />
        </div>
        <p className="text-sm text-muted-foreground">The code is shown only now. Copy it before you close this page.</p>
      </div>
      <Kept title="You signed up with">{sent.email}. If it’s wrong, tell the person who gave you the link.</Kept>
      <p className="text-sm text-muted-foreground">They’ll tell you when you can sign in.</p>
    </div>
  </>;
  const answer = view.kind as Answer;
  return <Said {...SAID[answer]} headingRef={heading}>
    {answer === 'approved' && <Button asChild size="lg" className="w-full"><a href="/login">Go to sign in</a></Button>}
    {(answer === 'tooMany' || answer === 'notReady') && <div className="space-y-4">
      {/* Stays while it tries, so it keeps the focus. */}
      <Button size="lg" variant="outline" className="w-full" aria-disabled={retrying} onClick={() => { if (!retrying) { setRetrying(true); setTries(tries + 1); } }}>{retrying ? 'Trying…' : 'Try again'}</Button>
      <PendingHint pending={retrying} />
    </div>}
  </Said>;
}

const Checking = () => <div role="status"><SignInHeading title="Checking your link…" description="This can take up to a minute." /></div>;
function Incomplete() {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, []);
  return <Said {...SAID.incomplete} headingRef={heading} />;
}
function Said({ title, text, headingRef, children }: { title: string; text: string; headingRef?: React.Ref<HTMLHeadingElement>; children?: ReactNode }) {
  return <><SignInHeading headingRef={headingRef} title={title} description={text} />{children && <div className="mt-6">{children}</div>}</>;
}
function Kept({ title, children }: { title: string; children: ReactNode }) {
  return <div className="rounded-md border bg-muted px-4 py-3 text-sm"><p className="font-semibold">{title}</p><p className="break-words text-muted-foreground">{children}</p></div>;
}
