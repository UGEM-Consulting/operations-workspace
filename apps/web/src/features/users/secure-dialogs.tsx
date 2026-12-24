'use client';
import { useEffect, useState, type ReactNode } from 'react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Checkbox } from '@/components/ui/field';
import { LocalTime } from '@/components/ui/local-time';
import { waysInSchema, type WaysIn } from '@/lib/api-schemas';
import { ApiError, errorMessage, mutate, readApi } from '@/lib/client-api';
import { AdministratorCodeField, CodesUsedUp, useAdministratorCode } from './administrator-code';
import type { ReadyPassword } from './password-ready-dialog';
import { codeNeeded, Refusal, unanswered } from './refusal';
import { backInWords, doneLine, keepOf, mayGetBackIn, resetDoneLine, resetFor, type Secured } from './secure-words';

export interface SecurePerson { id: string; firstName: string; lastName: string; email: string; method: string | null; devices: number; /** Two-step verification is required for them. */ required: boolean; role: string }
/** told: whether an administrator gets the Telegram message (section 92 slice 4); undefined from an older API, which asks no code. */
interface Told { told: boolean | undefined }
const isAdministrator = (person: SecurePerson) => person.role === 'SYSTEM_ADMIN';
const full = (person: SecurePerson) => `${person.firstName} ${person.lastName}`;
const CHANGE: Record<string, string> = { GOOGLE_LINKED: 'Google account linked', TELEGRAM_CONNECTED: 'Telegram connected', MFA_ENROLLED: 'Two-step verification set up',
  MFA_AUTHENTICATOR_REPLACED: 'New authenticator', MFA_RECOVERY_CODE_USED: 'Recovery code used', MFA_RECOVERY_CODES_REGENERATED: 'New recovery codes' };

/** Another administrator made a password in the last 10 minutes (409 PASSWORD_JUST_MADE). */
export const justMade = (error: unknown) => error instanceof ApiError && error.reason?.code === 'PASSWORD_JUST_MADE' ? error.reason : null;
export function JustMade({ error }: { error: ApiError }) {
  return <Refusal error={error} tone="warning" title={<>{error.reason?.title ?? 'Someone else made a new password'}{error.reason?.since && <> at <LocalTime iso={error.reason.since} format="time" /></>}</>}>{error.message}</Refusal>;
}
export function Box({ title, children }: { title: string; children: ReactNode }) {
  return <div className="space-y-2 rounded-md bg-muted p-4"><h3 className="font-semibold">{title}</h3><ul className="list-disc space-y-1 pl-5">{children}</ul></div>;
}

/** Section 92, SecureAccountScreen: closes every way into someone's account. The person is read again when it opens. */
export function SecureAccountDialog({ person, told, onClose, onSecured, onReload }: Told & { person: SecurePerson; onClose: () => void; onSecured: (ready: ReadyPassword) => void; onReload: () => void }) {
  const [ways, setWays] = useState<WaysIn | null>(null), [reading, setReading] = useState(0);
  const [remove, setRemove] = useState({ google: true, telegram: true, twoStep: false });
  const [pending, setPending] = useState(false), [error, setError] = useState<unknown>(null);
  // Once a try was refused for another's new password, or its answer was lost, the button says it is done again.
  const [again, setAgain] = useState(false), [lostOnce, setLostOnce] = useState(false);
  const code = useAdministratorCode(isAdministrator(person), told);
  useEffect(() => {
    let current = true;
    readApi<unknown>(`users/${person.id}/ways-in`).then(answer => {
      if (!current) return;
      const read = waysInSchema.parse(answer);
      setWays(read); setError(null); setRemove({ google: true, telegram: true, twoStep: read.twoStepRecent });
    }).catch((failure: unknown) => { if (current) setError(failure); });
    return () => { current = false; };
  }, [person.id, reading]);
  async function secure() {
    if (!ways || pending || !code.ready()) return;
    setPending(true);
    try {
      const result = await mutate<{ generatedPassword: string; email: string; done: Secured }>(`users/${person.id}/secure`, 'POST', { keep: keepOf(ways, remove), ...(justMade(error) ? { again: true } : {}), ...code.body });
      onSecured({ kind: 'secured', name: full(person), firstName: person.firstName, email: result.email, password: result.generatedPassword, done: doneLine(result.done) });
    } catch (failure) {
      if (!code.refused(failure)) setError(failure);
      setLostOnce(value => value || unanswered(failure)); setAgain(value => value || unanswered(failure) || !!justMade(failure)); setPending(false);
    }
  }
  const made = justMade(error), reload = codeNeeded(error);
  const off = error instanceof ApiError && error.reason?.code === 'ACCOUNT_OFF' ? error.reason : ways && ways.status !== 'ACTIVE' ? { title: 'This account is off, so nobody can sign in to it' } : null;
  // The page behind may be out of date once an answer was lost or someone else made a password: closing reads it again, so the history says whether it worked.
  // Wherever Reload is offered the page is out of date, so closing reloads it too: the same in every dialog here.
  const close = again || off || reload ? onReload : onClose;
  const who = person.firstName, lost = !!ways && unanswered(error);
  const shown = ways && !off && !reload, first = shown && !lost && !made;
  const actions = code.usedUp ? undefined : off || reload ? <Button type="button" onClick={onReload}>Reload</Button>
    : !ways && error ? <Button type="button" onClick={event => { event.currentTarget.closest('[role="dialog"],dialog')?.querySelector<HTMLElement>('h2')?.focus(); setError(null); setReading(count => count + 1); }}>Try again</Button>
      : <Button type="button" variant="destructive" disabled={!ways || pending} onClick={() => void secure()}>{pending ? 'Securing…' : again ? 'Secure again' : 'Secure account'}</Button>;
  return <Dialog open tone="danger" onClose={close} busy={pending} protectChanges={false} focusTitle title={`Secure ${full(person)}’s account?`} closeLabel={code.usedUp ? 'Close' : undefined}
    description={`Use this when someone else may be in it.${first && !code.usedUp ? ` ${who} can’t work until you give them the new password.` : ''}`} actions={actions}>
    {code.usedUp ? <div className="text-sm"><CodesUsedUp code={code} nothing={lostOnce ? '' : `Nothing was changed for ${full(person)}.`} /></div> : <div className="space-y-4 text-sm">
      {off ? <Refusal error={off} title={off.title}>Reload to see it as it is now.</Refusal>
        : lost ? <Refusal error={error} title="We don’t know if it worked">The connection was lost. The password may already be changed, and it can’t be shown again. Secure the account again to get one that works.</Refusal>
          : made ? <JustMade error={error as ApiError} />
            : error ? <Refusal error={error}>{ways ? errorMessage(error) : 'Their Google, Telegram and two-step verification couldn’t be read. Nothing was changed.'}</Refusal> : null}
      <p role="status" className={ways ? 'sr-only' : 'text-muted-foreground'}>{ways ? 'Their account is read.' : error ? '' : 'Reading their account…'}</p>
      {first && <>
        <Box title="This always happens">
          <li>A new password is made. You see it once.</li>
          <li>{who} is signed out everywhere, and trusted devices are forgotten.</li>
          <li>Locks from wrong codes or passwords end.</li>
          {ways.signature && <li>Their saved signature is deleted. They can save it again.</li>}
        </Box>
        {ways.changes.length ? <Box title="Google, Telegram and two-step changes in the last 7 days">
          {ways.changes.map(change => <li key={change.type + change.at}>{CHANGE[change.type] ?? 'Recorded'}, <LocalTime iso={change.at} /></li>)}</Box>
          : <p className="text-muted-foreground">No Google, Telegram or two-step changes in the last 7 days.</p>}
      </>}
      {shown && (ways.google || ways.telegram || ways.twoStep) && <fieldset className="space-y-3 rounded-md border p-4"><legend className="float-left mb-3 w-full font-semibold">Also</legend>
        {ways.google && <Checkbox className="clear-both" label="Unlink Google" checked={remove.google} onChange={event => setRemove({ ...remove, google: event.currentTarget.checked })}
          description={<>Linked <LocalTime iso={ways.google} format="monthDay" />. Google signs in without the workspace password. They can link it again.</>} />}
        {ways.telegram && <Checkbox className="clear-both" label="Disconnect Telegram" checked={remove.telegram} onChange={event => setRemove({ ...remove, telegram: event.currentTarget.checked })}
          description={<>Connected <LocalTime iso={ways.telegram} format="monthDay" />. Whoever connected it gets the workspace’s alerts. They can connect it again.</>} />}
        {ways.twoStep && <Checkbox className="clear-both" label="Reset two-step verification" checked={remove.twoStep} onChange={event => setRemove({ ...remove, twoStep: event.currentTarget.checked })}
          description={<>{ways.twoStepRecent ? <>Changed <LocalTime iso={ways.twoStep} format="monthDay" />. Someone else may have set it up, or have the recovery codes.</>
            : `Tick this if ${who} lost their phone, or someone may have their recovery codes.`} {person.required ? 'They set it up again when they sign in.' : 'They sign in without a code until they turn it on again.'}</>} />}
      </fieldset>}
      {first && <p>This doesn’t change {who}’s Google password. Secure the account now. Then reset their Google password before you give them the new workspace password.</p>}
      {first && isAdministrator(person) && <p>{who} is an administrator. Afterwards, check what they changed: See history in their menu, the history of the checklists on IT tasks, and the Claude settings, Telegram and Keeping records pages.</p>}
      {shown && <AdministratorCodeField code={code} leaves={!!ways.telegram && remove.telegram} onEnter={() => void secure()} />}
    </div>}
  </Dialog>;
}

/** Section 92, SecureSignOutScreen: for a lost or stolen computer. No tick to say you spoke to them: it can't wait. */
export function SignOutDialog({ person, told, google, onClose, onDone, onSecure, onReload }: Told & { person: SecurePerson; google: boolean | null; onClose: () => void; onDone: (devices: number) => void; onSecure: () => void; onReload: () => void }) {
  const [pending, setPending] = useState(false), [error, setError] = useState<unknown>(null), [lost, setLost] = useState(false);
  const code = useAdministratorCode(isAdministrator(person), told);
  async function signOut() {
    if (pending || !code.ready()) return;
    setPending(true);
    try { onDone((await mutate<{ devices: number }>(`users/${person.id}/sign-out`, 'POST', { confirmed: true, ...code.body })).devices); }
    catch (failure) { if (!code.refused(failure)) setError(failure); setLost(value => value || unanswered(failure)); setPending(false); }
  }
  const off = error instanceof ApiError && error.reason?.code === 'ACCOUNT_OFF' ? error.reason : null, reload = codeNeeded(error);
  const why = backInWords({ method: person.method, google });
  return <Dialog open size="sm" onClose={lost || off || reload ? onReload : onClose} busy={pending} protectChanges={false} focusTitle={code.asked} title={`Sign ${full(person)} out everywhere?`} description="Use this for a lost or stolen computer." closeLabel={code.usedUp ? 'Close' : undefined}
    actions={code.usedUp ? undefined : off || reload ? <Button type="button" onClick={onReload}>Reload</Button> : <Button type="button" disabled={pending} onClick={() => void signOut()}>{pending ? 'Signing out…' : 'Sign out everywhere'}</Button>}>
    <div className="space-y-4 text-sm">
      {code.usedUp ? <CodesUsedUp code={code} nothing={lost ? '' : `Nothing was changed for ${full(person)}.`} />
        : off ? <Refusal error={error} title={off.title}>Reload to see it as it is now.</Refusal> : reload ? <Refusal error={error}>{errorMessage(error)}</Refusal> : <>
        {error ? unanswered(error) ? <Refusal error={error} title="We don’t know if it worked">The connection was lost. Sign them out again to be sure: doing it twice does no harm.</Refusal>
          : <Refusal error={error}>{errorMessage(error)}</Refusal> : null}
        <p>Every computer and phone is signed out{person.devices ? `, and ${person.devices} trusted device${person.devices === 1 ? ' is' : 's are'} forgotten` : ''}. {person.firstName} signs in again with the same password.</p>
        {mayGetBackIn({ method: person.method, google }) && <Alert tone="warning" title={why.title} actions={<Button type="button" size="sm" variant="outline" onClick={onSecure}>Secure account instead</Button>}>
          <p>{why.text}</p></Alert>}
        {person.method && <p className="text-muted-foreground">Lost the phone they get codes on? Use Reset two-step verification.</p>}
        <AdministratorCodeField code={code} onEnter={() => void signOut()} /></>}
    </div>
  </Dialog>;
}

/**
 * Section 92, SecureResetTwoStepScreen: for someone who lost the phone they get codes on. It always makes a new password, or the old one alone
 * would let in whoever knows it.
 */
export function ResetTwoStepDialog({ person, told, onClose, onReset, onReload }: Told & { person: SecurePerson; onClose: () => void; onReset: (ready: ReadyPassword) => void; onReload: () => void }) {
  // Read for the saved signature only, so when it can't be read the reset goes on and the line says "if".
  const [signature, setSignature] = useState<boolean | 'unknown' | null>(null);
  const [checked, setChecked] = useState(false), [pending, setPending] = useState(false), [error, setError] = useState<unknown>(null), [again, setAgain] = useState(false), [lostOnce, setLostOnce] = useState(false);
  const code = useAdministratorCode(isAdministrator(person), told);
  useEffect(() => {
    let current = true;
    readApi<unknown>(`users/${person.id}/ways-in`).then(answer => { if (current) setSignature(waysInSchema.parse(answer).signature); }).catch(() => { if (current) setSignature('unknown'); });
    return () => { current = false; };
  }, [person.id]);
  async function reset() {
    if (pending || !checked || signature === null || !code.ready()) return;
    setPending(true);
    try {
      const result = await mutate<{ generatedPassword: string; email: string; done: Secured }>(`users/${person.id}/mfa/reset`, 'POST', { confirmed: true, ...(justMade(error) ? { again: true } : {}), ...code.body });
      onReset({ kind: 'twoStep', name: full(person), firstName: person.firstName, email: result.email, password: result.generatedPassword, done: resetDoneLine(result.done) });
    } catch (failure) {
      if (!code.refused(failure)) setError(failure);
      setLostOnce(value => value || unanswered(failure)); setAgain(value => value || unanswered(failure) || !!justMade(failure)); setPending(false);
    }
  }
  const stale = error instanceof ApiError && ['ACCOUNT_OFF', 'NO_TWO_STEP', 'PASSWORD_REPLACED', 'CODE_NEEDED'].includes(error.reason?.code ?? '') ? error : null;
  const who = person.firstName, lost = unanswered(error), made = justMade(error), first = !stale && !lost && !made;
  return <Dialog open tone="danger" onClose={again || stale ? onReload : onClose} busy={pending} protectChanges={false} focusTitle title={`Reset ${full(person)}’s two-step verification?`}
    description={resetFor(person.method, first && !code.usedUp)} closeLabel={code.usedUp ? 'Close' : undefined}
    actions={code.usedUp ? undefined : stale ? <Button type="button" onClick={onReload}>Reload</Button>
      : <Button type="button" variant="destructive" disabled={!checked || signature === null || pending} onClick={() => void reset()}>{pending ? 'Resetting…' : again ? 'Reset again' : 'Reset two-step verification'}</Button>}>
    {code.usedUp ? <div className="text-sm"><CodesUsedUp code={code} nothing={lostOnce ? '' : `Nothing was changed for ${full(person)}.`} /></div> : <div className="space-y-4 text-sm">
      {stale ? <Refusal error={stale} title={stale.reason?.title}>{stale.message}</Refusal>
        : lost ? <Refusal error={error} title="We don’t know if it worked">The connection was lost. The password may already be changed, and it can’t be shown again. Reset again to get one that works.</Refusal>
          : made ? <JustMade error={error as ApiError} />
            : error ? <Refusal error={error}>{errorMessage(error)}</Refusal> : null}
      {first && <>
        <Box title="What happens">
          <li>A new password is made. You see it once, and give it to {who} by phone or in person.</li>
          <li>{who} is signed out everywhere, and trusted devices are forgotten.</li>
          <li>{person.required ? `${who} sets it up again when they sign in.` : `Two-step verification is optional for ${who}, so they sign in without a code until they turn it on again.`}</li>
          <li>If Google or Telegram is connected, it stays connected.</li>
          {signature === true ? <li>Their saved signature is deleted. They can save it again.</li> : signature === 'unknown' && <li>Their saved signature, if they have one, is deleted. They can save it again.</li>}
        </Box>
        {/* In the signature line's place, and why the button is off meanwhile. */}
        <p role="status" className={signature === null ? 'text-muted-foreground' : 'sr-only'}>{signature === null ? 'Reading their account…' : signature === false ? 'Their account is read.' : signature === true ? 'Resetting will also delete their saved signature.' : 'Resetting will also delete their saved signature, if they have one.'}</p>
        <Checkbox label={`I checked with ${who} by phone or in person`} checked={checked} onChange={event => setChecked(event.currentTarget.checked)} /></>}
      {!stale && <AdministratorCodeField code={code} onEnter={() => void reset()} />}
    </div>}
  </Dialog>;
}

/** Section 71: signing in with Google stops until they link it again; section 92 asks for your code first on an administrator. */
export function UnlinkGoogleDialog({ person, told, onClose, onDone, onReload }: Told & { person: SecurePerson; onClose: () => void; onDone: () => void; onReload: () => void }) {
  const [pending, setPending] = useState(false), [error, setError] = useState<unknown>(null), [lost, setLost] = useState(false);
  const code = useAdministratorCode(isAdministrator(person), told), reload = unanswered(error) || codeNeeded(error) || error instanceof ApiError && error.reason?.code === 'NOT_LINKED';
  async function unlink() {
    if (pending || !code.ready()) return;
    setPending(true);
    try { await mutate(`users/${person.id}/google/unlink`, 'POST', code.body); onDone(); }
    catch (failure) { if (!code.refused(failure)) setError(failure); setLost(value => value || unanswered(failure)); setPending(false); }
  }
  return <Dialog open size="sm" tone="danger" onClose={lost || reload ? onReload : onClose} busy={pending} protectChanges={false} focusTitle={code.asked} title="Unlink Google?" closeLabel={code.usedUp ? 'Close' : undefined}
    description={`${full(person)} will be signed out everywhere and sign in with their password until they link Google again.`}
    actions={code.usedUp ? undefined : reload ? <Button type="button" onClick={onReload}>Reload</Button> : <Button type="button" variant="destructive" disabled={pending} onClick={() => void unlink()}>{pending ? 'Unlinking…' : 'Unlink Google'}</Button>}>
    <div className="space-y-4 text-sm">{code.usedUp ? <CodesUsedUp code={code} nothing={lost ? '' : `Nothing was changed for ${full(person)}.`} /> : <>
      {error ? unanswered(error) ? <Refusal error={error} title="We don’t know if it worked">The connection was lost. Reload to see whether Google is still linked.</Refusal>
        : <Refusal error={error} title={error instanceof ApiError ? error.reason?.title : undefined}>{errorMessage(error)}</Refusal> : null}
      {!reload && <><p>Their workspace account stays as it is; only signing in with Google stops.</p><AdministratorCodeField code={code} onEnter={() => void unlink()} /></>}</>}
    </div>
  </Dialog>;
}
