import { apiRequest, requirePage } from '@/lib/auth';
import { claimListSchema, readResponse } from '@/lib/api-schemas';
import { ClaimsListView } from '@/features/insurance/claims';
import { CLAIM_DEFAULTS, type ClaimList } from '@/features/insurance/types';
export const metadata = { title: 'Claims' };
/** Claims (section 50: ClaimsListScreen). */
export default async function ClaimsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requirePage('claims');
  const params = await searchParams;
  const filters = Object.fromEntries(Object.entries(CLAIM_DEFAULTS).map(([key, value]) => [key, typeof params[key] === 'string' ? params[key].slice(0, 100) : value]));
  const response = await apiRequest(`claims?${new URLSearchParams(Object.entries(filters).filter(([, value]) => value))}`);
  if (response.status === 400) return <ClaimsListView data={{ items: [], counts: {}, mcs: [], staleDays: 30 }} filters={filters} />;
  if (!response.ok) throw new Error('Unable to load claims');
  return <ClaimsListView data={await readResponse<ClaimList>(response, 'claims', claimListSchema)} filters={filters} />;
}
