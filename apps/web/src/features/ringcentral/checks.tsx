'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type ReactNode, useContext, useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { TaskWindowContext } from '@/components/shell-context';
import { LocalTime } from '@/components/ui/local-time';
import { Badge } from '@/components/ui/status-badge';
import { googleChecks, googleSummary } from '@/features/google/checks';
import type { GoogleCheck } from '@/features/google/types';
import { errorMessage, mutate } from '@/lib/client-api';
import { phoneLabel } from '@/lib/phone';
import type { RcCheck, RcLine } from './types';
import { byHandWords, rcChecks, rcDetail, rcLabel, rcSummary, whose } from './words';
import { possessive } from './connection-words';

/**
 * Section 85, slice 2 (RcSetupCheckedScreen, RcRemovalMismatchScreen, RcStatesScreen): what RingCentral says under the
 * RingCentral step of an IT checklist. It never completes or reopens a step: the status stays IT's.
 */
export function rcLine(check: RcCheck | null | undefined, key: string): ReactNode {
  if (key !== 'RINGCENTRAL' || !check?.on) return null;
  const line = check.lines.RINGCENTRAL;
  if (!line && !check.byHand) return null;
  const { tone, label } = line ? rcLabel(line, check.mcName) : { tone: 'neutral' as const, label: 'Checked by hand' };
  return <span className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
    <Badge wrap tone={tone} label={label}/>
    <span>{line ? <>{rcDetail(check, line)} · {check.reachable ? 'checked' : 'as of'} <LocalTime iso={check.checkedAt}/>{check.reachable ? '' : ' (couldn’t check again)'}</>
      : <>{byHandWords(check)}{check.why === 'REFUSED' && check.refusedAt ? <> on <LocalTime iso={check.refusedAt} format="date"/></> : ''}</>}</span>
  </span>;
}

/** Above the checklist: a completed step RingCentral disagrees with, or nothing could be checked. */
export function RcCheckAlerts({ check, compare = false }: { check: RcCheck | null | undefined; /** They may open Compared with RingCentral (IT and administrators). */ compare?: boolean }) {
  if (!check?.on) return null;
  const line = check.lines.RINGCENTRAL, portal = check.mcName ? `${possessive(check.mcName)} Admin Portal` : 'the Admin Portal';
  if (!line && !check.reachable) return <Alert tone="warning" title={check.waiting ? 'RingCentral asked us to wait' : `Couldn’t reach ${whose(check.mcName)}`}>Nothing was checked, so the RingCentral step shows no result. The checklist still works: record what you did as before.</Alert>;
  if (line?.verdict !== 'DIFFERS') return null;
  return <Alert tone="danger" title={`${whose(check.mcName)} doesn’t match this checklist`}>{line.expected === 'DISABLED'
    ? <>The RingCentral step is marked Completed, but the user isn’t disabled, so calls and texts{check.number ? <> to {phoneLabel(check.number)}</> : ''} can still reach their RingCentral apps. Disable the user in {portal}.</>
    : <>The RingCentral step is marked Completed, but RingCentral says otherwise. Nothing was changed: check the user in {portal}, then update the step if it needs it.</>}{compare && <> See it in <Link className="underline underline-offset-4" href="/it/accounts-register/ringcentral">Compared with RingCentral</Link>.</>}</Alert>;
}

/**
 * One button checks every connected system for this person (Google and RingCentral), and one status line under the header says
 * the result, or why not. The line stays until the next check and never clears on a timer.
 */
export function useCheckNow(google: GoogleCheck | null | undefined, rc: RcCheck | null | undefined, kind: 'setup' | 'removal' | 'leave' | 'account', id: string) {
  const router = useRouter(), inWindow = useContext(TaskWindowContext) !== null;
  const [busy, setBusy] = useState(false), [result, setResult] = useState<{ at: string | null; text: string } | null>(null);
  const statusLine = useRef<HTMLDivElement>(null);
  const withGoogle = googleChecks(google), withRc = rcChecks(rc);
  const systems = [withGoogle && 'Google', withRc && 'RingCentral'].filter(Boolean).join(' and ');
  async function check() {
    if (busy) return;
    setBusy(true); setResult(null);
    // Each on its own: one that fails never hides what the other said. "Checked" only when one of them answered.
    let answered = false, left = false;
    const heard = <T extends { reachable: boolean },>(words: (check: T) => string, stays: (check: T) => boolean) => (check: T) => { answered ||= stays(check) && check.reachable; left ||= stays(check); return words(check); };
    const failed = (system: string) => (error: unknown) => { left = true; return `${system}: ${errorMessage(error, 'couldn’t check. Try again.')}`; };
    const [googleSays, rcSays] = await Promise.all([
      withGoogle ? mutate<GoogleCheck>(`google/checks/${kind}/${id}`, 'POST').then(heard(googleSummary, googleChecks), failed('Google')) : '',
      withRc ? mutate<RcCheck>(`ringcentral/checks/${kind}/${id}`, 'POST').then(heard(rcSummary, rcChecks), failed('RingCentral')) : '',
    ]);
    const both = googleSays === 'Google matches.' && rcSays === 'RingCentral matches.';
    setResult({ at: answered ? new Date().toISOString() : null, text: both ? 'Google and RingCentral match this checklist.' : [googleSays, rcSays].filter(Boolean).join(' ') || 'Nothing to check here now.' });
    setBusy(false);
    // The refresh takes the button away when neither system has anything to check any more: focus goes to the words that say why.
    if (!left) statusLine.current?.focus();
    router.refresh();
  }
  return {
    button: systems ? <Button variant="outline" className="aria-disabled:cursor-not-allowed aria-disabled:opacity-60" aria-disabled={busy || undefined} aria-label={inWindow && !busy ? `Check now: ${systems}` : undefined} onClick={() => void check()}><RefreshCw aria-hidden="true" className="size-4"/>{busy ? 'Checking…' : inWindow ? 'Check now'
      : <><span className="sm:hidden">Check now</span><span className="max-sm:hidden">Check {systems} now</span></>}</Button> : null,
    // Always mounted, so a screen reader hears the result.
    status: <div ref={statusLine} role="status" tabIndex={-1}>{result && <p className="mt-3 text-sm font-medium">{result.at && <>Checked <LocalTime iso={result.at} format="time"/>: </>}{result.text}</p>}</div>,
  };
}

/** Use these (option C, RcSetupFillScreen): RingCentral's number and extension for the step's dialog. Nothing is recorded until IT saves. */
export function RcUseThese({ line, onUse }: { line: RcLine | undefined; onUse: (fill: NonNullable<RcLine['fill']>) => void }) {
  const fill = line?.fill;
  if (!fill) return null;
  const what = [fill.extension && `ext. ${fill.extension}`, phoneLabel(fill.number)].filter(Boolean).join(' and ');
  return <span className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2">
    <Button size="sm" variant="outline" className="max-sm:min-h-10 max-sm:w-full" aria-label={`Use these: ${what}`} onClick={() => onUse(fill)}>Use these</Button>
    <span>{what}{fill.others.length ? ` (also ${fill.others.map(number => phoneLabel(number)).join(', ')})` : ''}</span>
  </span>;
}
