import { apiRequest, requirePage } from '@/lib/auth';
import { readResponse } from '@/lib/api-schemas';
import { ClaimsImportView } from '@/features/insurance/claims-import';

export const metadata = { title: 'Add claims from a spreadsheet' };
/** The one-time spreadsheet import (section 50: ClaimImportScreen). */
export default async function ClaimsImportPage() {
  await requirePage('claims');
  // Every MC, archived ones too: a tab of old claims may be an MC that was archived since (the API matches them on purpose).
  const response = await apiRequest('claims/import/options');
  if (!response.ok) throw new Error('Unable to load the MCs');
  return <ClaimsImportView mcs={(await readResponse<{ mcs: { id: string; name: string; archived?: boolean }[] }>(response, 'MCs')).mcs} />;
}
