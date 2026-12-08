import { notFound } from 'next/navigation';
import { apiRequest, requirePage } from '@/lib/auth';
import { claimDetailSchema, readResponse } from '@/lib/api-schemas';
import { ClaimPage } from '@/features/insurance/claim-page';
import type { ClaimDetail } from '@/features/insurance/types';
export const metadata = { title: 'Claim' };
/** One claim (section 50: ClaimScreen). */
export default async function ClaimDetailPage({ params }: { params: Promise<{ id: string }> }) {
  await requirePage('claims');
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const response = await apiRequest(`claims/${id}`);
  if (response.status === 404) notFound();
  if (!response.ok) throw new Error('Unable to load the claim');
  return <ClaimPage data={await readResponse<ClaimDetail>(response, 'claim', claimDetailSchema)} />;
}
