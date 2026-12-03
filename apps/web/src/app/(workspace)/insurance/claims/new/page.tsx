import { apiRequest, requirePage } from '@/lib/auth';
import { readResponse } from '@/lib/api-schemas';
import { NewClaimView } from '@/features/insurance/claims';
import type { ClaimDetail, PolicyList } from '@/features/insurance/types';
export const metadata = { title: 'New claim' };
/** New claim (section 50: ClaimNewScreen). */
export default async function NewClaimPage() {
  await requirePage('claims');
  const response = await apiRequest('insurance/policies');
  if (!response.ok) throw new Error('Unable to load policies');
  const policies = await readResponse<PolicyList>(response, 'policies');
  return <NewClaimView options={{ mcs: policies.mcs, policies: policies.items as unknown as ClaimDetail['policies'] }} />;
}
