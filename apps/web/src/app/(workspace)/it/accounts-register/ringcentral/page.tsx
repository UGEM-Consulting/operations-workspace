import { readCompareFrom } from '@/features/it/compare-link';
import { apiRequest, requirePage } from '@/lib/auth';
import { rcCompareSchema, readResponse } from '@/lib/api-schemas';
import { PageHeader } from '@/components/workspace-ui';
import { PageCrumb } from '@/components/shell-context';
import { Alert } from '@/components/ui/alert';
import { RcComparePage } from '@/features/ringcentral/compare';
import type { RcCompare } from '@/features/ringcentral/types';
export const metadata = { title: 'Compared with RingCentral' };

/** Section 85, slice 3: Accounts register › Compared with RingCentral. IT and administrators. ?what= shows one tile's rows. */
export default async function Page({ searchParams }: { searchParams: Promise<{ what?: string | string[]; list?: string | string[]; account?: string | string[] }> }) {
  const identity = await requirePage('accountsregister');
  const [query, response] = await Promise.all([searchParams, apiRequest('ringcentral/compare')]), from = readCompareFrom(query), what = from?.list === 'left' ? 'left' : from?.list === 'outside' ? 'nobody' : query.what;
  const crumb = <PageCrumb label="Compared with RingCentral"/>;
  if (response.status === 404) return <div className="space-y-6">{crumb}<PageHeader title="Accounts register · Compared with RingCentral"/><Alert tone="info" title="Not available yet"><p>This page needs the newer workspace. Nothing is lost.</p></Alert></div>;
  if (!response.ok) throw new Error('Unable to compare with RingCentral');
  // Section 89: MCs' accounts aren't the emergency administrator's to see, so the page never tells them nothing is read.
  if (identity.user.emergency) return <div className="space-y-6">{crumb}<PageHeader title="Accounts register · Compared with RingCentral"/><Alert tone="info" title="Not shown to the emergency administrator"><p>MCs’ RingCentral accounts are shown only to IT and everyday administrators.</p></Alert></div>;
  const data = await readResponse<RcCompare>(response, 'Compared with RingCentral', rcCompareSchema);
  return <>{crumb}<RcComparePage data={data} what={typeof what === 'string' ? what : null} from={from}/></>;
}
