import { apiRequest, requirePage } from '@/lib/auth';
import { readResponse } from '@/lib/api-schemas';
import { GroupsView, type ClaimGroups } from '@/features/insurance/reports';
export const metadata = { title: 'Groups and keywords' };
/** Groups and keywords for claim reports (section 50: ClaimTelegramSettingsScreen). */
export default async function GroupsPage() {
  await requirePage('claimreports');
  const response = await apiRequest('claim-reports/groups');
  if (!response.ok) throw new Error('Unable to load the groups');
  return <GroupsView data={await readResponse<ClaimGroups>(response, 'claim groups')} />;
}
