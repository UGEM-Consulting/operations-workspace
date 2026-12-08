import { notFound } from 'next/navigation';
import { apiRequest, requirePage } from '@/lib/auth';
import { claimGroupsSchema, claudeSettingsSchema, readResponse } from '@/lib/api-schemas';
import { ClaudeSettingsView } from '@/features/insurance/claude';
import type { ClaimGroups } from '@/features/insurance/reports';
import type { ClaudeSettings } from '@/features/insurance/types';
export const metadata = { title: 'Claude' };
/** Admin › Settings › Claude (section 61: ClaudeSettingsScreen). An older API answers 404, and so does this page. */
export default async function ClaudeSettingsPage() {
  await requirePage('settings');
  const [response, groups] = await Promise.all([apiRequest('claude-settings'), apiRequest('claim-reports/groups')]);
  if (response.status === 404 || response.status === 403) notFound();
  if (!response.ok) throw new Error('Unable to load the Claude settings');
  const settings = await readResponse<ClaudeSettings>(response, 'Claude settings', claudeSettingsSchema);
  // Try a message checks against the saved keywords and Look for keywords; left out when the groups can't be read.
  const saved = groups.ok ? (await readResponse<ClaimGroups>(groups, 'claim groups', claimGroupsSchema)).settings : null;
  return <ClaudeSettingsView settings={settings} keywords={saved?.keywords ?? null} keywordsOn={saved?.keywordsOn ?? true} />;
}
