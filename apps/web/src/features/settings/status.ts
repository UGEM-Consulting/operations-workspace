import type { HelpSettings, ItCover, ItTargets } from '@/lib/api-schemas';
import type { ClaudeSettings } from '@/features/insurance/types';
import type { GoogleConnections, GoogleSettings } from '@/features/google/types';
import type { RcConnections, RcSettings } from '@/features/ringcentral/types';
import { jwtEnding, possessive, refusedTitle, showsMain } from '../ringcentral/connection-words.ts';

/**
 * Section 78: what Settings' Overview and its list say about each page, worked out from the settings the pages already read.
 * Every input may be missing (an older API answers 404, or a page's endpoint failed): its page then shows no state, and a page
 * with no input at all is left out of the list.
 */
export type SettingsPage = 'signin' | 'it' | 'help' | 'claude' | 'google' | 'ringcentral';
export type Tone = 'neutral' | 'success' | 'info' | 'warning' | 'danger';
export interface Need { key: string; page: SettingsPage; tone: 'warning' | 'danger'; title: string; text: string; action: string; /** The button's full name, when several rows have the same one. */ actionLabel?: string; href: string }
export interface AreaState { page: SettingsPage; states: { label: string; tone: Tone }[] }
export interface SettingsInputs {
  mfaRequiredFor?: string | null; targets?: ItTargets | null; cover?: ItCover | null; help?: HelpSettings | null; claude?: ClaudeSettings | null;
  google?: GoogleSettings | null; connections?: GoogleConnections | null;
  /** Section 85: RingCentral's connection. */
  ringcentral?: RcSettings | null;
  /** Section 89: each MC's own; missing for the emergency administrator. */
  rcConnections?: RcConnections | null;
  /** Pages whose settings couldn't be read just now (not an older API): they stay in the list, marked, so the page can say why. */
  failedPages?: SettingsPage[];
  /** Whether Staff accounts has its own page here (an older API keeps the staff list on Sign-in). */
  staffAccounts?: boolean;
}
export interface SettingsStatus { areas: Partial<Record<SettingsPage, AreaState>>; needs: Need[]; marks: Partial<Record<SettingsPage, 'warning' | 'danger'>> }

const DAY = 86_400_000;
/** A day in the workspace's time zone, written the same on the server and in the browser (Needs you's text is a string). */
const easternDay = (iso: string) => new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(iso));
const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;
const nearLimit = (used: number | undefined, limit: number | undefined) => used !== undefined && limit !== undefined && limit > 0 && used / limit >= 0.9;

export function settingsStatus(input: SettingsInputs, now = Date.now()): SettingsStatus {
  const areas: SettingsStatus['areas'] = {}, needs: Need[] = [];
  const live = input.connections?.connections.filter(connection => connection.state !== 'REMOVED') ?? [];

  // Sign-in: who must use two-step verification, and how many Google accounts let staff sign in.
  const signIn: AreaState['states'] = [];
  if (input.mfaRequiredFor) signIn.push({ label: input.mfaRequiredFor === 'ALL_STAFF' ? 'Two-step: all staff' : 'Two-step: administrators only', tone: 'neutral' });
  const mainSignIn = input.google?.signIn ? input.google.signIn.on : input.connections?.main.parts.signIn;
  if (mainSignIn !== undefined && (input.google?.connected || input.connections?.main.connected)) {
    const accounts = 1 + live.length, on = (mainSignIn ? 1 : 0) + live.filter(connection => connection.parts.signIn).length;
    signIn.push({ label: on === 0 ? 'Google sign-in off' : accounts === 1 ? 'Google sign-in on' : `Google sign-in: ${on} of ${accounts} accounts`, tone: on ? 'success' : 'neutral' });
  }
  if (input.mfaRequiredFor) areas.signin = { page: 'signin', states: signIn };

  // IT work: the setup target, and whether anyone can step in when IT is away.
  if (input.targets || input.cover) {
    const states: AreaState['states'] = [];
    if (input.targets) states.push({ label: `Setup in ${plural(input.targets.setupDays, 'business day')}`, tone: 'neutral' });
    if (input.cover && !input.cover.emergency.some(account => account.status === 'ACTIVE')) {
      states.push({ label: 'No emergency administrator', tone: 'warning' });
      needs.push({ key: 'emergency', page: 'it', tone: 'warning', title: 'No emergency administrator', text: 'If you are away or lose your authenticator, nobody can manage staff accounts.', action: 'Set one up', href: input.staffAccounts === false ? '/settings/sign-in' : '/staff-accounts' });
    }
    areas.it = { page: 'it', states };
  }

  // Help requests: how many groups take /it, and whether group chats are read.
  if (input.help) {
    const groups = input.help.groups.filter(group => group.helpOn).length;
    const states: AreaState['states'] = [{ label: groups ? `/it in ${plural(groups, 'group')}` : 'No groups take /it', tone: groups ? 'success' : 'neutral' }];
    if (input.help.settings.keywordsOn !== undefined) states.push({ label: input.help.settings.keywordsOn ? 'Group chats read' : 'Group chats not read', tone: input.help.settings.keywordsOn ? 'info' : 'neutral' });
    areas.help = { page: 'help', states };
  }

  // Claude: connected or not, and how many of its uses are on (only the ones this API sends).
  if (input.claude) {
    const claude = input.claude, help = input.help?.settings;
    const uses = [claude.on, claude.translate?.on, help?.claudeSorts, help?.keywordsOn, claude.itAdmin?.guidesOn, claude.itAdmin?.planOn, claude.itAdmin?.draftsOn, claude.coDriver?.on, claude.coDriver?.images, claude.claimsCoDriver?.on]
      .filter((value): value is boolean => value !== undefined);
    const on = uses.filter(Boolean).length;
    areas.claude = { page: 'claude', states: [{ label: claude.connected ? 'Connected' : 'Not connected', tone: claude.connected ? 'success' : 'neutral' }, { label: `${on} of ${uses.length} uses on`, tone: on ? 'info' : 'neutral' }] };
    if (!claude.connected && on) needs.push({ key: 'claude-connect', page: 'claude', tone: 'warning', title: 'Claude isn’t connected', text: 'Some of its uses are on, but nothing reaches Claude until the API key is in the server’s settings. Keywords and fixed rules decide meanwhile.', action: 'Open Claude', href: '/settings/claude' });
    const full = [
      ['claims', 'Claude for claims', claude.on, claude.used, claude.monthlyLimit],
      ['translate', 'Translations and drafts', claude.translate?.on, claude.translate ? claude.translate.translated + claude.translate.drafted : undefined, claude.translate?.limit],
      ['codriver', 'Co-driver', claude.coDriver?.on, claude.coDriver?.used, claude.coDriver?.limit],
      ['claims-codriver', 'Co-driver for claims', claude.claimsCoDriver?.on, claude.claimsCoDriver?.used, claude.claimsCoDriver?.limit],
    ] as const;
    for (const [key, title, isOn, used, limit] of full) if (claude.connected && isOn && nearLimit(used, limit))
      needs.push({ key: `limit-${key}`, page: 'claude', tone: 'warning', title: `${title}: ${used} of ${limit} used this month`, text: 'At the limit it waits until the 1st. Raise the limit if this month needs more.', action: 'Open Claude', href: '/settings/claude' });
  }

  // Google Workspace: connected accounts, and any MC whose key Google refused or that needs replacing soon.
  if (input.google || input.connections) {
    const mainConnected = input.connections?.main.connected ?? input.google?.connected ?? false;
    const connected = (mainConnected ? 1 : 0) + live.filter(connection => connection.state === 'CONNECTED').length;
    const refused = live.filter(connection => connection.state === 'NEEDS_KEY');
    const states: AreaState['states'] = [{ label: connected ? `${connected} connected` : 'Not connected', tone: connected ? 'success' : 'neutral' }];
    if (refused.length) states.push({ label: `${refused.length} ${refused.length === 1 ? 'needs' : 'need'} a new key`, tone: 'danger' });
    areas.google = { page: 'google', states };
    for (const connection of refused) needs.push({ key: `key-${connection.id}`, page: 'google', tone: 'danger', title: `${connection.mc.name}: Google refused its key`,
      text: 'Its emails are checked by hand, and its actions and sign-in are off, until a new key passes the test.', action: 'Replace key', href: `/settings/google/${connection.id}?replace=1` });
    for (const connection of live) if (connection.state === 'CONNECTED' && connection.replaceBy && Date.parse(connection.replaceBy) - now < 14 * DAY)
      needs.push({ key: `expiry-${connection.id}`, page: 'google', tone: 'warning', title: `${connection.mc.name}: replace its key soon`,
        text: 'Google stops accepting the key after its 90 days. Make a new one in that MC’s Cloud project and replace it here.', action: 'Replace key', href: `/settings/google/${connection.id}?replace=1` });
  }

  // RingCentral (section 85): the main account, connected or not, the checks, and a refused or expiring JWT under Needs you.
  if (input.ringcentral) {
    const rc = input.ringcentral;
    const states: AreaState['states'] = [rc.state === 'REFUSED' ? { label: rc.refusedCode === 'RC_TOKEN_401' ? 'Client ID refused' : 'JWT refused', tone: 'danger' } : rc.state === 'CONNECTED' ? { label: 'Connected', tone: 'success' } : { label: 'Not connected', tone: 'neutral' }];
    if (rc.state !== 'NOT_CONFIGURED') states.push({ label: !rc.checksOn ? 'Checks off' : rc.state === 'REFUSED' ? 'Checks paused' : 'Checks on', tone: rc.checksOn && rc.state === 'CONNECTED' ? 'info' : 'neutral' });
    // Section 89: with MCs' own accounts, how many work and how many don't; the main one counts only while it is shown.
    if (input.rcConnections) {
      const mcs = input.rcConnections.connections, main = showsMain(rc);
      const connected = mcs.filter(one => one.state === 'CONNECTED').length + (main && rc.state === 'CONNECTED' ? 1 : 0), refused = mcs.filter(one => one.state === 'REFUSED').length + (main && rc.state === 'REFUSED' ? 1 : 0);
      // Beside a count of accounts, how many of them are read (slice 2a).
      const read = mcs.filter(one => one.state === 'CONNECTED' && one.checksOn).length + (main && rc.state === 'CONNECTED' && rc.checksOn ? 1 : 0);
      if (mcs.length) states.splice(1, 1, read ? { label: `Checks on for ${read}`, tone: 'info' } : { label: 'Checks off', tone: 'neutral' });
      if (mcs.length || !main) states.splice(0, 1, { label: connected ? `${connected} connected` : 'Not connected', tone: connected ? 'success' : 'neutral' }, ...(refused ? [{ label: `${refused} ${refused === 1 ? 'needs' : 'need'} new credentials`, tone: 'danger' as const }] : []));
    }
    areas.ringcentral = { page: 'ringcentral', states };
    if (rc.state === 'REFUSED') needs.push({ key: 'rc-refused', page: 'ringcentral', tone: 'danger', title: rc.refusedCode === 'RC_TOKEN_401' ? 'RingCentral refused the app’s client ID or secret' : 'RingCentral refused the JWT',
      text: rc.refusedCode === 'RC_TOKEN_401' ? 'Checks are paused and the main company’s numbers show Checked by hand on checklists until Test connection passes.' : 'Checks are paused and the main company’s numbers show Checked by hand on checklists until a new JWT passes Test connection.', action: 'Open RingCentral', href: '/settings/ringcentral' });
    else if (rc.configured && rc.jwtExpiresAt && jwtEnding(rc, now)) {
      const gone = jwtEnding(rc, now) === 'OVER';
      needs.push({ key: 'rc-expiry', page: 'ringcentral', tone: gone ? 'danger' : 'warning', title: gone ? 'RingCentral’s JWT has expired' : 'Replace RingCentral’s JWT soon',
        text: `${gone ? 'It expired' : 'It expires'} ${easternDay(rc.jwtExpiresAt)}. Make a new JWT for the integration user in the developer console and put it in the server’s settings.`, action: 'Open RingCentral', href: '/settings/ringcentral' });
    }
  }

  for (const connection of input.rcConnections?.connections ?? []) {
    const { name } = connection.mc, ending = jwtEnding(connection, now), href = `/settings/ringcentral/${connection.id}`;
    if (connection.state === 'REFUSED') needs.push({ key: `rc-refused-${connection.id}`, page: 'ringcentral', tone: 'danger', title: refusedTitle(connection),
      text: `${connection.refusedCode === 'KEY_UNREADABLE' ? 'If other MCs say the same, put the old RINGCENTRAL_KEYS_ENCRYPTION_KEY back in the API’s settings on Render. If it’s only this one, replace them.' : connection.refusedCode === 'RC_TOKEN_401' ? `Check them against the app in ${possessive(name)} developer console, then replace them.` : connection.checksOn ? `${possessive(name)} numbers are checked by hand until new credentials pass the test.` : `${possessive(name)} checks are off. You can turn them on after new credentials pass the test.`}${connection.refusedAt ? ` Since ${easternDay(connection.refusedAt)}.` : ''}`, action: 'Replace credentials', actionLabel: `Replace credentials for ${name}`, href: `${href}?replace=1` });
    if (ending && connection.jwtExpiresAt) needs.push({ key: `rc-expiry-${connection.id}`, page: 'ringcentral', tone: ending === 'OVER' ? 'danger' : 'warning', title: `${possessive(name)} RingCentral JWT ${ending === 'OVER' ? 'expired' : 'expires'} ${easternDay(connection.jwtExpiresAt)}`,
      text: `Make a new one in ${possessive(name)} developer console and replace it${ending === 'OVER' ? '' : ' before then'}.`, action: `Open ${possessive(name)} connection`, href });
  }

  for (const page of new Set(input.failedPages ?? [])) {
    const area = areas[page] ?? { page, states: [] };
    area.states = [{ label: 'Couldn’t load', tone: 'danger' }, ...area.states];
    areas[page] = area;
  }

  // The list marks a page that has something in Needs you; danger outranks warning.
  const marks: SettingsStatus['marks'] = {};
  for (const need of needs) if (marks[need.page] !== 'danger') marks[need.page] = need.tone;
  needs.sort((a, b) => (a.tone === b.tone ? 0 : a.tone === 'danger' ? -1 : 1));
  return { areas, needs, marks };
}
