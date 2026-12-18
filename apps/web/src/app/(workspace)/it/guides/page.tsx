import { notFound } from 'next/navigation';
import { apiRequest, requirePage } from '@/lib/auth';
import { itGuidesSchema, readResponse, type ItGuides } from '@/lib/api-schemas';
import { ItGuidesView } from '@/features/it/guides';
export const metadata = { title: 'IT guides' };
/** IT tasks › IT guides (section 68 part 3; built as section 76 slice 1). An older API answers 404, and so does this page. */
export default async function ItGuidesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requirePage('it');
  const response = await apiRequest('it/guides');
  if (response.status === 404 || response.status === 403) notFound();
  if (!response.ok) throw new Error('Unable to load the IT guides');
  const tab = (await searchParams).tab;
  return <ItGuidesView data={await readResponse<ItGuides>(response, 'IT guides', itGuidesSchema)} tab={typeof tab === 'string' ? tab : undefined} />;
}
