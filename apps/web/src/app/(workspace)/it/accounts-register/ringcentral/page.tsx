import { apiRequest, requirePage } from '@/lib/auth';
import { rcCompareSchema, readResponse } from '@/lib/api-schemas';
import { PageHeader } from '@/components/workspace-ui';
import { PageCrumb } from '@/components/shell-context';
import { Alert } from '@/components/ui/alert';
import { RcComparePage } from '@/features/ringcentral/compare';
import type { RcCompare } from '@/features/ringcentral/types';
export const metadata = { title: 'Compared with RingCentral' };

/** Section 85, slice 3: Accounts register › Compared with RingCentral. IT and administrators. ?what= shows one tile's rows. */
export default async function Page({ searchParams }: { searchParams: Promise<{ what?: string | string[] }> }) {
  await requirePage('accountsregister');
  const [{ what }, response] = await Promise.all([searchParams, apiRequest('ringcentral/compare')]);
  const header = <><PageCrumb label="Compared with RingCentral"/><PageHeader title="Accounts register · Compared with RingCentral" description="Every RingCentral number and extension recorded here against RingCentral’s users. Nothing here changes RingCentral."/></>;
  if (response.status === 404) return <div className="space-y-6">{header}<Alert tone="info" title="Not available yet"><p>This page needs the newer workspace. Nothing is lost.</p></Alert></div>;
  if (!response.ok) throw new Error('Unable to compare with RingCentral');
  const data = await readResponse<RcCompare>(response, 'Compared with RingCentral', rcCompareSchema);
  return <div className="space-y-6">{header}<RcComparePage data={data} what={typeof what === 'string' ? what : null}/></div>;
}
