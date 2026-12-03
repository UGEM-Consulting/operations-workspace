import { apiRequest, requirePage } from '@/lib/auth';
import { readResponse } from '@/lib/api-schemas';
import { ClaimsImportView } from '@/features/insurance/claims-import';
import type { PolicyList } from '@/features/insurance/types';
export const metadata = { title: 'Add claims from a spreadsheet' };
/** The one-time spreadsheet import (section 50: ClaimImportScreen). */
export default async function ClaimsImportPage() {
  await requirePage('claims');
  const response = await apiRequest('insurance/policies');
  if (!response.ok) throw new Error('Unable to load the MCs');
  return <ClaimsImportView mcs={(await readResponse<PolicyList>(response, 'MCs')).mcs} />;
}
