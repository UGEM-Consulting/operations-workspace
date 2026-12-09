import { notFound } from 'next/navigation';
import { apiRequest, requirePage } from '@/lib/auth';
import { claimGroupsSchema, claudeResultsSchema, claudeSettingsSchema, readResponse } from '@/lib/api-schemas';
import { ClaudeSettingsView } from '@/features/insurance/claude';
import type { ClaimGroups } from '@/features/insurance/reports';
import { claudePeriod, claudePeriods, type ClaudeResults, type ClaudeSettings } from '@/features/insurance/types';
export const metadata = { title: 'Claude' };
/** Admin › Settings › Claude (section 61: ClaudeSettingsScreen; section 64 adds Is Claude helping?). An older API answers 404, and so does this page. */
export default async function ClaudeSettingsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requirePage('settings');
  const period = claudePeriod((await searchParams).period);
  const [response, groups, results] = await Promise.all([apiRequest('claude-settings'), apiRequest('claim-reports/groups'),
    apiRequest(`claude-settings/results${period ? `?period=${encodeURIComponent(period)}` : ''}`)]);
  if (response.status === 404 || response.status === 403) notFound();
  if (!response.ok) throw new Error('Unable to load the Claude settings');
  const settings = await readResponse<ClaudeSettings>(response, 'Claude settings', claudeSettingsSchema);
  // Try a message checks against the saved keywords and Look for keywords; left out when the groups can't be read.
  const saved = groups.ok ? (await readResponse<ClaimGroups>(groups, 'claim groups', claimGroupsSchema)).settings : null;
  // Section 64: an older API answers 404 and the card doesn't show; any other failure leaves it out too, since the settings still work.
  const helping = results.ok ? await readResponse<ClaudeResults>(results, 'Claude results', claudeResultsSchema).catch(() => null) : null;
  return <ClaudeSettingsView settings={settings} keywords={saved?.keywords ?? null} keywordsOn={saved?.keywordsOn ?? true} helping={helping} periods={claudePeriods()} />;
}
