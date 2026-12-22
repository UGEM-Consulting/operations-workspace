import type { StatusTone } from '../../components/ui/status-badge.tsx';
import type { RcCheck, RcLine } from './types.ts';

/** Section 85, slice 2 (RcStatesScreen): the badge on the RingCentral step's line. Red only when IT marked it Completed and RingCentral differs. */
export function rcLabel(line: RcLine): { tone: StatusTone; label: string } {
  const differs = line.verdict === 'DIFFERS';
  if (line.verdict === 'MATCHES' && line.keptFor) return { tone: 'success', label: 'Enabled in RingCentral' };
  if (line.verdict === 'MATCHES') return { tone: 'success', label: 'Confirmed in RingCentral' };
  switch (line.state) {
    case 'ENABLED': return differs ? { tone: 'danger', label: 'Still enabled in RingCentral' } : { tone: 'neutral', label: 'Enabled in RingCentral' };
    case 'DISABLED': return { tone: differs ? 'danger' : 'neutral', label: 'Disabled in RingCentral' };
    case 'NOT_ACTIVATED': return differs ? { tone: 'danger', label: 'Not disabled in RingCentral' } : { tone: 'info', label: 'Not activated yet in RingCentral' };
    case 'OTHER_EXTENSION': return { tone: differs ? 'danger' : 'warning', label: 'Extension differs in RingCentral' };
    case 'NOT_FOUND': return differs ? { tone: 'danger', label: 'Not in RingCentral' } : { tone: 'neutral', label: line.expected === 'ENABLED' ? 'Not in RingCentral yet' : 'Not in RingCentral' };
    case 'BY_EMAIL': return { tone: 'info', label: 'Found in RingCentral' };
    default: return { tone: 'neutral', label: 'Checked in RingCentral' };
  }
}
/** The words beside the badge: what was found, never a code. */
export function rcDetail(check: RcCheck, line: RcLine): string {
  const ext = line.extension ? `ext. ${line.extension}` : 'no extension', where = check.number ? `${check.number} on ${ext}` : ext;
  if (line.keptFor && line.state !== 'NOT_FOUND') return `${where}, kept for ${line.keptFor}, who has the number now`;
  switch (line.state) {
    case 'BY_EMAIL': return `by the company email, ${ext}; no number recorded here yet`;
    case 'NOT_FOUND': return check.number ? `no user has ${check.number}` : 'no user with their company email';
    case 'NOT_ACTIVATED': return `${where}, waiting for their first sign-in`;
    case 'DISABLED': return `${where}, disabled`;
    case 'ENABLED': return `${where}, enabled`;
    default: return where;
  }
}
/** RingCentral's part of the status line after Check now. */
export function rcSummary(check: RcCheck): string {
  if (check.refused) return 'RingCentral refused the workspace’s sign-in. Checks are paused until an administrator fixes it in Settings › RingCentral.';
  if (check.byHand) return 'RingCentral is checked by hand for this person.';
  if (check.waiting) return 'RingCentral asked us to wait, so this shows the last read. The next one starts by itself.';
  if (!check.reachable) return 'Couldn’t reach RingCentral.';
  const line = check.lines.RINGCENTRAL;
  if (!line) return '';
  if (line.verdict === 'MATCHES') return 'RingCentral matches.';
  if (line.verdict === 'DIFFERS' && line.state === 'ENABLED') return `RingCentral says ${line.extension ? `ext. ${line.extension}` : 'the user'} is still enabled.`;
  return `${rcLabel(line).label}.`;
}
/** Whether RingCentral has something to check on this checklist (an older API, checks off or by hand: nothing). */
export const rcChecks = (check: RcCheck | null | undefined): check is RcCheck => !!check?.on && !check.byHand && (!!check.lines.RINGCENTRAL || !check.reachable);
