import { apiRequest, requirePage } from '@/lib/auth';
import { policyListSchema, readResponse } from '@/lib/api-schemas';
import { PoliciesView } from '@/features/insurance/policies';
import type { PolicyList } from '@/features/insurance/types';
export const metadata = { title: 'Policies' };
/** Insurance policies per MC (section 50: PoliciesScreen). */
export default async function PoliciesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requirePage('policies');
  const archived = (await searchParams).archived === '1';
  const response = await apiRequest(`insurance/policies${archived ? '?archived=1' : ''}`);
  if (!response.ok) throw new Error('Unable to load policies');
  return <PoliciesView data={await readResponse<PolicyList>(response, 'policies', policyListSchema)} archived={archived} />;
}
