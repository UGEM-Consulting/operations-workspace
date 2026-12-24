import type { StatusTone } from '../../components/ui/status-badge.tsx';
import { phoneLabel } from '../../lib/phone.ts';
import { possessive, refusedWhat } from './connection-words.ts';
import type { RcCheck, RcLine } from './types.ts';

/** Whose RingCentral a check asked: an MC's by name, the main company's as plain RingCentral (section 89). */
export const whose = (mcName: string | null | undefined) => mcName ? `${possessive(mcName)} RingCentral` : 'RingCentral';
/** Section 85, slice 2 (RcStatesScreen): the badge on the RingCentral step's line. Red only when IT marked it Completed and RingCentral differs. */
export function rcLabel(line: RcLine, mcName?: string | null): { tone: StatusTone; label: string } {
  const says = badge(line);
  return { ...says, label: says.label.replace('RingCentral', whose(mcName)) };
}
function badge(line: RcLine): { tone: StatusTone; label: string } {
  const differs = line.verdict === 'DIFFERS';
  if (line.theirs) return { tone: 'warning', label: 'Still on their own user' };
  if (line.byEmail && line.expected === 'ENABLED') return { tone: 'info', label: 'Found in RingCentral' };
  if (line.verdict === 'MATCHES' && line.keptFor) return { tone: 'success', label: 'Enabled in RingCentral' };
  if (line.verdict === 'MATCHES') return { tone: 'success', label: 'Confirmed in RingCentral' };
  switch (line.state) {
    case 'ENABLED': return differs ? { tone: 'danger', label: 'Still enabled in RingCentral' } : { tone: 'neutral', label: 'Enabled in RingCentral' };
    case 'DISABLED': return { tone: differs ? 'danger' : 'neutral', label: 'Disabled in RingCentral' };
    case 'NOT_ACTIVATED': return differs ? { tone: 'danger', label: 'Not disabled in RingCentral' } : { tone: 'info', label: 'Not activated yet in RingCentral' };
    case 'OTHER_EXTENSION': return { tone: differs ? 'danger' : 'warning', label: 'Extension differs in RingCentral' };
    case 'NOT_FOUND': return differs ? { tone: 'danger', label: 'Not in RingCentral' } : { tone: 'neutral', label: line.expected === 'ENABLED' ? 'Not in RingCentral yet' : 'Not in RingCentral' };
    default: return { tone: 'neutral', label: 'Status not clear in RingCentral' };
  }
}
export const STATUS: Partial<Record<RcLine['state'], string>> = { ENABLED: 'enabled', DISABLED: 'disabled', NOT_ACTIVATED: 'waiting for their first sign-in' };
/** The words beside the badge: what was found, never a code. */
export function rcDetail(check: RcCheck, line: RcLine): string {
  const ext = line.extension ? `ext. ${line.extension}` : 'no extension', where = check.number ? `${phoneLabel(check.number)} on ${ext}` : ext;
  if (line.theirs) return `${where}; give the number to ${line.keptFor}’s user`;
  if (line.byEmail) return `by the company email, ${ext}${STATUS[line.state] ? `, ${STATUS[line.state]}` : ''}; no number recorded here`;
  if (line.companyLine && line.state !== 'NOT_FOUND') return `${where}, recorded here as a company line`;
  if (line.keptFor && line.state !== 'NOT_FOUND') return `${where}, kept for ${line.keptFor}, who has the number now`;
  switch (line.state) {
    case 'NOT_FOUND': return check.number ? `no user has ${phoneLabel(check.number)}` : 'no user with their company email';
    case 'OTHER_EXTENSION': return `RingCentral has ${where}, not the extension recorded here`;
    default: return STATUS[line.state] ? `${where}, ${STATUS[line.state]}` : where;
  }
}
/** Beside “Checked by hand”: why nothing was looked up. A refusal's day follows it on the page. */
export function byHandWords(check: RcCheck): string {
  const mc = check.mcName ? possessive(check.mcName) : 'the main company’s';
  switch (check.why) {
    case 'NOT_CONNECTED': return `${mc} RingCentral isn’t connected`;
    case 'CHECKS_OFF': return `the checks of ${mc} RingCentral are off`;
    case 'NOT_TESTED': return `the credentials of ${mc} RingCentral haven’t passed a test`;
    case 'UNREADABLE': return `the credentials of ${mc} RingCentral can’t be opened`;
    case 'REFUSED': return `RingCentral refused ${mc} ${refusedWhat(check.refusedCode).replace('the ', '')}`;
    case 'NOT_LISTED': return 'not one of the test users, the only ones staging reads';
    case 'NO_ACCOUNT': return 'not looked up: we don’t know which company’s RingCentral to check';
    default: return 'not looked up: the workspace reads only the main company’s RingCentral';
  }
}
/** RingCentral's part of the status line after Check now. */
export function rcSummary(check: RcCheck): string {
  const system = whose(check.mcName);
  if (check.refused) return check.mcName ? `RingCentral refused ${possessive(check.mcName)} sign-in. Its checks are paused until an administrator replaces the credentials in Settings › RingCentral.` : 'RingCentral refused the workspace’s sign-in. Checks are paused until an administrator fixes it in Settings › RingCentral.';
  if (!check.on) return 'The RingCentral checks are off now.';
  if (check.byHand) return 'RingCentral is checked by hand for this person.';
  const line = check.lines.RINGCENTRAL;
  if (check.waiting) return line ? 'RingCentral asked us to wait, so this shows the last read. The next one starts by itself.' : 'RingCentral asked us to wait, so nothing was checked. Try again in a few minutes.';
  if (!check.reachable) return `Couldn’t reach ${system}${line ? ', so this shows the last read' : ''}. Try again in a few minutes.`;
  if (!line) return '';
  if (line.verdict === 'MATCHES') return `${system} matches.`;
  if (line.byEmail) return `${system} has a user with their company email${STATUS[line.state] ? `, ${STATUS[line.state]}` : ''}.`;
  if (line.verdict === 'DIFFERS' && line.state === 'ENABLED') return `${system} says ${line.extension ? `ext. ${line.extension}` : 'the user'} is still enabled.`;
  return `${rcLabel(line, check.mcName).label}.`;
}
/** Whether RingCentral has something to check on this checklist (an older API, checks off or by hand: nothing). */
export const rcChecks = (check: RcCheck | null | undefined): check is RcCheck => !!check?.on && !check.byHand && (!!check.lines.RINGCENTRAL || !check.reachable);
