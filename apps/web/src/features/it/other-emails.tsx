'use client';
import { useRouter } from 'next/navigation';
import { useId, useState, type ReactNode } from 'react';
import { Archive, Ellipsis, PauseCircle, PenLine, RefreshCw } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { DropdownMenu } from '@/components/ui/dropdown-menu';
import { Checkbox, RadioGroup } from '@/components/ui/field';
import { LocalTime } from '@/components/ui/local-time';
import { PendingHint } from '@/components/ui/pending-hint';
import { Badge } from '@/components/ui/status-badge';
import { googleActionTitle } from '@/features/google/actions';
import { OtherGoogleLine } from '@/features/google/checks';
import { possessive, type GoogleCheck, type GoogleOtherCheck } from '@/features/google/types';
import { ApiError, errorMessage, mutate, readApi } from '@/lib/client-api';
import { actionWord, doneFor, type EmailAction } from './email-words';
import { SeatDone, sharedNames } from './step-seats';
import type { OtherEmail, OtherEmailDid, RemovalDetail } from './types';

const DID: Record<OtherEmailDid, string> = { ARCHIVED: 'Archived', SUSPENDED: 'Suspended', DELETED: 'Deleted', NOTHING: 'Nothing to close', PASSWORD_CHANGED: 'Password changed' };
const PARTS: Record<string, string> = { SIGNED_OUT: 'signed out everywhere', APP_PASSWORDS: 'app passwords removed', APP_ACCESS: 'app access removed' };
const CLOSING: Record<string, string> = { ARCHIVED: 'Archiving', SUSPENDED: 'Suspending' };
/** Refusals a second try can't change: what the page shows is out of date, so the dialog offers Reload. Google's own failures keep Try again. */
const STALE = ['RELOAD', 'ALIAS', 'NOT_FOUND', 'BY_HAND'];
const sentence = (words: string) => words.charAt(0).toUpperCase() + words.slice(1);

/** An OTHER_EMAIL_CLOSED entry in the removal's activity: the company, never the address. */
export function otherEmailTitle(metadata: Record<string, unknown>) {
  const company = String(metadata.company ?? 'another company'), did = String(metadata.did ?? '');
  if (metadata.by === 'GOOGLE') return googleActionTitle(metadata);
  if (metadata.result === 'UNDONE') return `Email at ${company} password changed undone, still to record`;
  if (did === 'PASSWORD_CHANGED') return `Email at ${company} kept, password changed`;
  if (did === 'NOTHING') return `Email at ${company}: nothing to close`;
  return `Email at ${company} ${(DID[did as OtherEmailDid] ?? 'recorded').toLowerCase()} by hand`;
}

/** An answer about the Dispatch group half of Archive or Suspend; the row keeps what still has to be done by hand. */
function groupSaid(group: { done: 'REMOVED' | null; already?: boolean; unconfirmed?: boolean; recorded?: boolean; group?: string | null } | undefined) {
  if (!group) return '';
  const which = group.group ?? 'the Dispatch group';
  const said = group.done ? group.already ? ` They were already out of ${which}.` : ` Removed from ${which}.` : group.unconfirmed ? ` Google didn’t confirm the change to ${which}: check it there.` : ` ${sentence(which)} wasn’t changed: remove them there by hand.`;
  return `${said}${group.recorded === false ? ' The group’s change couldn’t be saved here.' : ''}`;
}

/** What the last button did, and the checklist's version it left: any later change makes it old news. */
export interface EmailSaid { words: string; version: number; /** The checklist on the page is older than what was done, so its count would be wrong. */ behind?: boolean }
/** The button of the next email still to record, else the step's Update, once the page has redrawn (the pressed one may be gone). rowsOnly: after the main email's own button, which goes away a moment later. */
export const focusNextEmail = (rowsOnly = false) => requestAnimationFrame(() => requestAnimationFrame(() => (document.querySelector<HTMLElement>(rowsOnly ? '[data-email-next]:not([data-email-next="main"])' : '[data-email-next]') ?? document.getElementById('removal-update-GOOGLE_WORKSPACE'))?.focus()));
/** What Google answered when the close didn't finish: a missing answer is never "didn't work". */
function closeOutcome(failed: string, code: string | null) {
  const what = CLOSING[failed] ?? 'Closing it';
  if (/TIMEOUT|NETWORK/.test(code ?? '')) return `${what} isn’t confirmed: Google didn’t answer.`;
  if (/5XX|HTTP_5|BAD_ANSWER/.test(code ?? '')) return `${what} isn’t confirmed: Google had a problem.`;
  return `${what} didn’t work: Google refused it.`;
}
/** What Record what I did starts on: what the row says Google shows, else the manager's choice. Not in Google starts on nothing. */
function startOutcome(check: GoogleOtherCheck | undefined, action: EmailAction) {
  if (check?.alias) return 'NOTHING';
  const state = check?.reachable ? check.line?.state : undefined;
  return state === 'ARCHIVED' || state === 'SUSPENDED' ? state : state === 'NOT_FOUND' ? '' : doneFor(action);
}

type Asking = { kind: 'close' | 'record' | 'password' | 'undo'; item: OtherEmail };

/**
 * Section 88 (OtherEmails*Screen): the leaver's emails at other companies, inside the removal's Google Workspace step. Each
 * has its own Google line, button and record. The API says who keeps an email open, what is recorded and what is left; this
 * list never decides it, and never completes the step.
 */
export function OtherEmails({ data, emails, google, readOnly, said, onSaid, onSaved, onReload }: {
  data: RemovalDetail; emails: OtherEmail[]; google: GoogleCheck | null; readOnly: boolean; said: EmailSaid | null; onSaid: (said: EmailSaid) => void; onSaved: (saved: RemovalDetail) => void; onReload: () => Promise<void>;
}) {
  const router = useRouter(), heading = useId();
  const [asking, setAsking] = useState<Asking | null>(null), [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ title: string; text: string; reload: boolean } | null>(null), [outcome, setOutcome] = useState('');
  // Slice 2: Archive or Suspend also takes them out of that company's Dispatch group, ticked by default.
  const [alsoGroup, setAlsoGroup] = useState(true);
  const { request } = data, first = request.profile.displayName.split(' ')[0], action: EmailAction = request.emailAction ?? 'SUSPEND', chose = data.emailAsked !== false;
  const finished = !!request.completedAt || !!request.cancelledAt, stepDone = data.tasks.find(task => task.key === 'GOOGLE_WORKSPACE')?.status === 'COMPLETED';
  const scheduled = request.scheduled && !request.cancelledAt, open = !finished && !stepDone, may = open && !readOnly && !scheduled;
  const checkOf = (item: OtherEmail) => google?.others?.find(check => check.accountId === item.id);
  const ask = (kind: Asking['kind'], item: OtherEmail) => { setError(null); setAlsoGroup(true); setOutcome(kind === 'record' ? item.done?.did ?? startOutcome(checkOf(item), action) : ''); setAsking({ kind, item }); };

  function saved(updated: RemovalDetail, words: string) {
    onSaved(updated); setAsking(null); onSaid({ words, version: updated.request.version });
    focusNextEmail();
    router.refresh();
  }
  const reread = () => readApi<RemovalDetail>(`it/removals/${request.id}`);
  async function run() {
    if (!asking || busy) return;
    const { kind, item } = asking;
    setBusy(true); setError(null);
    try {
      if (kind === 'close') {
        const withGroup = !!checkOf(item)?.groupAlso && alsoGroup;
        const done = await mutate<{ emailDone: 'ARCHIVED' | 'SUSPENDED'; skipped?: string[]; recorded?: boolean; group?: Parameters<typeof groupSaid>[0] }>(`google/actions/removal/${request.id}/accounts/${item.id}/close`, 'POST', { version: request.version, action, ...(withGroup ? { group: true } : {}) });
        const words = `${item.company}: ${DID[done.emailDone].toLowerCase()}.${done.skipped?.length ? ` Google refused ${done.skipped.join(' and ')}: skipped.` : ''}${done.recorded === false ? ' It couldn’t be saved here: use Record what I did.' : ''}${groupSaid(done.group)}`;
        const updated = await reread().catch(() => null);
        if (updated) saved(updated, words); else { setAsking(null); onSaid({ words: `${words} Refresh to see it here.`, version: request.version, behind: true }); }
      } else {
        const sent = kind === 'record' ? outcome : kind === 'password' ? 'PASSWORD_CHANGED' : 'PASSWORD_NOT_CHANGED';
        const updated = await mutate<RemovalDetail>(`it/removals/${request.id}/accounts/${item.id}`, 'PATCH', { version: request.version, outcome: sent });
        saved(updated, `${item.company}: ${kind === 'undo' ? 'still to record again.' : `${(DID[sent as OtherEmailDid]).toLowerCase()}.`}`);
      }
    } catch (failure) {
      const code = failure instanceof ApiError ? failure.reason?.code : undefined, conflict = failure instanceof ApiError && failure.kind === 'conflict';
      const reload = conflict && (!code || STALE.includes(code)), partly = !reload && kind === 'close' && errorMessage(failure, '').startsWith('Done in part');
      setError({ title: kind !== 'close' ? 'Not recorded' : partly ? 'Google did only part of it' : reload ? `Not ${DID[doneFor(action)].toLowerCase()}` : 'Google didn’t do it', text: errorMessage(failure, kind === 'close' ? 'Google didn’t do it. Try again.' : 'Unable to save. Try again.'), reload });
      // What worked is on the row now, and the version moved on: Try again needs both.
      if (!reload && kind === 'close') { const updated = await reread().catch(() => null); if (updated) { onSaved(updated); router.refresh(); } }
    } finally { setBusy(false); }
  }

  const closeButton = (item: OtherEmail, again: boolean) => <Button variant="outline" size="sm" data-email-next aria-label={`${again ? `Try again: ${actionWord(action).toLowerCase()}` : `${actionWord(action)} in Google:`} ${item.email}`} onClick={() => ask('close', item)}>
    {again ? <RefreshCw aria-hidden="true" className="size-4"/> : action === 'ARCHIVE' ? <Archive aria-hidden="true" className="size-4"/> : <PauseCircle aria-hidden="true" className="size-4"/>}{again ? 'Try again' : `${actionWord(action)} in Google`}</Button>;
  const recordButton = (item: OtherEmail) => <Button variant="outline" size="sm" data-email-next aria-label={`Record what I did: ${item.email}`} onClick={() => ask('record', item)}>Record what I did</Button>;
  const more = (item: OtherEmail) => <DropdownMenu label={`More for ${item.email}`} triggerIcon={Ellipsis} align="end" className="shrink-0 max-sm:size-11" items={[{ label: 'Record what I did', icon: PenLine, onSelect: () => ask('record', item) }]}/>;

  const groupLine = (left: NonNullable<OtherEmail['groupLeft']>, mc: string | null) => left.unconfirmed ? `Google didn’t confirm taking ${first} out of ${left.group}. Check the group in ${mc ? `${possessive(mc)} ` : 'the '}Admin console.`
    : `Still in ${left.group}: Google refused the change. Remove ${first} from the group in ${mc ? `${possessive(mc)} ` : 'the '}Admin console.`;
  /** What one row says under its address, and its buttons. */
  function row(item: OtherEmail): { badge?: ReactNode; lines: ReactNode[]; act?: ReactNode } {
    const check = checkOf(item), mc = check?.main ? null : check?.mcName ?? item.company;
    const whose = mc ? `${possessive(mc)} ` : 'the ', line = <OtherGoogleLine check={check} company={item.company}/>;
    const byHand = `${actionWord(action)} it by hand in ${whose}Admin console, then record it.`;
    const why = keeperWords(item);
    if (item.done) {
      const { did, by, byName, at } = item.done, kept = did === 'PASSWORD_CHANGED';
      return { badge: kept ? <Badge tone="neutral" label="Kept open"/> : line,
        lines: [...(kept && why ? [why] : []), <SeatDone key="done">{DID[did]}{by === 'GOOGLE' ? ' in Google' : kept || did === 'NOTHING' ? '' : ' by hand'} · {byName ?? 'IT'} · <LocalTime iso={at}/></SeatDone>, ...(item.groupLeft && check?.member !== false ? [groupLine(item.groupLeft, mc)] : [])],
        act: may && by === 'HAND' ? kept ? <Button variant="outline" size="sm" aria-label={`Undo password changed: ${item.email}`} onClick={() => ask('undo', item)}>Undo</Button>
          : <Button variant="outline" size="sm" aria-label={`Change what I recorded: ${item.email}`} onClick={() => ask('record', item)}><PenLine aria-hidden="true" className="size-4"/>Change</Button> : undefined };
    }
    if (!open) return { badge: line, lines: ['Nothing was recorded for this email.'] };
    const own = item.ownSeats.length ? [`${possessive(first)} ${item.ownSeats.length === 1 ? 'seat' : 'seats'} on ${sharedNames(item.ownSeats)} ${item.ownSeats.length === 1 ? 'signs' : 'sign'} in with it. End ${item.ownSeats.length === 1 ? 'that seat' : 'those seats'} in Business software too.`] : [];
    if (item.keepers.length) {
      const names = sharedNames(item.keepers.map(keeper => keeper.name.split(' ')[0])), many = item.keepers.length > 1, shared = item.mayClose;
      const closed = check?.line && check.line.state !== 'ACTIVE' ? line : null;
      return { badge: <><Badge tone="warning" label="Keep open"/>{closed}</>,
        lines: [`${why} ${first} may know the password: change it and sign it out everywhere in ${whose}Admin console, then give the new one to ${names}.${shared ? ` If ${names} ${many ? 'don’t' : 'doesn’t'} need it, close it by hand and record that.` : ''}`,
          ...(readOnly ? ['Still to record.'] : scheduled ? ['Change it on their last day.'] : [])],
        act: may ? <><Button variant="outline" size="sm" data-email-next aria-label={`Record password changed: ${item.email}`} onClick={() => ask('password', item)}>Record password changed</Button>{shared && more(item)}</> : undefined };
    }
    if (readOnly) return { badge: line, lines: ['Still to record.'] };
    if (scheduled) return { badge: line, lines: [...own, check && !check.why && action !== 'DELETE' ? 'The Google buttons appear on their last day.' : 'Record it from their last day.'] };
    const nobody = chose ? [] : ['Nobody was asked what to do with it, so it’s Suspend.'];
    const partly = item.partly ? [<>{sentence(item.partly.parts.map(part => PARTS[part] ?? part.toLowerCase()).join(', ')) || 'Tried'} at <LocalTime iso={item.partly.at}/>. {closeOutcome(item.partly.failed, item.partly.code)}</>] : [];
    if (check?.action) return { badge: line, lines: [...partly, ...own, ...nobody], act: <>{closeButton(item, !!item.partly)}{more(item)}</> };
    const state = check?.line?.state, reachable = check?.reachable !== false;
    const reason = check?.alias ? `Don’t close that account. Remove the alias in ${whose}Admin console if nobody needs it, then record it as Nothing to close.`
      : reachable && (state === 'ARCHIVED' || state === 'SUSPENDED') ? `Already ${DID[state].toLowerCase()}. Record it as ${DID[state]} to finish.`
      : reachable && state === 'NOT_FOUND' ? `It may be deleted already, or the address may be wrong. Check it on ${possessive(first)} page first.`
      : action === 'DELETE' ? `Delete stays by hand for other companies. Delete it in ${whose}Admin console, then record it.`
      : check?.why ? `${WHY[check.why]?.(mc) ?? ''} ${byHand}`.trim()
      : !reachable ? 'Google didn’t answer. Check Google again with the button at the top, or do it by hand and record it.' : byHand;
    return { badge: line, lines: [...partly, reason, ...own, ...nobody], act: recordButton(item) };
  }

  const left = data.emailsLeft, main = request.profile.companyEmail;
  const names = left ? [...(left.main ? [left.main] : []), ...left.others] : [];
  const caption = open && names.length ? `Still to record: ${sharedNames(names)}.` : null;
  const complete = !open || !left || left.count ? '' : request.handedOver?.email ? `The other companies are recorded. If you haven’t yet, change ${possessive(main ?? 'the main email')} password. Then mark the step Completed with Update.`
    : request.emailAfter === 'FORWARD' ? 'Everything is recorded. Set the forwarding rule, then mark the step Completed with Update.' : 'Everything is recorded. Mark the step Completed with Update.';
  const now = said && request.version <= said.version ? said.words : '', count = now && !said?.behind && open && left?.count ? `${left.count} ${left.count === 1 ? 'email' : 'emails'} left to record.` : '';
  const says = readOnly ? '' : [now, count, complete].filter(Boolean).join(' ');
  return <div className="mt-3">
    <p id={heading} className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Emails at other companies · {emails.length}</p>
    <ul aria-labelledby={heading} className="divide-y divide-border rounded-md border border-border bg-card">
      {emails.map(item => { const { badge, lines, act } = row(item); return <li key={item.id} className="flex flex-col gap-2 px-4 py-3 2xl:flex-row 2xl:items-center 2xl:justify-between 2xl:gap-4">
        <div className="min-w-0 space-y-1 2xl:flex-1">
          <span className="block text-sm font-semibold text-foreground">{item.company}{item.nameUsed ? <span className="font-normal text-muted-foreground"> · as {item.nameUsed}</span> : null}</span>
          <span className="block break-all text-sm text-foreground">{item.email}</span>
          {badge && <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">{badge}</span>}
          {lines.map((text, index) => <span key={index} className="block text-xs leading-5 text-muted-foreground">{text}</span>)}
        </div>
        {act && <div className="flex shrink-0 items-center gap-2 max-sm:[&>button:first-child]:min-h-11 max-sm:[&>button:first-child]:flex-1">{act}</div>}
      </li>; })}
    </ul>
    {caption && <p className="mt-2 text-xs leading-5 text-muted-foreground">{caption}</p>}
    {/* Kept in the page while empty, so a screen reader hears it when it fills. */}
    <p role="status" className={`text-xs font-medium leading-5 text-foreground${says ? ' mt-2' : ''}`}>{says}</p>
    {asking && dialog(asking.kind, asking.item, checkOf(asking.item))}
  </div>;

  function dialog(kind: Asking['kind'], item: OtherEmail, check?: GoogleOtherCheck) {
    const mc = check?.main ? null : check?.mcName ?? item.company, whose = mc ? `${possessive(mc)} ` : 'the ', chooser = chose ? request.recordedByName ?? request.managerName ?? 'The manager' : null;
    const words = actionWord(action), groupAlso = kind === 'close' ? check?.groupAlso : undefined, names = sharedNames(item.keepers.map(keeper => keeper.name));
    const [title, description, label] = kind === 'close' ? [`${words} ${item.email}?`, `${chooser ? `What ${chooser} chose. ` : ''}This runs in ${mc ? `${possessive(mc)} Google` : 'Google'} now.`, `${words} ${groupAlso && alsoGroup ? 'and remove from the group' : 'in Google'}`]
      : kind === 'record' ? ['Record what you did with this email', `${item.company} · ${item.email}`, 'Save']
      : kind === 'password' ? ['Record the password as changed?', `${item.company} · ${item.email}`, 'Record password changed']
      : ['Undo password changed?', `${item.company} · ${item.email}`, 'Undo'];
    return <Dialog open onClose={() => setAsking(null)} busy={busy} title={title} description={description} protectChanges={false} closeLabel={error?.reload ? 'Close' : 'Cancel'}
      actions={error?.reload ? <Button onClick={() => { setAsking(null); void onReload().then(() => requestAnimationFrame(() => { if (document.activeElement === document.body) focusNextEmail(); })); }}><RefreshCw aria-hidden="true" className="size-4"/>Reload</Button>
        : <Button disabled={busy || (kind === 'record' && !outcome)} onClick={() => void run()}>{busy ? kind === 'close' ? 'Working in Google…' : 'Saving…' : error ? 'Try again' : label}</Button>}>
      <div className="space-y-3 text-sm">
        {!error?.reload && (kind === 'close' ? <ul className="list-disc space-y-1 pl-5 text-muted-foreground"><li>Signs {first} out everywhere, removes app passwords and the apps they gave access to.</li>
            <li>{action === 'ARCHIVE' ? 'Archives the account (email and files kept, an Archived User license)' : 'Suspends the account (email and files kept)'} and moves it to /Leavers.</li>
            <li>New email to this address isn’t forwarded.</li><li>{possessive(first)} other emails stay as they are.</li></ul>
          : kind === 'record' ? <><p>Do it in {whose}Admin console first. Nothing changes in Google from here.</p>
            <RadioGroup name="otherEmail" label="What you did with the account" value={outcome} onChange={setOutcome} options={(['ARCHIVED', 'SUSPENDED', 'DELETED', 'NOTHING'] as const).map(value => ({ value, label: DID[value],
              description: value === 'NOTHING' ? 'It isn’t there, or it’s an alias of another account.' : value === doneFor(action) && chooser ? `What ${chooser} chose.` : undefined }))}/>
            <p className="text-muted-foreground">You can change this until the step is completed.</p></>
          : kind === 'password' ? <><p>Do this in {whose}Admin console first:</p>
            <ul className="list-disc space-y-1 pl-5 text-muted-foreground"><li>Set a new password.</li><li>Sign the account out everywhere.</li><li>Give the new password to {names} privately, not in a group chat.</li></ul>
            <p className="text-muted-foreground">The email stays open. Never type the password here.</p></>
          : <p>The email shows as still to record again. Nothing changes in Google from here.</p>)}
        {!error?.reload && groupAlso && <div className="rounded-md border bg-muted p-3"><Checkbox name="alsoGroup" label={`Also remove from ${mc ? `${possessive(mc)} ` : 'the '}Dispatch group`} checked={alsoGroup} onChange={event => setAlsoGroup(event.currentTarget.checked)}
          description={`${first} is a member of ${groupAlso.group}. The Dispatch group step in this checklist is separate.`}/></div>}
        {error && <Alert tone="danger" role="alert" title={error.title}><p>{error.text}</p></Alert>}
        <PendingHint pending={busy}/>
      </div>
    </Dialog>;
  }
}
const WHY: Record<string, (mc: string | null) => string> = {
  NOT_CONNECTED: mc => mc ? `${possessive(mc)} Google isn’t connected.` : 'Google isn’t connected.',
  OFF: mc => mc ? `Google buttons are off for ${mc}.` : 'The Google buttons are off.',
  KEY_REFUSED: mc => `${mc ? `${possessive(mc)} ` : 'The '}Google connection needs a new key.`,
  NOT_TESTED: mc => `${mc ? `${possessive(mc)} ` : 'The '}Google connection isn’t tested yet.`,
};
/** Who here still needs it, and why. */
function keeperWords(item: OtherEmail) {
  return item.keepers.map(({ name, why, seats }) => why === 'HANDED_OVER' ? `Handed over to ${name}.` : why === 'SEAT' ? `${name} signs in to ${sharedNames(seats)} with it.` : why === 'OWN' ? `It’s recorded as ${possessive(name)} email.` : `${name} shares this email.`).join(' ');
}
