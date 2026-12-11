import { apiRequest, requirePage } from '@/lib/auth';
import { chargeListSchema, readResponse } from '@/lib/api-schemas';
import { ChargesView } from '@/features/insurance/claims';
import type { ChargeList } from '@/features/insurance/types';
export const metadata = { title: 'Driver charges' };
/** Driver charges (section 50: ClaimChargesScreen); ?decision=UNDECIDED shows only the claims not decided yet. */
export default async function ChargesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requirePage('claims');
  const undecidedOnly = (await searchParams).decision === 'UNDECIDED';
  const response = await apiRequest('claims/charges');
  if (!response.ok) throw new Error('Unable to load driver charges');
  return <ChargesView data={await readResponse<ChargeList>(response, 'driver charges', chargeListSchema)} undecidedOnly={undecidedOnly} show={typeof (await searchParams).show === 'string' ? String((await searchParams).show) : ''} />;
}
