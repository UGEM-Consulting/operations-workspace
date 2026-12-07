import { apiRequest, requirePage } from '@/lib/auth';
import { readResponse } from '@/lib/api-schemas';
import { ChargesView } from '@/features/insurance/claims';
import type { ChargeList } from '@/features/insurance/types';
export const metadata = { title: 'Driver charges' };
/** Driver charges (section 50: ClaimChargesScreen). */
export default async function ChargesPage() {
  await requirePage('claims');
  const response = await apiRequest('claims/charges');
  if (!response.ok) throw new Error('Unable to load driver charges');
  return <ChargesView data={await readResponse<ChargeList>(response, 'driver charges')} />;
}
