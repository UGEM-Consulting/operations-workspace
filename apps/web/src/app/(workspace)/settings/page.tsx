import Link from 'next/link';
import { apiRequest, requirePage, type StaffUser } from '@/lib/auth';
import { claudeSettingsSchema, helpSettingsSchema, itCoverSchema, itTargetsSchema, readResponse, type HelpSettings, type ItCover, type ItTargets } from '@/lib/api-schemas';
import { HelpSettingsCard } from '@/features/settings/help-settings';
import { ClaudeSettingsLink } from '@/features/insurance/claude-link';
import type { ClaudeSettings } from '@/features/insurance/types';
import { UserManagement } from '@/features/users/user-management';
import { USER_DEFAULTS } from '@/lib/navigation';
import { MfaAdministration } from '@/features/users/mfa-administration';
import { ItCoverCard, ItTargetsCard } from '@/features/settings/it-settings';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { PageHeader } from '@/components/workspace-ui';
export const metadata = { title: 'Settings' };

function Group({ title, description, children }: { title: string; description: string; children: React.ReactNode }) {
  return <section className="space-y-4" aria-label={title}><div><h2 className="text-base font-semibold">{title}</h2><p className="text-sm text-muted-foreground">{description}</p></div>{children}</section>;
}
const LinkCard = ({ title, description, href }: { title: string; description: string; href: string }) =>
  <Card><CardHeader className="pb-4" title={title} description={description} actions={<Button asChild size="sm" variant="outline"><Link href={href}>Open</Link></Button>} /></Card>;

/** Settings grouped (section 67 part 2): Security, Messages, IT and Records, each saying what it changes. */
export default async function SettingsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const identity = await requirePage('settings');
  const params = await searchParams;
  const filters = Object.fromEntries(Object.entries(USER_DEFAULTS).map(([key, value]) => [key, typeof params[key] === 'string' ? params[key].slice(0, 100) : value]));
  const [response, security, claude, targets, cover, help] = await Promise.all([apiRequest('users'), apiRequest('settings/security'), apiRequest('claude-settings'), apiRequest('settings/it-targets'), apiRequest('settings/it-cover'), apiRequest('settings/help')]);
  // Section 71: an older API has no Google settings (404), and the card isn't shown.
  const google = await apiRequest('google/settings').then(found => found.ok).catch(() => false);
  if (!response.ok) throw new Error('Unable to load users');
  if (!security.ok) throw new Error('Unable to load security settings');
  const [users, { mfaRequiredFor }] = await Promise.all([readResponse<StaffUser[]>(response, 'users'), readResponse<{ mfaRequiredFor: string }>(security, 'security settings')]);
  // An older API has no Claude settings or IT targets (404), and those cards aren't shown.
  const claudeSettings = claude.ok ? await readResponse<ClaudeSettings>(claude, 'Claude settings', claudeSettingsSchema).catch(() => null) : null;
  const itTargets = targets.ok ? await readResponse<ItTargets>(targets, 'IT targets', itTargetsSchema).catch(() => null) : null;
  const itCover = cover.ok ? await readResponse<ItCover>(cover, 'Cover when IT is away', itCoverSchema).catch(() => null) : null;
  const helpSettings = help.ok ? await readResponse<HelpSettings>(help, 'Help requests', helpSettingsSchema).catch(() => null) : null;
  // Staff accounts has its own page; an older API without that navigation item still gets the list here.
  const separate = identity.navigation.some(item => item.key === 'users');
  const has = (key: string) => identity.navigation.some(item => item.key === key);
  return <div className="space-y-8"><PageHeader title="Settings" description="Workspace-wide settings, grouped by what they change." />
    <Group title="Security" description="Who must use two-step verification. Staff accounts and their sign-ins are on their own pages.">
      {!separate && <UserManagement users={users} currentUserId={identity.user.id} filters={filters} />}
      <MfaAdministration users={users} currentUserId={identity.user.id} policy={mfaRequiredFor} />
      {has('staffsecurity') && <LinkCard title="Security" description="Lockouts, trusted devices, last sign-ins and the security history." href="/staff-security" />}
    </Group>
    <Group title="Messages" description="What the workspace sends by Telegram, and what Claude reads.">
      {has('telegram') && <LinkCard title="Telegram" description="Linked groups and where each alert goes." href="/telegram" />}
      {claudeSettings && <ClaudeSettingsLink settings={claudeSettings} />}
      {has('systemhealth') && <LinkCard title="System health" description="Messages that weren’t delivered, and the background jobs." href="/system-health" />}
    </Group>
    {(itTargets || itCover || google || helpSettings || has('it')) && <Group title="IT" description="When IT’s work is due, who covers when IT is away, and the Google Workspace checks.">
      {itTargets && <ItTargetsCard targets={itTargets} />}
      {itCover && <ItCoverCard cover={itCover} />}
      {helpSettings && <HelpSettingsCard data={helpSettings} />}
      {/* Section 68 part 3: how to do each checklist step; checked guides show on checklists. */}
      {has('it') && <LinkCard title="IT guides" description="How to do each checklist step. Checked guides show on IT’s checklists." href="/it/guides" />}
      {google && <LinkCard title="Google Workspace" description="Read-only checks: what Google says on IT’s checklists and Compared with Google." href="/settings/google" />}
    </Group>}
    {has('retention') && <Group title="Records" description="How long records are kept, and deleting them when their time is up.">
      <LinkCard title="Keeping records" description="The schedule, what is due and the deleting switch." href="/retention" />
    </Group>}
  </div>;
}
