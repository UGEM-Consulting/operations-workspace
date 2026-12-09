import { apiRequest, requirePage } from '@/lib/auth';
import { claimGroupsSchema, keywordResultsSchema, readResponse } from '@/lib/api-schemas';
import { GroupsView, type ClaimGroups } from '@/features/insurance/reports';
import type { KeywordResults } from '@/features/insurance/types';
export const metadata = { title: 'Groups and keywords' };
/** Groups and keywords for claim reports (section 50: ClaimTelegramSettingsScreen; sections 60 and 61 add Try a message and Claude, section 64 What each keyword found). */
export default async function GroupsPage() {
  await requirePage('claimreports');
  const [response, found] = await Promise.all([apiRequest('claim-reports/groups'), apiRequest('claim-reports/keyword-results')]);
  if (!response.ok) throw new Error('Unable to load the groups');
  // Section 64: an older API answers 404 and the card doesn't show; any other failure leaves it out too, since the settings still work.
  const keywordResults = found.ok ? await readResponse<KeywordResults>(found, 'keyword results', keywordResultsSchema).catch(() => null) : null;
  return <GroupsView data={await readResponse<ClaimGroups>(response, 'claim groups', claimGroupsSchema)} keywordResults={keywordResults} />;
}
