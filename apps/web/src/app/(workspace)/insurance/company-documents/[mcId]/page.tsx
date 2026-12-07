import { notFound } from 'next/navigation';
import { apiRequest, requirePage } from '@/lib/auth';
import { mcDocumentsSchema, readResponse } from '@/lib/api-schemas';
import { McDocumentsView } from '@/features/insurance/company-docs';
import type { McDocumentsDetail } from '@/features/insurance/types';
export const metadata = { title: 'Company documents' };
/** One MC's company documents (section 50: CompanyDocsMcScreen). */
export default async function McDocumentsPage({ params }: { params: Promise<{ mcId: string }> }) {
  await requirePage('companydocs');
  const { mcId } = await params;
  if (!/^[0-9a-f-]{36}$/.test(mcId)) notFound();
  const response = await apiRequest(`company-documents/mcs/${mcId}`);
  if (response.status === 404) notFound();
  if (!response.ok) throw new Error('Unable to load the MC’s documents');
  return <McDocumentsView data={await readResponse<McDocumentsDetail>(response, 'company documents', mcDocumentsSchema)} base="/insurance/company-documents" />;
}
