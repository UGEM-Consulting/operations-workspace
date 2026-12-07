import { apiRequest, requirePage } from '@/lib/auth';
import { companyDocsListSchema, readResponse } from '@/lib/api-schemas';
import { CompanyDocsListView } from '@/features/insurance/company-docs';
import type { CompanyDocsList } from '@/features/insurance/types';
export const metadata = { title: 'Company documents' };
/** Each MC's company documents (section 50: CompanyDocsListScreen). */
export default async function CompanyDocumentsPage() {
  await requirePage('companydocs');
  const response = await apiRequest('company-documents');
  if (!response.ok) throw new Error('Unable to load company documents');
  return <CompanyDocsListView data={await readResponse<CompanyDocsList>(response, 'company documents', companyDocsListSchema)} base="/insurance/company-documents" />;
}
