'use client';
import { useRouter } from 'next/navigation';
import { useRef, useState, type ReactNode } from 'react';
import { RefreshCw } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { LocalTime } from '@/components/ui/local-time';
import { Badge } from '@/components/ui/status-badge';
import { googleChecks, googleSummary } from '@/features/google/checks';
import type { GoogleCheck } from '@/features/google/types';
import { errorMessage, mutate } from '@/lib/client-api';
import type { RcCheck } from './types';
import { rcChecks, rcDetail, rcLabel, rcSummary } from './words';

/**
 * Section 85, slice 2 (RcSetupCheckedScreen, RcRemovalMismatchScreen, RcStatesScreen): what RingCentral says under the
 * RingCentral step of an IT checklist. It never completes or reopens a step: the status stays IT's.
 */
export function rcLine(check: RcCheck | null | undefined, key: string): ReactNode {
  if (key !== 'RINGCENTRAL' || !check?.on) return null;
  const line = check.lines.RINGCENTRAL;
  if (!line && !check.byHand) return null;
  const { tone, label } = line ? rcLabel(line) : { tone: 'neutral' as const, label: 'Checked by hand' };
  return <span className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
    <Badge tone={tone} label={label}/>
    <span>{line ? <>{rcDetail(check, line)} · {check.reachable ? 'checked' : 'as of'} <LocalTime iso={check.checkedAt}/>{check.reachable ? '' : ' (couldn’t check again)'}</>
      : 'not looked up: the workspace reads only the main company’s RingCentral'}</span>
  </span>;
}

/** Above the checklist: a completed step RingCentral disagrees with, or nothing could be checked. */
export function RcCheckAlerts({ check }: { check: RcCheck | null | undefined }) {
  if (!check?.on) return null;
  const line = check.lines.RINGCENTRAL;
  if (!line && !check.reachable) return <Alert tone="warning" title={check.waiting ? 'RingCentral asked us to wait' : 'Couldn’t reach RingCentral'}>Nothing was checked, so the RingCentral step shows no result. The checklist still works: record what you did as before.</Alert>;
  if (line?.verdict !== 'DIFFERS') return null;
  return <Alert tone="danger" title="RingCentral doesn’t match this checklist">{line.expected === 'DISABLED'
    ? <>The RingCentral step is marked Completed, but the user isn’t disabled, so calls and texts{check.number ? <> to {check.number}</> : ''} can still reach their RingCentral apps. Disable the user in the Admin Portal.</>
    : <>The RingCentral step is marked Completed, but RingCentral says otherwise. Nothing was changed: check the user in the Admin Portal, then update the step if it needs it.</>}</Alert>;
}

/**
 * One button checks every connected system for this person (Google and RingCentral), and one status line under the header says
 * the result, or why not. The line stays until the next check and never clears on a timer.
 */
export function useCheckNow(google: GoogleCheck | null | undefined, rc: RcCheck | null | undefined, kind: 'setup' | 'removal' | 'leave', id: string) {
  const router = useRouter();
  const [busy, setBusy] = useState(false), [result, setResult] = useState<{ at: string | null; text: string } | null>(null);
  const statusLine = useRef<HTMLDivElement>(null);
  const withGoogle = googleChecks(google), withRc = rcChecks(rc);
  const systems = [withGoogle && 'Google', withRc && 'RingCentral'].filter(Boolean).join(' and ');
  async function check() {
    if (busy) return;
    setBusy(true); setResult(null);
    // Each on its own: one that fails never hides what the other said. "Checked" only when one of them answered.
    let answered = false, left = false;
    const heard = <T extends { on: boolean; reachable: boolean },>(words: (check: T) => string) => (check: T) => { answered ||= check.on && check.reachable; left ||= check.on; return words(check); };
    const failed = (system: string) => (error: unknown) => { left = true; return `${system}: ${errorMessage(error, 'couldn’t check. Try again.')}`; };
    const [googleSays, rcSays] = await Promise.all([
      withGoogle ? mutate<GoogleCheck>(`google/checks/${kind}/${id}`, 'POST').then(heard(googleSummary), failed('Google')) : '',
      withRc ? mutate<RcCheck>(`ringcentral/checks/${kind}/${id}`, 'POST').then(heard(rcSummary), failed('RingCentral')) : '',
    ]);
    const both = googleSays === 'Google matches.' && rcSays === 'RingCentral matches.';
    setResult({ at: answered ? new Date().toISOString() : null, text: both ? 'Google and RingCentral match this checklist.' : [googleSays, rcSays].filter(Boolean).join(' ') || 'Nothing to check here now.' });
    setBusy(false);
    // The refresh takes the button away when neither system is on any more: focus goes to the words that say why.
    if (!left) statusLine.current?.focus();
    router.refresh();
  }
  return {
    button: systems ? <Button variant="outline" className="aria-disabled:cursor-not-allowed aria-disabled:opacity-60" aria-disabled={busy || undefined} onClick={() => void check()}><RefreshCw aria-hidden="true" className="size-4"/>{busy ? 'Checking…'
      : <><span className="sm:hidden">Check now</span><span className="max-sm:hidden">Check {systems} now</span></>}</Button> : null,
    // Always mounted, so a screen reader hears the result.
    status: <div ref={statusLine} role="status" tabIndex={-1}>{result && <p className="mt-3 text-sm font-medium">{result.at && <>Checked <LocalTime iso={result.at} format="time"/>: </>}{result.text}</p>}</div>,
  };
}
