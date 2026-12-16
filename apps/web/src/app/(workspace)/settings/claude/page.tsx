import { redirect } from 'next/navigation';
import { apiRequest, requirePage } from '@/lib/auth';
import { claimGroupsSchema, readResponse } from '@/lib/api-schemas';
import { PageCrumb } from '@/components/shell-context';
import type { ClaimGroups } from '@/features/insurance/reports';
import { ClaudeSettingsPage } from '@/features/settings/claude-page';
import { readSetting, requireSetting } from '@/features/settings/load';
import { SettingsTitle } from '@/features/settings/settings-title';
export const metadata = { title: 'Claude' };

/**
 * Settings › Claude (sections 61 to 76, regrouped in section 78): every use of Claude by who it serves. An older API answers 404,
 * and so does this page. How Claude did on claims has its own page; its old address (?period=) goes there.
 */
export default async function ClaudeSettingsRoute({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requirePage('settings');
  const { period } = await searchParams;
  if (typeof period === 'string') redirect(`/settings/claude/results?period=${encodeURIComponent(period)}`);
  const [settings, help, groups] = await Promise.all([requireSetting('claude'), readSetting('help'), apiRequest('claim-reports/groups')]);
  // Try a message checks against the saved claims keywords; left out when the groups can't be read.
  const saved = groups.ok ? (await readResponse<ClaimGroups>(groups, 'claim groups', claimGroupsSchema).catch(() => null))?.settings ?? null : null;
  const helpData = help.state === 'ok' ? help.data : null;
  return <><PageCrumb label="Claude" />
    <SettingsTitle title="Claude" description="What Claude reads, each part’s switch and its monthly limit. Claude is Anthropic’s service, outside the company." />
    <ClaudeSettingsPage settings={settings} help={helpData} helpFailed={help.state === 'failed'} keywords={saved?.keywords ?? null} keywordsOn={saved?.keywordsOn ?? true} /></>;
}
