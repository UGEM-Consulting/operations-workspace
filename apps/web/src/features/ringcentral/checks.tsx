'use client';
import { useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';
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
      : 'not in the main company’s RingCentral, the only one connected'}</span>
  </span>;
}

/** Above the checklist: a completed step RingCentral disagrees with, or nothing could be checked. */
export function RcCheckAlerts({ check }: { check: RcCheck | null | undefined }) {
  if (!check?.on) return null;
  const line = check.lines.RINGCENTRAL;
  if (!line && !check.reachable) return <Alert tone="warning" title="Couldn’t reach RingCentral">Nothing was checked, so the RingCentral step shows no result. The checklist still works: record what you did as before.</Alert>;
  if (line?.verdict !== 'DIFFERS') return null;
  return <Alert tone="danger" title="RingCentral doesn’t match this checklist">{line.expected === 'DISABLED'
    ? <>RingCentral is marked Completed, but the user isn’t disabled, so calls and texts{check.number ? <> to {check.number}</> : ''} can still reach their RingCentral apps. Disable the user in the Admin Portal.</>
    : <>RingCentral is marked Completed, but it says otherwise. Nothing was changed: check the user in the Admin Portal, then update the step if it needs it.</>}</Alert>;
}

/**
 * One button checks every connected system for this person (Google and RingCentral), and one status line under the header says
 * the result, or why not. The line stays until the next check and never clears on a timer.
 */
export function useCheckNow(google: GoogleCheck | null | undefined, rc: RcCheck | null | undefined, kind: 'setup' | 'removal' | 'leave', id: string) {
  const router = useRouter();
  const [busy, setBusy] = useState(false), [result, setResult] = useState<{ at: string; text: string } | null>(null);
  const withGoogle = googleChecks(google), withRc = rcChecks(rc);
  const systems = [withGoogle && 'Google', withRc && 'RingCentral'].filter(Boolean).join(' and ');
  async function check() {
    setBusy(true); setResult(null);
    // Each on its own: one that fails never hides what the other said.
    const [googleSays, rcSays] = await Promise.all([
      withGoogle ? mutate<GoogleCheck>(`google/checks/${kind}/${id}`, 'POST').then(googleSummary, error => `Google: ${errorMessage(error, 'couldn’t check. Try again.')}`) : '',
      withRc ? mutate<RcCheck>(`ringcentral/checks/${kind}/${id}`, 'POST').then(rcSummary, error => `RingCentral: ${errorMessage(error, 'couldn’t check. Try again.')}`) : '',
    ]);
    const both = googleSays === 'Google matches.' && rcSays === 'RingCentral matches.';
    setResult({ at: new Date().toISOString(), text: both ? 'Google and RingCentral match this checklist.' : [googleSays, rcSays].filter(Boolean).join(' ') });
    setBusy(false); router.refresh();
  }
  return {
    button: systems ? <Button variant="outline" disabled={busy} onClick={() => void check()}><RefreshCw aria-hidden="true" className="size-4"/>{busy ? 'Checking…'
      : <><span className="sm:hidden">Check now</span><span className="max-sm:hidden">Check {systems} now</span></>}</Button> : null,
    // Always mounted, so a screen reader hears the result.
    status: <div role="status">{result && <p className="mt-3 text-sm font-medium">Checked <LocalTime iso={result.at} format="time"/>: {result.text}</p>}</div>,
  };
}
