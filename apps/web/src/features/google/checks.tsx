'use client';
import { Alert } from '@/components/ui/alert';
import { LocalTime } from '@/components/ui/local-time';
import { Badge, type StatusTone } from '@/components/ui/status-badge';
import { possessive, type GoogleCheck, type GoogleLine, type GoogleOtherCheck } from './types';

/**
 * Section 71 part 2 (GoogleCheckedSetupScreen, GoogleCheckedRemovalScreen, GoogleUnreachableScreen): what Google says under
 * each Google step of an IT checklist. It never completes or reopens a step: the status stays IT's.
 */
const STATE: Record<string, string> = { ACTIVE: 'Active in Google', SUSPENDED: 'Suspended in Google', ARCHIVED: 'Archived in Google', NOT_FOUND: 'Not in Google',
  MEMBER: 'In the Dispatch group', NOT_MEMBER: 'Not in the Dispatch group' };
const STILL: Record<string, string> = { ACTIVE: 'Still active in Google', MEMBER: 'Still in the Dispatch group' };
function lineWords(line: GoogleLine): [StatusTone, string] {
  if (line.verdict === 'MATCHES') return ['success', 'Confirmed in Google'];
  if (line.verdict === 'DIFFERS') return ['danger', STILL[line.state] ?? STATE[line.state] ?? 'Doesn’t match Google'];
  // Not done yet: what Google says now, with "yet" while the step still asks for it.
  if (line.state === 'NOT_FOUND' && line.expected === 'ACTIVE') return ['neutral', 'Not in Google yet'];
  if (line.state === 'NOT_MEMBER' && line.expected === 'MEMBER') return ['warning', 'Not in the Dispatch group yet'];
  return ['info', STATE[line.state] ?? 'Checked in Google'];
}
const detail = (check: GoogleCheck, line: GoogleLine) => {
  const what = line.state === 'MEMBER' || line.state === 'NOT_MEMBER' ? (line.state === 'MEMBER' ? 'a member' : 'not a member')
    : line.state === 'NOT_FOUND' ? 'no such user' : `${STATE[line.state].replace(' in Google', '').toLowerCase()}${check.user?.orgUnitPath ? ` in ${check.user.orgUnitPath}` : ''}`;
  return what;
};

/** The line under one Google step, for a checklist item's meta; null when Google says nothing about it. */
export function googleLine(check: GoogleCheck | null | undefined, key: string) {
  const line = check?.lines?.[key];
  if (!check || !line) return null;
  const [tone, words] = lineWords(line);
  // Section 75 (McGoogleSetupCheckScreen): an MC's email names its own Google ("Not in Lakeside’s Google yet").
  const label = check.account?.mcName ? words.replace(/\bGoogle\b/, `${possessive(check.account.mcName)} Google`) : words;
  return <span className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
    <Badge tone={tone} label={label}/>
    <span>{detail(check, line)} · {check.reachable ? 'checked' : 'as of'} <LocalTime iso={check.checkedAt} format="datetime"/>{check.reachable ? '' : ' (couldn’t check again)'}</span>
  </span>;
}

/** Section 88: the same line for one of a leaver's emails at another company; its Google is named only when it isn't the row's company. */
export function OtherGoogleLine({ check, company }: { check: GoogleOtherCheck | null | undefined; company: string }) {
  if (!check?.line) return null;
  const { line } = check, [tone, words] = check.alias ? ['warning' as const, 'Alias of another account'] : lineWords(line);
  const whose = check.main ? 'our Google' : check.mcName && check.mcName !== company ? `${possessive(check.mcName)} Google` : null;
  const label = !whose || check.alias ? words : words.replace(/\bGoogle\b/, whose);
  const what = check.alias ? null : line.state === 'NOT_FOUND' ? 'no such user' : `${line.verdict === 'MATCHES' ? `${STATE[line.state].replace(' in Google', '').toLowerCase()} ` : ''}${check.orgUnitPath ? `in ${check.orgUnitPath}` : ''}`.trim();
  return <>
    <Badge tone={tone} label={label}/>
    <span>{what ? `${what} · ` : ''}{check.reachable ? 'checked' : 'as of'} <LocalTime iso={check.checkedAt} format="datetime"/>{check.reachable ? '' : ' (couldn’t check again)'}</span>
  </>;
}

/** Above the checklist: Google couldn't be reached, a step doesn't match Google, or the email is another company's. */
export function GoogleCheckAlerts({ check }: { check: GoogleCheck | null | undefined }) {
  if (!check?.on || !check.email) return null;
  if (check.otherDomain) return <Alert tone="info" title="Checked by hand">{check.email} is at a Google account the workspace doesn’t read: no connection with its checks on for that domain.</Alert>;
  const differs = Object.values(check.lines ?? {}).some(line => line?.verdict === 'DIFFERS');
  return <>
    {!check.reachable && <Alert tone="warning" title="Couldn’t reach Google">{check.user
      ? <>What Google says below is from the last good read{check.checkedAt ? <>, <LocalTime iso={check.checkedAt}/></> : ''}.</>
      : <>Nothing was checked: {check.email} isn’t in the last read, so Google’s steps show no result.</>} The checklist still works: record what you did as before.</Alert>}
    {differs && <Alert tone="danger" title="Google doesn’t match this checklist">A step marked Completed doesn’t match what Google says. Nothing was changed: check the account in the Admin console, then update the step if it needs it.</Alert>}
  </>;
}

/** Whether Google has something to check on this checklist. */
export const googleChecks = (check: GoogleCheck | null | undefined): check is GoogleCheck => !!check?.on && ((!!check.email && !check.otherDomain) || !!check.others?.some(other => other.line || !other.why));
/** Google's part of the status line after Check now (features/ringcentral/checks useCheckNow, one button for both systems). */
export function googleSummary(check: GoogleCheck): string {
  if (!check.on) return 'The Google checks are off now.';
  const others = check.others ?? [];
  // Section 88: only what was read just now counts, and what wasn't is named.
  const main = !!check.email && !check.otherDomain, missed = others.filter(other => !other.why && !other.reachable);
  const read = others.filter(other => other.reachable && other.line);
  if (!read.length && (main || !missed.length ? !check.reachable : true)) return 'Couldn’t reach Google. Try again in a few minutes.';
  const unread = [...new Set([...(main && !check.reachable ? ['our Google'] : []), ...missed.map(other => other.main || !other.mcName ? 'our Google' : `${possessive(other.mcName)} Google`)])];
  const said = unread.length ? `Couldn’t reach ${unread.join(' or ')}: try again in a few minutes.` : '';
  const lines = [...(check.reachable ? Object.values(check.lines ?? {}) : []), ...read.map(other => other.line)].filter((line): line is GoogleLine => !!line);
  const open = lines.filter(line => line.verdict !== 'MATCHES');
  return [!open.length ? lines.length && !said ? 'Google matches.' : '' : `${[...new Set(open.map(line => lineWords(line)[1]))].join('. ')}.`, said].filter(Boolean).join(' ');
}
